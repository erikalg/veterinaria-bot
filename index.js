// index.js
require('dotenv').config();
const { default: makeWASocket, useSingleFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@adiwajshing/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const { DateTime } = require('luxon');
const fs = require('fs');
const messages = require('./messages');

const logger = pino({ level: 'info' });

const {
  PORT = 3000,
  COMERCIAL_NUMBER = '573224133238',
  TIMEZONE = 'America/Bogota',
  BOT_NAME = 'Veterinaria Sabuesos, Tienda y Spa'
} = process.env;

const authFile = './auth_info_multi.json';
const { state, saveState } = useSingleFileAuthState(authFile);

async function start() {
  const { version, isLatest } = await fetchLatestBaileysVersion();
  logger.info(`Using WA v${version.join('.')}, isLatest: ${isLatest}`);

  const sock = makeWASocket({
    logger,
    printQRInTerminal: false,
    auth: state,
    version
  });

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      qrcode.generate(qr, { small: true });
      console.log('--- ESCANEA EL QR desde WhatsApp -> Ajustes -> Dispositivos vinculados -> Vincular un dispositivo ---');
    }

    if (connection === 'open') {
      console.log('✅ Conexión establecida con WhatsApp. Bot activo.');
    }

    if (connection === 'close') {
      const reason = (lastDisconnect?.error)?.output?.statusCode || lastDisconnect?.error?.message;
      console.log('connection closed:', reason);
      if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) {
        start(); // reconnect
      } else {
        console.log('Se cerró la sesión; vuelve a escanear el QR.');
      }
    }
  });

  sock.ev.on('creds.update', saveState);

  sock.ev.on('messages.upsert', async (m) => {
    try {
      const messagesArray = m.messages;
      if (!messagesArray || messagesArray.length === 0) return;
      const msg = messagesArray[0];
      if (!msg.message || msg.key.fromMe) return;

      const from = msg.key.remoteJid;
      const text = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();

      const sendText = async (jid, body) => {
        await sock.sendMessage(jid, { text: body });
      };

      const now = DateTime.now().setZone(TIMEZONE);
      const weekday = now.weekday;
      const hour = now.hour + now.minute / 60;

      let inBusinessHours = false;
      if (weekday >= 1 && weekday <= 6) {
        if (hour >= 8 && hour < 19) inBusinessHours = true;
      } else {
        if (hour >= 8 && hour < 14) inBusinessHours = true;
      }

      const normalized = text.toLowerCase();

      if (!inBusinessHours) {
        await sendText(from, messages.outOfHours);
      } else {
        if (['hola','hi','buenas','buenos dias','buenas tardes'].some(w => normalized.includes(w)) || normalized === '') {
          await sendText(from, messages.welcome);
          return;
        }
      }

      if (normalized === '1' || normalized === '2' || normalized === '3' || normalized === '4') {
        switch (normalized) {
          case '1':
            await sendText(from, messages.tienda);
            break;
          case '2':
            await sendText(from, messages.medico);
            break;
          case '3':
            await sendText(from, messages.peluqueria);
            break;
          case '4':
            await sendText(from, messages.comercial(COMERCIAL_NUMBER));
            break;
        }
        return;
      }

      await sendText(from, `Si deseas, escribe el número del área:\n1️⃣ Tienda\n2️⃣ Área Médico Veterinaria\n3️⃣ Peluquería\n4️⃣ Área Comercial`);
    } catch (err) {
      console.error('Error processing message:', err);
    }
  });

  process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
  });
}

start();
