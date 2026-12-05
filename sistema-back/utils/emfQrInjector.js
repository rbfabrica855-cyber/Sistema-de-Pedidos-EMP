const QRCode = require('qrcode');

// Constantes estándar GDI / EMF (Windows Enhanced Metafile)
const EMR_HEADER = 1;
const EMR_EOF = 14;
const EMR_SETMAPMODE = 17;
const EMR_SETBKMODE = 18;
const EMR_SETTEXTALIGN = 22;
const EMR_SETTEXTCOLOR = 24;
const EMR_MOVETOEX = 27;
const EMR_SELECTOBJECT = 37;
const EMR_DELETEOBJECT = 40;
const EMR_RECTANGLE = 43;
const EMR_LINETO = 54;
const EMR_EXTCREATEFONTINDIRECTW = 82;
const EMR_EXTTEXTOUTW = 84;

const MM_LOMETRIC = 2;
const TRANSPARENT = 1;
const TA_CENTER = 0x06;
const ETO_OPTIONS_NONE = 0;

// Stock objects GDI
const WHITE_BRUSH = 0x80000000 >>> 0;
const BLACK_BRUSH = 0x80000004 >>> 0;
const BLACK_PEN = 0x80000007 >>> 0;
const NULL_PEN = 0x80000008 >>> 0;

function recUInt32(type, val) {
  const b = Buffer.alloc(12);
  b.writeUInt32LE(type, 0);
  b.writeUInt32LE(12, 4);
  b.writeUInt32LE(val >>> 0, 8);
  return b;
}

function recPoint(type, x, y) {
  const b = Buffer.alloc(16);
  b.writeUInt32LE(type, 0);
  b.writeUInt32LE(16, 4);
  b.writeInt32LE(Math.round(x), 8);
  b.writeInt32LE(Math.round(y), 12);
  return b;
}

function recRect(left, top, right, bottom) {
  const b = Buffer.alloc(24);
  b.writeUInt32LE(EMR_RECTANGLE, 0);
  b.writeUInt32LE(24, 4);
  b.writeInt32LE(Math.round(left), 8);
  b.writeInt32LE(Math.round(top), 12);
  b.writeInt32LE(Math.round(right), 16);
  b.writeInt32LE(Math.round(bottom), 20);
  return b;
}

function recCreateArialFont(ihFont, height, weight = 700) {
  // EMR_EXTCREATEFONTINDIRECTW (368 bytes total: header 8 + ihFont 4 + EXTLOGFONTW 356)
  const size = 368;
  const b = Buffer.alloc(size);
  b.writeUInt32LE(EMR_EXTCREATEFONTINDIRECTW, 0);
  b.writeUInt32LE(size, 4);
  b.writeUInt32LE(ihFont >>> 0, 8);

  // LOGFONTW empieza en offset 12:
  // lfHeight (12), lfWidth (16), lfEscapement (20), lfOrientation (24), lfWeight (28)
  b.writeInt32LE(Math.round(height), 12);
  b.writeInt32LE(0, 16);
  b.writeInt32LE(0, 20);
  b.writeInt32LE(0, 24);
  b.writeInt32LE(weight, 28);
  b[32] = 0; // lfItalic
  b[33] = 0; // lfUnderline
  b[34] = 0; // lfStrikeOut
  b[35] = 1; // DEFAULT_CHARSET
  b[36] = 0; // OUT_DEFAULT_PRECIS
  b[37] = 0; // CLIP_DEFAULT_PRECIS
  b[38] = 4; // ANTIALIASED_QUALITY
  b[39] = 0; // DEFAULT_PITCH
  // lfFaceName (UTF-16LE, 32 WCHARs desde offset 40)
  Buffer.from('Arial', 'utf16le').copy(b, 40);
  return b;
}

