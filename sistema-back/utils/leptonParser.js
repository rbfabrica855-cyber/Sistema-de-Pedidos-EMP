/**
 * Parser en Node.js puro para proyectos XML de Lepton y etiquetas vectoriales .emf
 */

function parseLeptonXml(xmlText) {
  if (!xmlText || typeof xmlText !== 'string') {
    return {
      material: '',
      espesorMm: 0,
      placaLargoMm: 2750,
      placaAnchoMm: 1830,
      cantidadPlacas: 0,
      panelesXml: [],
      piezasXml: [],
    };
  }

  const panelRegex = /<(panel\d+)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  const attrRegex = /(\w+)\s*=\s*"([^"]*)"/g;
  const panelesXml = [];
  const piezasAgrupadas = new Map();

  let panelMatch;
  while ((panelMatch = panelRegex.exec(xmlText)) !== null) {
    const panelNombre = panelMatch[1];
    const attrsStr = panelMatch[2];
    const body = panelMatch[3];
    const attrs = {};
    let am;
    while ((am = attrRegex.exec(attrsStr)) !== null) {
      attrs[am[1]] = am[2];
    }

    const largoMm = Number(attrs.l) || 2750;
    const anchoMm = Number(attrs.w) || 1830;
    const cantidadPlacas = Number(attrs.num) || 1;
    const espesorMm = Number(attrs.thickness) || 0;
    const sawMm = Number(attrs.saw) || 4.4;
    const material = (attrs.material || '').trim();

    panelesXml.push({
      panelNombre,
      material,
      espesorMm,
      largoMm,
      anchoMm,
      cantidadPlacas,
      sawMm,
    });

    // Extraer nodos <no.X ...> y <part ... type="1" ...>
    const nodeDimsById = new Map();
    const nodeRegex = /<no\.\d+\b([^>]*)>/gi;
    let nm;
    while ((nm = nodeRegex.exec(body)) !== null) {
      const na = {};
      let nam;
      while ((nam = attrRegex.exec(nm[1])) !== null) {
        na[nam[1]] = nam[2];
      }
      if (na.id !== undefined) {
        nodeDimsById.set(String(na.id), {
          l: Math.round(Number(na.l) || 0),
          w: Math.round(Number(na.w) || 0),
        });
      }
    }

    const partRegex = /<part\b([^>]*)\/?>/gi;
    let pm;
    while ((pm = partRegex.exec(body)) !== null) {
      const pa = {};
      let pam;
      while ((pam = attrRegex.exec(pm[1])) !== null) {
        pa[pam[1]] = pam[2];
      }
      if (String(pa.type) === '1' && pa.id !== undefined) {
        const dim = nodeDimsById.get(String(pa.id));
        if (dim && dim.l > 0 && dim.w > 0) {
          const cant = (Number(pa.num) || 1) * cantidadPlacas;
          const key = `${pa.code || ''}|${dim.l}x${dim.w}`;
          const prev = piezasAgrupadas.get(key) || {
            numero: Number(pa.code) || 0,
            cantidad: 0,
            largoMm: dim.l,
            anchoMm: dim.w,
            cantoNombre: '',
            bordes: { top: false, bottom: false, left: false, right: false },
            origenArchivo: 'xml',
          };
          prev.cantidad += cant;
          piezasAgrupadas.set(key, prev);
        }
      }
    }
  }

  const primero = panelesXml[0] || {};
  const totalPlacas = panelesXml.reduce((acc, p) => acc + (p.cantidadPlacas || 0), 0);

  return {
    material: primero.material || '',
    espesorMm: primero.espesorMm || 0,
    placaLargoMm: primero.largoMm || 2750,
    placaAnchoMm: primero.anchoMm || 1830,
    cantidadPlacas: totalPlacas || 1,
    panelesXml,
    piezasXml: Array.from(piezasAgrupadas.values()).sort((a, b) => a.numero - b.numero),
  };
}

