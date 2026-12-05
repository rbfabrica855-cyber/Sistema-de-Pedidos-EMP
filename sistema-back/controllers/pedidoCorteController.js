const fs = require('fs');
const path = require('path');
const PedidoCorte = require('../models/PedidoCorte');
const { combinarPedidoLepton } = require('../utils/leptonParser');
const { buildZipBuffer } = require('../utils/zipBuilder');
const { injectDualQrIntoEmf } = require('../utils/emfQrInjector');
const {
  calcularEstadisticasPedidos,
  calcularResumenCantoPedido,
} = require('../utils/estadisticasPedidos');

function emitirAlertaPedido(req, evento, pedido) {
  try {
    const io = req.app?.get('io');
    if (!io || !pedido) return;
    io.emit(evento, {
      _id: pedido._id,
      numeroPedido: pedido.numeroPedido,
      cliente: pedido.cliente,
      sucursal: pedido.sucursal,
      sucursalOrigen: pedido.sucursalOrigen,
      material: pedido.material,
      cantidadPlacas: pedido.cantidadPlacas,
      fechaPedido: pedido.fechaPedido,
      versionPedido: pedido.versionPedido || 1,
    });
  } catch (e) {}
}

async function generarNumeroPedido() {
  const ultimo = await PedidoCorte.findOne().sort({ createdAt: -1, _id: -1 }).lean();
  if (!ultimo || !ultimo.numeroPedido) return 'PED-0001';
  const m = String(ultimo.numeroPedido).match(/(\d+)$/);
  const next = m ? Number(m[1]) + 1 : 1;
  return `PED-${String(next).padStart(4, '0')}`;
}

function normalizarFechaPedido(fechaInput, carpetaOrigen = '') {
  if (fechaInput && String(fechaInput).trim()) {
    const f = String(fechaInput).trim().replace(/-/g, '/');
    const m = f.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
    return f;
  }
  const folderMatch = String(carpetaOrigen || '').match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (folderMatch) {
    return `${folderMatch[1]}/${folderMatch[2]}/${folderMatch[3]}`;
  }
  const now = new Date();
  return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
}

function obtenerFrontendUrl(req) {
  const raw =
    req?.body?.frontendUrl ||
    req?.query?.frontendUrl ||
    req?.headers?.origin ||
    process.env.FRONTEND_URL ||
    'https://sistema-de-pedidos-emp.onrender.com';
  return String(raw).replace(/\/+$/, '');
}

function extraerNumeroPiezaDeEmf(nombre = '', fallback = 1) {
  const m = String(nombre).match(/(\d+)\.emf$/i);
  return m ? Number(m[1]) : fallback;
}

function prepararDatosLepton(body = {}) {
  const {
    xmlNombre = '',
    xmlContenido = '',
    archivosEmf = [],
    tempTxt = '',
    carpetaOrigen = '',
    clienteOverride,
  } = body;

  const parsed = combinarPedidoLepton({ xmlContenido, archivosEmf, tempTxt, carpetaOrigen });
  const clienteFinal = (clienteOverride || parsed.cliente || '').trim();
  const huella = `${(carpetaOrigen || '').toLowerCase()}|${clienteFinal.toLowerCase()}|${parsed.material.toLowerCase()}`;
  const emfSanitizados = (archivosEmf || []).map((e) => ({
    nombre: e.nombre || 'etiqueta.emf',
    base64: e.base64 && e.base64.includes(',') ? e.base64.split(',')[1] : e.base64 || '',
  }));
  const tieneArchivos = Boolean(xmlContenido) || emfSanitizados.length > 0;

  return {
    parsed,
    clienteFinal,
    huella,
    emfSanitizados,
    tieneArchivos,
    xmlNombre: xmlNombre || `${clienteFinal || 'pedido'}.xml`,
    xmlContenido,
    tempTxt,
    carpetaOrigen,
  };
}