function recExtTextOutW(x, y, text) {
  const str = String(text || '');
  const strBuf = Buffer.from(str, 'utf16le');
  const paddedStrLen = Math.ceil(strBuf.length / 4) * 4;
  const offString = 76;
  const totalSize = offString + paddedStrLen;
  const b = Buffer.alloc(totalSize);

  b.writeUInt32LE(EMR_EXTTEXTOUTW, 0);
  b.writeUInt32LE(totalSize, 4);
  // rclBounds (sin recorte: 0,0,-1,-1)
  b.writeInt32LE(0, 8);
  b.writeInt32LE(0, 12);
  b.writeInt32LE(-1, 16);
  b.writeInt32LE(-1, 20);
  b.writeUInt32LE(1, 24); // iGraphicsMode = GM_COMPATIBLE
  b.writeFloatLE(10.0, 28); // exScale
  b.writeFloatLE(-10.0, 32); // eyScale
  // EmrText empieza en offset 36: ptlReference (36,40), nChars (44), offString (48), fOptions (52), rcl (56..71), offDx (72)
  b.writeInt32LE(Math.round(x), 36);
  b.writeInt32LE(Math.round(y), 40);
  b.writeUInt32LE(str.length, 44);
  b.writeUInt32LE(offString, 48);
  b.writeUInt32LE(ETO_OPTIONS_NONE, 52);
  b.writeInt32LE(0, 56);
  b.writeInt32LE(0, 60);
  b.writeInt32LE(-1, 64);
  b.writeInt32LE(-1, 68);
  b.writeUInt32LE(0, 72); // offDx = 0 (sin array dx explícito)
  strBuf.copy(b, offString);
  return b;
}

function buildQrRectRecords(texto, xStart, yTop, boxSize) {
  const qr = QRCode.create(String(texto), { errorCorrectionLevel: 'M' });
  const count = qr.modules.size;
  const recs = [];
  // Usar tamaño de módulo entero exacto para que ninguna celda varíe de ancho al imprimir
  const mod = Math.max(4, Math.floor(boxSize / count));
  const exactSize = mod * count;
  const xOffset = Math.round(xStart + (boxSize - exactSize) / 2);
  const yOffset = Math.round(yTop - (boxSize - exactSize) / 2);

  // Dibujar módulos oscuros agrupando corridas horizontales para mantener el EMF liviano
  for (let row = 0; row < count; row++) {
    let col = 0;
    while (col < count) {
      if (!qr.modules.get(row, col)) {
        col++;
        continue;
      }
      const startCol = col;
      while (col < count && qr.modules.get(row, col)) {
        col++;
      }
      const x1 = xOffset + startCol * mod;
      const x2 = xOffset + col * mod;
      // En MM_LOMETRIC el eje Y crece hacia arriba (top > bottom en coordenadas lógicas)
      const y1 = yOffset - row * mod;
      const y2 = yOffset - (row + 1) * mod;
      recs.push(recRect(x1, y1, x2, y2));
    }
  }
  return recs;
}

/**
 * Inyecta 2 códigos QR vectoriales GDI en el margen derecho de un buffer .emf de Lepton:
 * - QR superior: URL de etiqueta grande legible
 * - QR inferior: URL rápida para marcar el estado del pedido
 *
 * @param {Buffer} emfBuffer
 * @param {{ urlEtiqueta: string, urlEstado: string, codigoPedido?: string, piezaLabel?: string }} opts
 * @returns {Buffer}
 */
