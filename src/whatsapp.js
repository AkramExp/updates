import pkg from 'whatsapp-web.js';
import qrcode from 'qrcode-terminal';

const { Client, LocalAuth } = pkg;

export function createWhatsApp() {
  const client = new Client({
    authStrategy: new LocalAuth(), // session persisted to ./.wwebjs_auth
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'], // required on EC2
    },
  });

  let selfId = null;

  client.on('qr', (qr) => {
    console.log('Scan this QR code with WhatsApp (Linked Devices):');
    qrcode.generate(qr, { small: true });
  });

  client.on('disconnected', (reason) => {
    console.error('WhatsApp disconnected:', reason, '— restart the process to re-link.');
  });

  function start() {
    return new Promise((resolve, reject) => {
      client.once('ready', () => {
        selfId = client.info.wid._serialized; // own number -> "Message Yourself" chat
        console.log('WhatsApp client ready.');
        resolve();
      });
      client.once('auth_failure', (msg) => reject(new Error(`Auth failure: ${msg}`)));
      client.initialize();
    });
  }

  async function sendMessage(text) {
    if (!selfId) throw new Error('WhatsApp client not ready');
    await client.sendMessage(selfId, text);
  }

  return { start, sendMessage };
}