function construirEntradasPedido(pedido, prefixFolder = '', frontendUrl = '') {
  const orig = pedido.archivosOriginales || {};
  const folderBase = `${pedido.numeroPedido}_${(pedido.cliente || 'PEDIDO')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40)}`;
  const folderPath = prefixFolder ? `${prefixFolder}/${folderBase}` : folderBase;
  const entries = [];

  if (orig.xmlContenido) {
    const xmlName = orig.xmlNombre || `${pedido.cliente}.xml`;
    entries.push({
      name: `${folderPath}/${xmlName}`,
      data: Buffer.from(orig.xmlContenido, 'utf8'),
    });
  }

  if (orig.tempTxt) {
    entries.push({
      name: `${folderPath}/temp.txt`,
      data: Buffer.from(orig.tempTxt, 'utf8'),
    });
  }

  if (Array.isArray(orig.archivosEmf)) {
    orig.archivosEmf.forEach((ef, idx) => {
      if (!ef || !ef.base64) return;
      const rawEmf = Buffer.from(ef.base64, 'base64');
      const piezaNum = extraerNumeroPiezaDeEmf(ef.nombre, idx + 1);
      const codigoCorto = pedido.numeroPedido || pedido._id;
      const emfData = frontendUrl
        ? injectDualQrIntoEmf(rawEmf, {
            urlEtiqueta: `${frontendUrl}/e/${codigoCorto}/${piezaNum}`,
            urlEstado: `${frontendUrl}/s/${codigoCorto}`,
            codigoPedido: pedido.numeroPedido,
            piezaLabel: `P${piezaNum}`,
          })
        : rawEmf;
      entries.push({
        name: `${folderPath}/${ef.nombre || 'etiqueta.emf'}`,
        data: emfData,
      });
    });
  }

  if (entries.length === 0) {
    const csvLineas = [
      'Numero;Cantidad;Largo_mm;Ancho_mm;Canto;Arriba;Abajo;Izquierda;Derecha',
      ...(pedido.piezas || []).map(
        (pz, idx) =>
          `${pz.numero || idx + 1};${pz.cantidad};${pz.largoMm};${pz.anchoMm};${pz.cantoNombre || ''};${pz.bordes?.top ? 'SI' : 'NO'};${pz.bordes?.bottom ? 'SI' : 'NO'};${pz.bordes?.left ? 'SI' : 'NO'};${pz.bordes?.right ? 'SI' : 'NO'}`
      ),
    ];
    entries.push({
      name: `${folderPath}/DESPIECE_${pedido.numeroPedido}.csv`,
      data: Buffer.from(csvLineas.join('\r\n'), 'utf8'),
    });

    const resumenLineas = [
      `Pedido: ${pedido.numeroPedido}`,
      `Cliente: ${pedido.cliente}`,
      `Origen: ${pedido.sucursalOrigen || 'Iriarte'} -> Destino: ${pedido.sucursal}`,
      `Material: ${pedido.material}`,
      `Placas: ${pedido.cantidadPlacas} (${pedido.placaLargoMm} x ${pedido.placaAnchoMm} mm)`,
      `Observaciones: ${pedido.observaciones || '-'}`,
      '',
      'Piezas:',
      ...(pedido.piezas || []).map(
        (pz, idx) =>
          `${idx + 1}. ${pz.cantidad} de ${pz.largoMm}x${pz.anchoMm} mm | Canto: ${
            pz.cantoNombre || 'Sin canto'
          }`
      ),
    ];
    entries.push({
      name: `${folderPath}/RESUMEN_${pedido.numeroPedido}.txt`,
      data: Buffer.from(resumenLineas.join('\r\n'), 'utf8'),
    });
  }

  return { folderBase, entries };
}

