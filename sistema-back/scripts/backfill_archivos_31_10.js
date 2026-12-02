const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', 'variables.env') });
const mongoose = require('mongoose');
const PedidoCorte = require('../models/PedidoCorte');

const BASE_ROOT = path.join(__dirname, '..', '..', '31-10-26');

function findFolder(carpetaOrigen) {
  if (!carpetaOrigen) return null;
  const rel = carpetaOrigen.replace(/^31-10-26[\\/]/i, '');
  const candidate = path.join(BASE_ROOT, rel);
  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) return candidate;
  return null;
}

async function run() {
  await mongoose.connect(process.env.DB_MONGO);
  const pedidos = await PedidoCorte.find({});
  let updated = 0;

  for (const p of pedidos) {
    const dir = findFolder(p.carpetaOrigen);
    if (!dir) continue;

    const files = fs.readdirSync(dir);
    const xmlFiles = files.filter((f) => f.toLowerCase().endsWith('.xml'));
    const chosenXml = xmlFiles.find((f) => f.toUpperCase() !== 'LEPTON.XML') || xmlFiles[0] || '';
    const xmlContenido = chosenXml ? fs.readFileSync(path.join(dir, chosenXml), 'utf8') : '';
    const tempTxt = files.some((f) => f.toLowerCase() === 'temp.txt')
      ? fs.readFileSync(path.join(dir, 'temp.txt'), 'utf8')
      : '';
    const emfFiles = files
      .filter((f) => f.toLowerCase().endsWith('.emf'))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((f) => ({
        nombre: f,
        base64: fs.readFileSync(path.join(dir, f)).toString('base64'),
      }));

    p.archivosOriginales = {
      xmlNombre: chosenXml,
      xmlContenido,
      tempTxt,
      archivosEmf: emfFiles,
    };
    p.tieneArchivos = Boolean(xmlContenido) || emfFiles.length > 0;
    await p.save();
    updated++;
    console.log(`${p.numeroPedido} -> xml=${chosenXml || 'no'}, emfs=${emfFiles.length}`);
  }

  console.log(`Backfill completo: ${updated} pedidos actualizados con sus .xml y .emf.`);
  await mongoose.disconnect();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