function parseEmfLabel(buffer, fileName = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) {
    return null;
  }

  let pos = 0;
  let curPos = { x: 0, y: 0 };
  const rects = [];
  const lines = [];
  const texts = [];
  let lastLineIndex = -1;

  while (pos + 8 <= buffer.length) {
    const rtype = buffer.readUInt32LE(pos);
    const rsize = buffer.readUInt32LE(pos + 4);
    if (rsize < 8 || pos + rsize > buffer.length) break;

    if (rtype === 27 && rsize >= 16) {
      // EMR_MOVETOEX
      curPos = {
        x: buffer.readInt32LE(pos + 8),
        y: buffer.readInt32LE(pos + 12),
      };
    } else if (rtype === 54 && rsize >= 16) {
      // EMR_LINETO
      const next = {
        x: buffer.readInt32LE(pos + 8),
        y: buffer.readInt32LE(pos + 12),
      };
      // Ignorar separador del bloque QR agregado a la derecha (x > 950)
      if (curPos.x <= 950 && next.x <= 950) {
        lines.push({ x1: curPos.x, y1: curPos.y, x2: next.x, y2: next.y, nextText: null });
        lastLineIndex = lines.length - 1;
      }
      curPos = next;
    } else if (rtype === 43 && rsize >= 24) {
      // EMR_RECTANGLE (ignorar rectángulos del QR en x > 950)
      const left = buffer.readInt32LE(pos + 8);
      if (left <= 950) {
        rects.push({
          left,
          top: buffer.readInt32LE(pos + 12),
          right: buffer.readInt32LE(pos + 16),
          bottom: buffer.readInt32LE(pos + 20),
        });
      }
    } else if (rtype === 84 && rsize >= 52) {
      // EMR_EXTTEXTOUTW
      const rx = buffer.readInt32LE(pos + 36);
      const ry = buffer.readInt32LE(pos + 40);
      const nChars = buffer.readUInt32LE(pos + 44);
      const offString = buffer.readUInt32LE(pos + 48);
      if (rx <= 950 && offString > 0 && nChars > 0 && pos + offString + nChars * 2 <= pos + rsize) {
        const txt = buffer
          .subarray(pos + offString, pos + offString + nChars * 2)
          .toString('utf16le')
          .replace(/\0/g, '')
          .trim();
        if (txt) {
          const item = { txt, x: rx, y: ry };
          texts.push(item);
          if (
            lastLineIndex >= 0 &&
            !lines[lastLineIndex].nextText &&
            ry < -140 &&
            !/^\d+\s+de\s+\d+/i.test(txt)
          ) {
            lines[lastLineIndex].nextText = item;
          }
        }
      }
    }

    pos += rsize;
  }

  // Extraer campos por posición y patrón de etiqueta Lepton
  let cliente = '';
  let material = '';
  let cantidad = 1;
  let largoMm = 0;
  let anchoMm = 0;
  let cantoNombre = '';

  const mainRect = rects[0] || null;

  for (const t of texts) {
    const dimMatch = t.txt.match(/^(\d+)\s+de\s+(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)$/i);
    if (dimMatch) {
      cantidad = Number(dimMatch[1]) || 1;
      largoMm = Math.round(Number(dimMatch[2].replace(',', '.')) || 0);
      anchoMm = Math.round(Number(dimMatch[3].replace(',', '.')) || 0);
      continue;
    }

    if (t.x < 120 && Math.abs(t.y - -38) <= 25 && !cliente) {
      cliente = t.txt.replace(/\s+/g, ' ').trim();
      continue;
    }

    if (t.x > 600 && Math.abs(t.y - -52) <= 30 && !material) {
      material = t.txt.trim();
      continue;
    }

    if (/canto/i.test(t.txt)) {
      cantoNombre = t.txt.replace(/\s+/g, ' ').trim();
    }
  }

  // Detectar qué bordes de la pieza tienen línea de canto (incluso en tiras muy finas donde dx/dy es 0..2 o las líneas se cruzan)
  const bordes = { top: false, bottom: false, left: false, right: false };
  if (mainRect) {
    const minY = Math.min(mainRect.top, mainRect.bottom);
    const maxY = Math.max(mainRect.top, mainRect.bottom);
    const minX = Math.min(mainRect.left, mainRect.right);
    const maxX = Math.max(mainRect.left, mainRect.right);

    // Lepton siempre dibuja las líneas a 22 unidades hacia adentro y el texto a 44 unidades hacia adentro
    const topLineY = maxY - 22;
    const bottomLineY = minY + 22;
    const leftLineX = minX + 22;
    const rightLineX = maxX - 22;

    const topTextY = maxY - 44;
    const bottomTextY = minY + 44;
    const leftTextX = minX + 44;
    const rightTextX = maxX - 44;

    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    for (const ln of lines) {
      const dx = Math.abs(ln.x2 - ln.x1);
      const dy = Math.abs(ln.y2 - ln.y1);
      const nt = ln.nextText;

      // 1) Si conocemos la posición exacta del texto asociado al borde, distingue top/bottom/left/right incluso en tiras ultra angostas
      let matchedByText = false;
      if (nt) {
        if (!cantoNombre && nt.txt && nt.txt !== '0' && !/^\d+(?:[.,]\d+)?$/.test(nt.txt)) {
          cantoNombre = nt.txt.replace(/\s+/g, ' ').trim();
        }
        const dTopT = Math.abs(nt.y - topTextY) + Math.abs(nt.x - midX) * 0.25;
        const dBotT = Math.abs(nt.y - bottomTextY) + Math.abs(nt.x - midX) * 0.25;
        const dLeftT = Math.abs(nt.x - leftTextX) + Math.abs(nt.y - midY) * 0.25;
        const dRightT = Math.abs(nt.x - rightTextX) + Math.abs(nt.y - midY) * 0.25;

        if (dy <= 5 && dx <= 5) {
          // Línea colapsada a punto/2 unidades en pieza muy angosta/petisa: usar el texto asociado
          if (Math.abs(nt.y - topTextY) <= 15 && dTopT <= dBotT) {
            bordes.top = true;
            matchedByText = true;
          } else if (Math.abs(nt.y - bottomTextY) <= 15) {
            bordes.bottom = true;
            matchedByText = true;
          } else if (Math.abs(nt.x - leftTextX) <= 15 && dLeftT <= dRightT) {
            bordes.left = true;
            matchedByText = true;
          } else if (Math.abs(nt.x - rightTextX) <= 15) {
            bordes.right = true;
            matchedByText = true;
          }
        } else if (dy <= 5 && Math.abs(nt.x - midX) <= 35) {
          if (Math.abs(nt.y - topTextY) <= 18 && dTopT <= dBotT) {
            bordes.top = true;
            matchedByText = true;
          } else if (Math.abs(nt.y - bottomTextY) <= 18) {
            bordes.bottom = true;
            matchedByText = true;
          }
        } else if (dx <= 5 && Math.abs(nt.y - midY) <= 35) {
          if (Math.abs(nt.x - leftTextX) <= 18 && dLeftT <= dRightT) {
            bordes.left = true;
            matchedByText = true;
          } else if (Math.abs(nt.x - rightTextX) <= 18) {
            bordes.right = true;
            matchedByText = true;
          }
        }
      }

      if (matchedByText) continue;

      // 2) Respaldo geométrico por coordenada esperada (±22 desde cada borde, sin mínimo dx>10)
      if (dy <= 5 && dx >= 1) {
        const dTop = Math.abs(ln.y1 - topLineY);
        const dBot = Math.abs(ln.y1 - bottomLineY);
        if (dTop <= dBot && dTop <= 25) bordes.top = true;
        else if (dBot <= 25) bordes.bottom = true;
      } else if (dx <= 5 && dy >= 1) {
        const dLeft = Math.abs(ln.x1 - leftLineX);
        const dRight = Math.abs(ln.x1 - rightLineX);
        if (dLeft <= dRight && dLeft <= 25) bordes.left = true;
        else if (dRight <= 25) bordes.right = true;
      }
    }
  }

  if (!largoMm || !anchoMm) {
    return null;
  }

  const numMatch = fileName.match(/(\d+)\.emf$/i);
  return {
    numero: numMatch ? Number(numMatch[1]) : 0,
    cliente,
    material,
    cantidad,
    largoMm,
    anchoMm,
    cantoNombre: cantoNombre && cantoNombre !== '0' ? cantoNombre : '',
    bordes,
    origenArchivo: fileName,
  };
}

