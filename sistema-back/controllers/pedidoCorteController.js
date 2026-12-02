const PedidoCorte = require('../models/PedidoCorte');
const { combinarPedidoLepton } = require('../utils/leptonParser');
const { buildZipBuffer } = require('../utils/zipBuilder');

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

function construirEntradasPedido(pedido, prefixFolder = '') {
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
    for (const ef of orig.archivosEmf) {
      if (!ef || !ef.base64) continue;
      entries.push({
        name: `${folderPath}/${ef.nombre || 'etiqueta.emf'}`,
        data: Buffer.from(ef.base64, 'base64'),
      });
    }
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

// Tablero público / para clientes (solo campos seguros de seguimiento)
exports.seguimientoClientes = async (req, res) => {
  try {
    const { q, estadoEntrega } = req.query;
    const filtro = {};
    if (estadoEntrega && estadoEntrega !== 'Todos') {
      filtro.estadoEntrega = estadoEntrega;
    }
    if (q && q.trim()) {
      const rx = new RegExp(q.trim(), 'i');
      filtro.$or = [{ cliente: rx }, { numeroPedido: rx }, { material: rx }];
    }

    const pedidos = await PedidoCorte.find(filtro)
      .select(
        'numeroPedido cliente sucursal sucursalOrigen fechaPedido material espesorMm cantidadPlacas llevaCantos estadoCortes estadoCantos estadoEntrega createdAt updatedAt'
      )
      .sort({ createdAt: -1 })
      .limit(120);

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
    if (estadoEntrega && estadoEntrega !== 'Todos') filtro.estadoEntrega = estadoEntrega;
    if (estadoDescarga === 'Pendientes') filtro.descargadoPorRioBlanco = { $ne: true };
    if (estadoDescarga === 'Descargados') filtro.descargadoPorRioBlanco = true;

    if (q && q.trim()) {
      const rx = new RegExp(q.trim(), 'i');
      filtro.$or = [{ cliente: rx }, { material: rx }, { numeroPedido: rx }, { carpetaOrigen: rx }];
    }

    const pedidos = await PedidoCorte.find(filtro)
      .select('-archivosOriginales')
      .sort({ createdAt: -1 })
      .limit(300);
    res.json(pedidos);
  } catch (error) {
    console.error('Error al obtener pedidos:', error);
    res.status(500).json({ msg: 'Error al obtener pedidos', error: error.message });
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
      xmlNombre = '',
      xmlContenido = '',
      archivosEmf = [],
      tempTxt = '',
      carpetaOrigen = '',
      sucursal = 'Rio Blanco',
      sucursalOrigen,
      clienteOverride,
      fechaPedido,
      observaciones = '',
      permitirDuplicado = false,
    } = req.body;

    const parsed = combinarPedidoLepton({ xmlContenido, archivosEmf, tempTxt, carpetaOrigen });
    const clienteFinal = (clienteOverride || parsed.cliente || '').trim();
    const sucursalDestino = sucursal === 'Iriarte' ? 'Iriarte' : 'Rio Blanco';
    const origenSuc = sucursalOrigen || req.userSucursal || 'Iriarte';
    const huella = `${(carpetaOrigen || '').toLowerCase()}|${clienteFinal.toLowerCase()}|${parsed.material.toLowerCase()}`;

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

    const emfSanitizados = (archivosEmf || []).map((e) => ({
      nombre: e.nombre || 'etiqueta.emf',
      base64: e.base64 && e.base64.includes(',') ? e.base64.split(',')[1] : e.base64 || '',
    }));

    const tieneArchivos = Boolean(xmlContenido) || emfSanitizados.length > 0;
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
      archivosOriginales: {
        xmlNombre: xmlNombre || `${clienteFinal}.xml`,
        xmlContenido,
        tempTxt,
        archivosEmf: emfSanitizados,
      },
    });

    await nuevo.save();
    const pedidoRespuesta = nuevo.toObject();
    delete pedidoRespuesta.archivosOriginales;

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

exports.descargarCarpetaZip = async (req, res) => {
  try {
    const pedido = await PedidoCorte.findById(req.params.id);
    if (!pedido) return res.status(404).json({ msg: 'Pedido no encontrado' });

    const { folderBase, entries } = construirEntradasPedido(pedido);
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

    const todasEntradas = [];
    const idsActualizados = [];

    for (const p of pedidos) {
      const diaFolder = (p.fechaPedido || 'SIN_FECHA').replace(/[\\/]+/g, '-');
      const { entries } = construirEntradasPedido(p, diaFolder);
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
    res.status(201).json({ status: '1', msg: `Pedido ${numeroPedido} creado`, pedido: nuevo });
  } catch (error) {
    console.error('Error al crear pedido manual:', error);
    res.status(500).json({ msg: 'Error al crear pedido', error: error.message });
  }
};

exports.actualizarEstado = async (req, res) => {
  try {
    const update = {};
    if (req.body.estadoCortes) update.estadoCortes = req.body.estadoCortes;
    if (req.body.estadoCantos) update.estadoCantos = req.body.estadoCantos;
    if (req.body.estadoEntrega) update.estadoEntrega = req.body.estadoEntrega;
    if (req.body.sucursal) update.sucursal = req.body.sucursal;
    if (req.body.observaciones !== undefined) update.observaciones = req.body.observaciones;

    const pedido = await PedidoCorte.findByIdAndUpdate(req.params.id, update, { new: true }).select(
      '-archivosOriginales'
    );
    if (!pedido) return res.status(404).json({ msg: 'Pedido no encontrado' });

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