// Tablero público / para clientes (solo campos seguros de seguimiento; oculta entregados por defecto)
exports.seguimientoClientes = async (req, res) => {
  try {
    const { q, estadoEntrega } = req.query;
    const filtro = {};
    if (!estadoEntrega || estadoEntrega === 'Activos') {
      filtro.estadoEntrega = { $ne: 'Entregado' };
    } else if (estadoEntrega !== 'Todos') {
      filtro.estadoEntrega = estadoEntrega;
    }
    if (q && q.trim()) {
      const rx = new RegExp(q.trim(), 'i');
      filtro.$or = [{ cliente: rx }, { numeroPedido: rx }, { material: rx }];
    }

    const docs = await PedidoCorte.find(filtro)
      .select(
        'numeroPedido cliente sucursal sucursalOrigen fechaPedido material espesorMm cantidadPlacas llevaCantos estadoCortes estadoCantos estadoEntrega piezas createdAt updatedAt'
      )
      .sort({ createdAt: -1 })
      .limit(120)
      .lean();

    const pedidos = docs.map(({ piezas, ...rest }) => {
      const { metrosCanto } = calcularResumenCantoPedido(piezas);
      return { ...rest, metrosCanto };
    });

    res.json(pedidos);
  } catch (error) {
    console.error('Error en seguimientoClientes:', error);
    res.status(500).json({ msg: 'Error al consultar seguimiento', error: error.message });
  }
};

exports.obtenerPedidos = async (req, res) => {
  try {
    const { sucursal, estadoCortes, estadoCantos, estadoEntrega, estadoDescarga, q } = req.query;
    const filtro = {};

    if (sucursal && sucursal !== 'Todas') filtro.sucursal = sucursal;
    if (estadoCortes && estadoCortes !== 'Todos') filtro.estadoCortes = estadoCortes;
    if (estadoCantos && estadoCantos !== 'Todos') filtro.estadoCantos = estadoCantos;
    if (estadoEntrega === 'Activos') {
      filtro.estadoEntrega = { $ne: 'Entregado' };
    } else if (estadoEntrega && estadoEntrega !== 'Todos') {
      filtro.estadoEntrega = estadoEntrega;
    }
    if (estadoDescarga === 'Pendientes') filtro.descargadoPorRioBlanco = { $ne: true };
    if (estadoDescarga === 'Descargados') filtro.descargadoPorRioBlanco = true;

    if (q && q.trim()) {
      const rx = new RegExp(q.trim(), 'i');
      filtro.$or = [{ cliente: rx }, { material: rx }, { numeroPedido: rx }, { carpetaOrigen: rx }];
    }

    const docs = await PedidoCorte.find(filtro)
      .select('-archivosOriginales')
      .sort({ createdAt: -1 })
      .limit(300)
      .lean();

    const pedidos = docs.map((p) => ({
      ...p,
      ...calcularResumenCantoPedido(p.piezas),
    }));
    res.json(pedidos);
  } catch (error) {
    console.error('Error al obtener pedidos:', error);
    res.status(500).json({ msg: 'Error al obtener pedidos', error: error.message });
  }
};

exports.obtenerEstadisticas = async (req, res) => {
  try {
    const { sucursal = 'Todas', desde = '', hasta = '' } = req.query;
    const pedidos = await PedidoCorte.find({})
      .select(
        'numeroPedido cliente sucursal fechaPedido material espesorMm placaLargoMm placaAnchoMm cantidadPlacas piezas llevaCantos estadoCortes estadoCantos estadoEntrega descargadoPorRioBlanco versionPedido createdAt'
      )
      .lean();

    const stats = calcularEstadisticasPedidos(pedidos, { sucursal, desde, hasta });
    res.json(stats);
  } catch (error) {
    console.error('Error al calcular estadísticas:', error);
    res.status(500).json({ msg: 'Error al calcular estadísticas', error: error.message });
  }
};

exports.obtenerPedidoPorId = async (req, res) => {
  try {
    const pedido = await PedidoCorte.findById(req.params.id).select('-archivosOriginales');
    if (!pedido) return res.status(404).json({ msg: 'Pedido no encontrado' });
    res.json(pedido);
  } catch (error) {
    res.status(500).json({ msg: 'Error al obtener pedido', error: error.message });
  }
};