function combinarPedidoLepton({ xmlContenido = '', archivosEmf = [], tempTxt = '', carpetaOrigen = '' }) {
  const xmlInfo = parseLeptonXml(xmlContenido);
  const piezasEmf = [];

  for (const arch of archivosEmf || []) {
    if (!arch || !arch.base64) continue;
    const rawBase64 = arch.base64.includes(',') ? arch.base64.split(',')[1] : arch.base64;
    const buf = Buffer.from(rawBase64, 'base64');
    const parsed = parseEmfLabel(buf, arch.nombre || '');
    if (parsed) piezasEmf.push(parsed);
  }

  piezasEmf.sort((a, b) => a.numero - b.numero);

  const clienteDesdeTemp = (tempTxt || '').trim().replace(/\s+/g, ' ');
  const clienteDesdeEmf = piezasEmf.find((p) => p.cliente)?.cliente || '';
  const clienteDesdeCarpeta = (carpetaOrigen || '').split(/[\\/]/).filter(Boolean).pop() || '';
  const cliente = clienteDesdeTemp || clienteDesdeEmf || clienteDesdeCarpeta || 'Cliente sin nombre';

  const material = xmlInfo.material || piezasEmf.find((p) => p.material)?.material || 'Placa sin especificar';
  let espesorMm = xmlInfo.espesorMm || 0;
  if (!espesorMm) {
    const mmMatch = material.match(/(\d+(?:[.,;]\d+)?)\s*mm/i);
    if (mmMatch) espesorMm = Number(mmMatch[1].replace(/[,;]/g, '.')) || 18;
  }

  const piezas = (piezasEmf.length > 0 ? piezasEmf : xmlInfo.piezasXml).map((p, idx) => ({
    numero: p.numero || idx + 1,
    cantidad: p.cantidad || 1,
    largoMm: p.largoMm,
    anchoMm: p.anchoMm,
    cantoNombre: p.cantoNombre || '',
    bordes: p.bordes || { top: false, bottom: false, left: false, right: false },
    origenArchivo: p.origenArchivo || '',
  }));

  const llevaCantos = piezas.some(
    (p) => Boolean(p.cantoNombre) || p.bordes.top || p.bordes.bottom || p.bordes.left || p.bordes.right
  );

  return {
    cliente,
    material,
    espesorMm: espesorMm || 18,
    placaLargoMm: xmlInfo.placaLargoMm || 2750,
    placaAnchoMm: xmlInfo.placaAnchoMm || 1830,
    cantidadPlacas: xmlInfo.cantidadPlacas || 1,
    panelesXml: xmlInfo.panelesXml,
    piezas,
    llevaCantos,
  };
}

module.exports = {
  parseLeptonXml,
  parseEmfLabel,
  combinarPedidoLepton,
};