function injectDualQrIntoEmf(emfBuffer, opts = {}) {
  if (!Buffer.isBuffer(emfBuffer) || emfBuffer.length < 88) {
    return emfBuffer;
  }

  // Verificar EMR_HEADER (tipo 1) y firma " EMF" (0x464D4520 en offset 40)
  if (emfBuffer.readUInt32LE(0) !== EMR_HEADER || emfBuffer.readUInt32LE(40) !== 0x464d4520) {
    return emfBuffer;
  }

  // Localizar EMR_EOF recorriendo registros desde offset 0
  let off = 0;
  let eofOffset = -1;
  let origRecordsCount = 0;
  let currentMapMode = 0;
  let sawFreeHandle = false;

  while (off + 8 <= emfBuffer.length) {
    const type = emfBuffer.readUInt32LE(off);
    const size = emfBuffer.readUInt32LE(off + 4);
    if (size < 8 || off + size > emfBuffer.length) break;
    if (type === EMR_SETMAPMODE && size >= 12) {
      currentMapMode = emfBuffer.readUInt32LE(off + 8);
    }
    if (type === EMR_DELETEOBJECT && size >= 12 && emfBuffer.readUInt32LE(off + 8) === 1) {
      sawFreeHandle = true;
    }
    if (type === EMR_EOF) {
      eofOffset = off;
      break;
    }
    origRecordsCount++;
    off += size;
  }

  if (eofOffset < 88 || currentMapMode !== MM_LOMETRIC) {
    // Solo inyectar en EMFs MM_LOMETRIC válidos de Lepton sin corromper otros formatos
    return emfBuffer;
  }

  const origHandles = emfBuffer.readUInt16LE(56);
  const fontHandle = sawFreeHandle ? 1 : Math.max(1, origHandles);
  const nextHandles = Math.max(origHandles, fontHandle + 1);

  const extraRecs = [];
  extraRecs.push(recUInt32(EMR_SETMAPMODE, MM_LOMETRIC));
  // Limpiar franja derecha sin pisar el borde redondeado original (x=1002..1310)
  extraRecs.push(recUInt32(EMR_SELECTOBJECT, WHITE_BRUSH));
  extraRecs.push(recUInt32(EMR_SELECTOBJECT, NULL_PEN));
  extraRecs.push(recRect(1002, 0, 1310, -605));

  // Separador vertical
  extraRecs.push(recUInt32(EMR_SELECTOBJECT, BLACK_PEN));
  extraRecs.push(recPoint(EMR_MOVETOEX, 1005, -20));
  extraRecs.push(recPoint(EMR_LINETO, 1005, -580));

  // QR 1 (Arriba): Ver Etiqueta (con zona silenciosa generosa alrededor)
  extraRecs.push(recUInt32(EMR_SELECTOBJECT, BLACK_BRUSH));
  extraRecs.push(recUInt32(EMR_SELECTOBJECT, NULL_PEN));
  if (opts.urlEtiqueta) {
    extraRecs.push(...buildQrRectRecords(opts.urlEtiqueta, 1038, -22, 210));
  }

  // QR 2 (Abajo): Marcar Estado
  if (opts.urlEstado) {
    extraRecs.push(...buildQrRectRecords(opts.urlEstado, 1038, -285, 210));
  }

  // Textos debajo de cada QR (lfHeight positivo en MM_LOMETRIC para que salgan derechos)
  extraRecs.push(recCreateArialFont(fontHandle, 21, 700));
  extraRecs.push(recUInt32(EMR_SELECTOBJECT, fontHandle));
  extraRecs.push(recUInt32(EMR_SETBKMODE, TRANSPARENT));
  extraRecs.push(recUInt32(EMR_SETTEXTCOLOR, 0x00000000));
  extraRecs.push(recUInt32(EMR_SETTEXTALIGN, TA_CENTER));
  extraRecs.push(recExtTextOutW(1143, -240, opts.piezaLabel ? `ETIQUETA · ${opts.piezaLabel}` : 'VER ETIQUETA'));
  extraRecs.push(recExtTextOutW(1143, -503, 'MARCAR ESTADO'));
  if (opts.codigoPedido) {
    extraRecs.push(recExtTextOutW(1143, -535, opts.codigoPedido));
  }
  extraRecs.push(recUInt32(EMR_DELETEOBJECT, fontHandle));

  // Nuevo EMR_EOF (20 bytes)
  const eofRec = Buffer.alloc(20);
  eofRec.writeUInt32LE(EMR_EOF, 0);
  eofRec.writeUInt32LE(20, 4);
  eofRec.writeUInt32LE(0, 8);
  eofRec.writeUInt32LE(16, 12);
  eofRec.writeUInt32LE(20, 16);

  const prefix = Buffer.from(emfBuffer.subarray(0, eofOffset));
  const out = Buffer.concat([prefix, ...extraRecs, eofRec]);

  // Actualizar cabecera del EMF con nuevo tamaño, cantidad de registros, marco (131mm x 60mm) y bounds
  const szDevX = out.readUInt32LE(72) || 5100;
  const szMmX = out.readUInt32LE(80) || 216;
  const pxPer01Mm = szDevX / (szMmX * 10);

  const oldBoundsRight = out.readInt32LE(16);
  const newBoundsRight = Math.max(oldBoundsRight, Math.ceil(1310 * pxPer01Mm));
  out.writeInt32LE(newBoundsRight, 16);

  const oldFrameRight = out.readInt32LE(32);
  const oldFrameBottom = out.readInt32LE(36);
  out.writeInt32LE(Math.max(oldFrameRight, 13100), 32);
  out.writeInt32LE(Math.max(oldFrameBottom, 6000), 36);

  out.writeUInt32LE(out.length, 48); // nBytes
  out.writeUInt32LE(origRecordsCount + extraRecs.length + 1, 52); // nRecords (incluye EMR_EOF)
  out.writeUInt16LE(nextHandles, 56); // nHandles

  return out;
}

module.exports = { injectDualQrIntoEmf };
