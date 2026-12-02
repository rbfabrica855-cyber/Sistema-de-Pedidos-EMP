const whatsappEnabled = process.env.ENABLE_WHATSAPP === 'true';

let client;
if (whatsappEnabled) {
  const { Client, LocalAuth } = require('whatsapp-web.js');
  client = new Client({
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    },
    authStrategy: new LocalAuth(),
  });
} else {
  // Evita lanzar Chromium/Puppeteer en entornos como Render cuando WhatsApp no está habilitado
  client = {
    on: () => {},
    initialize: async () => {},
    sendMessage: async () => {
      throw new Error('WhatsApp deshabilitado (define ENABLE_WHATSAPP=true para activarlo)');
    },
  };
}

module.exports = { client, whatsappEnabled };