// Lectura pública reducida para abrir la etiqueta al escanear el QR desde celular
exports.obtenerEtiquetaPublica = async (req, res) => {
  try {
    const raw = String(req.params.id || '').trim();
    const mongoose = require('mongoose');
    const filtro = mongoose.Types.ObjectId.isValid(raw)
      ? { _id: raw }
      : { numeroPedido: new RegExp(`^${raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') };

    const pedido = await PedidoCorte.findOne(filtro).select(
      'numeroPedido cliente sucursal sucursalOrigen fechaPedido material espesorMm placaLargoMm placaAnchoMm cantidadPlacas llevaCantos estadoCortes estadoCantos estadoEntrega observaciones versionPedido piezas'
    );
    if (!pedido) return res.status(404).json({ msg: 'Pedido no encontrado' });
    res.json(pedido);
  } catch (error) {
    res.status(500).json({ msg: 'Error al obtener etiqueta del pedido', error: error.message });
  }
};

exports.previsualizarImportacion = async (req, res) => {
  try {
    const { xmlContenido, archivosEmf, tempTxt, carpetaOrigen } = req.body;
    const parsed = combinarPedidoLepton({ xmlContenido, archivosEmf, tempTxt, carpetaOrigen });

    const huella = `${(carpetaOrigen || '').toLowerCase()}|${parsed.cliente.toLowerCase()}|${parsed.material.toLowerCase()}`;
    const duplicado = await PedidoCorte.findOne({ huellaImportacion: huella }).select(
      'numeroPedido sucursal createdAt'
    );

    res.json({
      ...parsed,
      carpetaOrigen: carpetaOrigen || '',
      huellaImportacion: huella,
      duplicado: duplicado || null,
    });
  } catch (error) {
    console.error('Error al previsualizar importación:', error);
    res.status(500).json({ msg: 'Error al analizar los archivos del pedido', error: error.message });
  }
};

exports.importarPedido = async (req, res) => {
  try {
    const {
      sucursal = 'Rio Blanco',
      sucursalOrigen,
      fechaPedido,
      observaciones = '',
      permitirDuplicado = false,
    } = req.body;

    const datos = prepararDatosLepton(req.body);
    const { parsed, clienteFinal, huella, emfSanitizados, tieneArchivos, xmlNombre, xmlContenido, tempTxt, carpetaOrigen } = datos;
    const sucursalDestino = sucursal === 'Iriarte' ? 'Iriarte' : 'Rio Blanco';
    const origenSuc = sucursalOrigen || req.userSucursal || 'Iriarte';

    if (!permitirDuplicado && carpetaOrigen) {
      const existente = await PedidoCorte.findOne({ huellaImportacion: huella });
      if (existente) {
        return res.status(409).json({
          status: 'duplicado',
          msg: `Este pedido ya fue pasado como ${existente.numeroPedido} (${existente.sucursal}).`,
          existente,
        });
      }
    }

    const numeroPedido = await generarNumeroPedido();
    const nuevo = new PedidoCorte({
      numeroPedido,
      cliente: clienteFinal,
      sucursal: sucursalDestino,
      sucursalOrigen: origenSuc === 'Rio Blanco' ? 'Rio Blanco' : 'Iriarte',
      fechaPedido: normalizarFechaPedido(fechaPedido, carpetaOrigen),
      material: parsed.material,
      espesorMm: parsed.espesorMm,
      placaLargoMm: parsed.placaLargoMm,
      placaAnchoMm: parsed.placaAnchoMm,
      cantidadPlacas: parsed.cantidadPlacas,
      panelesXml: parsed.panelesXml,
      piezas: parsed.piezas,
      llevaCantos: parsed.llevaCantos,
      estadoCortes: 'Pendiente',
      estadoCantos: parsed.llevaCantos ? 'Pendiente' : 'No lleva',
      estadoEntrega: 'En taller',
      observaciones,
      carpetaOrigen,
      huellaImportacion: huella,
      creadoPor: req.userNombre || origenSuc,
      tieneArchivos,
      versionPedido: 1,
      archivosOriginales: {
        xmlNombre,
        xmlContenido,
        tempTxt,
        archivosEmf: emfSanitizados,
      },
    });

    await nuevo.save();
    const pedidoRespuesta = nuevo.toObject();
    delete pedidoRespuesta.archivosOriginales;
    emitirAlertaPedido(req, 'pedido-nuevo', pedidoRespuesta);

    res.status(201).json({
      status: '1',
      msg: `Pedido ${numeroPedido} enviado a ${sucursalDestino}`,
      pedido: pedidoRespuesta,
    });
  } catch (error) {
    console.error('Error al importar pedido:', error);
    res.status(500).json({ msg: 'Error al importar pedido', error: error.message });
  }
};

// Re-importar XML / EMF sobre un pedido existente (modificación de pedido manteniendo PED-XXXX)
exports.reimportarPedido = async (req, res) => {
  try {
    const pedido = await PedidoCorte.findById(req.params.id);
    if (!pedido) return res.status(404).json({ msg: 'Pedido no encontrado' });

    const datos = prepararDatosLepton({
      ...req.body,
      clienteOverride: req.body.clienteOverride || req.body.cliente || pedido.cliente,
    });
    const { parsed, clienteFinal, huella, emfSanitizados, tieneArchivos, xmlNombre, xmlContenido, tempTxt, carpetaOrigen } = datos;

    if (!tieneArchivos) {
      return res.status(400).json({ msg: 'Debes adjuntar al menos el XML o archivos .emf actualizados.' });
    }

    if (clienteFinal) pedido.cliente = clienteFinal;
    if (req.body.sucursal === 'Iriarte' || req.body.sucursal === 'Rio Blanco') {
      pedido.sucursal = req.body.sucursal;
    }
    if (req.body.fechaPedido) {
      pedido.fechaPedido = normalizarFechaPedido(req.body.fechaPedido, carpetaOrigen);
    } else if (carpetaOrigen) {
      const fechaDeCarpeta = normalizarFechaPedido('', carpetaOrigen);
      if (fechaDeCarpeta) pedido.fechaPedido = fechaDeCarpeta;
    }
    if (req.body.observaciones !== undefined) {
      pedido.observaciones = req.body.observaciones;
    }

    pedido.material = parsed.material || pedido.material;
    pedido.espesorMm = parsed.espesorMm || pedido.espesorMm;
    pedido.placaLargoMm = parsed.placaLargoMm || pedido.placaLargoMm;
    pedido.placaAnchoMm = parsed.placaAnchoMm || pedido.placaAnchoMm;
    pedido.cantidadPlacas = parsed.cantidadPlacas || pedido.cantidadPlacas;
    pedido.panelesXml = parsed.panelesXml;
    pedido.piezas = parsed.piezas;
    pedido.llevaCantos = parsed.llevaCantos;

    if (!parsed.llevaCantos) {
      pedido.estadoCantos = 'No lleva';
    } else if (pedido.estadoCantos === 'No lleva') {
      pedido.estadoCantos = 'Pendiente';
    }

    if (carpetaOrigen) pedido.carpetaOrigen = carpetaOrigen;
    pedido.huellaImportacion = huella;
    pedido.tieneArchivos = tieneArchivos;
    pedido.archivosOriginales = {
      xmlNombre,
      xmlContenido,
      tempTxt,
      archivosEmf: emfSanitizados,
    };
    pedido.versionPedido = (pedido.versionPedido || 1) + 1;
    pedido.fechaUltimaModificacion = new Date();
    // Al modificarse vuelve a quedar pendiente de descarga para Rio Blanco
    pedido.descargadoPorRioBlanco = false;
    pedido.fechaDescarga = null;

    await pedido.save();
    const pedidoRespuesta = pedido.toObject();
    delete pedidoRespuesta.archivosOriginales;
    emitirAlertaPedido(req, 'pedido-actualizado', pedidoRespuesta);

    res.json({
      status: '1',
      msg: `Pedido ${pedido.numeroPedido} actualizado (v${pedido.versionPedido}). Quedó pendiente para volver a descargar.`,
      pedido: pedidoRespuesta,
    });
  } catch (error) {
    console.error('Error al reimportar pedido:', error);
    res.status(500).json({ msg: 'Error al reimportar el pedido', error: error.message });
  }
};

exports.descargarCarpetaZip = async (req, res) => {
  try {
    const pedido = await PedidoCorte.findById(req.params.id);
    if (!pedido) return res.status(404).json({ msg: 'Pedido no encontrado' });

    const frontendUrl = obtenerFrontendUrl(req);
    const { folderBase, entries } = construirEntradasPedido(pedido, '', frontendUrl);
    const zipBuf = buildZipBuffer(entries);
    pedido.descargadoPorRioBlanco = true;
    pedido.fechaDescarga = new Date();
    await pedido.save();

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${folderBase}.zip"`);
    res.send(zipBuf);
  } catch (error) {
    console.error('Error al generar ZIP de pedido:', error);
    res.status(500).json({ msg: 'Error al descargar carpeta del pedido', error: error.message });
  }
};

exports.descargarLoteZip = async (req, res) => {
  try {
    const { ids, soloPendientes = false, fechaPedido, sucursal } = req.body || {};
    const filtro = {};

    if (Array.isArray(ids) && ids.length > 0) {
      filtro._id = { $in: ids };
    } else {
      if (fechaPedido) filtro.fechaPedido = fechaPedido;
      if (sucursal && sucursal !== 'Todas') filtro.sucursal = sucursal;
    }

    if (soloPendientes) {
      filtro.descargadoPorRioBlanco = { $ne: true };
    }

    const pedidos = await PedidoCorte.find(filtro).sort({ numeroPedido: 1 });
    if (!pedidos || pedidos.length === 0) {
      return res.status(404).json({ msg: 'No hay pedidos que coincidan para descargar.' });
    }

    const frontendUrl = obtenerFrontendUrl(req);
    const todasEntradas = [];
    const idsActualizados = [];

    for (const p of pedidos) {
      const diaFolder = (p.fechaPedido || 'SIN_FECHA').replace(/[\\/]+/g, '-');
      const { entries } = construirEntradasPedido(p, diaFolder, frontendUrl);
      todasEntradas.push(...entries);
      idsActualizados.push(p._id);
    }

    const zipBuf = buildZipBuffer(todasEntradas);
    await PedidoCorte.updateMany(
      { _id: { $in: idsActualizados } },
      { $set: { descargadoPorRioBlanco: true, fechaDescarga: new Date() } }
    );

    const tagFecha = fechaPedido ? fechaPedido.replace(/[\\/]+/g, '-') : 'TODOS';
    const sufijo = soloPendientes ? 'PENDIENTES' : 'COMPLETO';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="Pedidos_EMP_${tagFecha}_${sufijo}.zip"`);
    res.send(zipBuf);
  } catch (error) {
    console.error('Error al generar ZIP por lote:', error);
    res.status(500).json({ msg: 'Error al descargar el lote de pedidos', error: error.message });
  }
};

exports.descargarScriptOrganizador = (_req, res) => {
  try {
    const dir = path.join(__dirname, '..', 'scripts-rioblanco');
    const files = ['Organizar_Descargas_EMP.ps1', 'Iniciar_Organizador_EMP.bat', 'README_RIO_BLANCO.txt'];
    const entries = files
      .filter((f) => fs.existsSync(path.join(dir, f)))
      .map((f) => ({
        name: `Organizador_EMP_RioBlanco/${f}`,
        data: fs.readFileSync(path.join(dir, f)),
      }));

    if (entries.length === 0) {
      return res.status(404).json({ msg: 'Script organizador no disponible.' });
    }

    const zipBuf = buildZipBuffer(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="Organizador_EMP_RioBlanco.zip"');
    res.send(zipBuf);
  } catch (error) {
    res.status(500).json({ msg: 'Error al generar script organizador', error: error.message });
  }
};

exports.crearPedidoManual = async (req, res) => {
  try {
    const numeroPedido = await generarNumeroPedido();
    const piezas = Array.isArray(req.body.piezas) ? req.body.piezas : [];
    const llevaCantos = piezas.some(
      (p) => Boolean(p.cantoNombre) || p.bordes?.top || p.bordes?.bottom || p.bordes?.left || p.bordes?.right
    );

    const nuevo = new PedidoCorte({
      numeroPedido,
      cliente: req.body.cliente,
      sucursal: req.body.sucursal === 'Iriarte' ? 'Iriarte' : 'Rio Blanco',
      sucursalOrigen: req.userSucursal === 'Rio Blanco' ? 'Rio Blanco' : 'Iriarte',
      fechaPedido: normalizarFechaPedido(req.body.fechaPedido),
      material: req.body.material,
      espesorMm: Number(req.body.espesorMm) || 18,
      placaLargoMm: Number(req.body.placaLargoMm) || 2750,
      placaAnchoMm: Number(req.body.placaAnchoMm) || 1830,
      cantidadPlacas: Number(req.body.cantidadPlacas) || 1,
      piezas,
      llevaCantos,
      estadoCortes: 'Pendiente',
      estadoCantos: llevaCantos ? 'Pendiente' : 'No lleva',
      estadoEntrega: 'En taller',
      observaciones: req.body.observaciones || '',
      creadoPor: req.userNombre || req.body.sucursal || '',
      tieneArchivos: false,
    });

    await nuevo.save();
    emitirAlertaPedido(req, 'pedido-nuevo', nuevo);
    res.status(201).json({ status: '1', msg: `Pedido ${numeroPedido} creado`, pedido: nuevo });
  } catch (error) {
    console.error('Error al crear pedido manual:', error);
    res.status(500).json({ msg: 'Error al crear pedido', error: error.message });
  }
};

exports.actualizarEstado = async (req, res) => {
  try {
    const pedido = await PedidoCorte.findById(req.params.id).select('-archivosOriginales');
    if (!pedido) return res.status(404).json({ msg: 'Pedido no encontrado' });

    if (req.body.estadoCortes) pedido.estadoCortes = req.body.estadoCortes;
    if (req.body.estadoCantos) pedido.estadoCantos = req.body.estadoCantos;
    if (req.body.estadoEntrega) pedido.estadoEntrega = req.body.estadoEntrega;
    if (req.body.sucursal) pedido.sucursal = req.body.sucursal;
    if (req.body.observaciones !== undefined) pedido.observaciones = req.body.observaciones;

    if (req.body.piezaNumero !== undefined && Array.isArray(pedido.piezas) && pedido.piezas.length > 0) {
      const targetNum = Number(req.body.piezaNumero);
      const pieza =
        pedido.piezas.find((pz) => Number(pz.numero) === targetNum) ||
        (targetNum >= 1 && targetNum <= pedido.piezas.length ? pedido.piezas[targetNum - 1] : null);

      if (pieza) {
        if (typeof req.body.corteListo === 'boolean') {
          pieza.corteListo = req.body.corteListo;
          if (!req.body.estadoCortes) {
            const todasCortadas = pedido.piezas.every((pz) => Boolean(pz.corteListo));
            if (todasCortadas) pedido.estadoCortes = 'Listo';
            else if (pedido.piezas.some((pz) => Boolean(pz.corteListo)) && pedido.estadoCortes === 'Pendiente') {
              pedido.estadoCortes = 'En corte';
            }
          }
        }

        if (typeof req.body.cantoListo === 'boolean') {
          pieza.cantoListo = req.body.cantoListo;
          if (!req.body.estadoCantos) {
            const conCanto = pedido.piezas.filter(
              (pz) =>
                Boolean(pz.cantoNombre) ||
                pz.bordes?.top ||
                pz.bordes?.bottom ||
                pz.bordes?.left ||
                pz.bordes?.right
            );
            const listaEval = conCanto.length > 0 ? conCanto : pedido.piezas;
            const todasPegadas = listaEval.every((pz) => Boolean(pz.cantoListo));
            if (todasPegadas) pedido.estadoCantos = 'Listo';
            else if (listaEval.some((pz) => Boolean(pz.cantoListo)) && pedido.estadoCantos === 'Pendiente') {
              pedido.estadoCantos = 'En pegado';
            }
          }
        }
      }
    }

    await pedido.save();
    res.json({ status: '1', msg: 'Estado actualizado', pedido });
  } catch (error) {
    res.status(500).json({ msg: 'Error al actualizar estado', error: error.message });
  }
};

exports.eliminarPedido = async (req, res) => {
  try {
    const eliminado = await PedidoCorte.findByIdAndDelete(req.params.id);
    if (!eliminado) return res.status(404).json({ msg: 'Pedido no encontrado' });
    res.json({ status: '1', msg: `Pedido ${eliminado.numeroPedido} eliminado` });
  } catch (error) {
    res.status(500).json({ msg: 'Error al eliminar pedido', error: error.message });
  }
};
