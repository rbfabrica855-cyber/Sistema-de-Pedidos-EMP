/**
 * Utilidad pura para calcular estadísticas operativas de El Mundo de las Placas (EMP).
 */

function limpiarNombreMaterial(material = '') {
  return String(material || '')
    .trim()
    .replace(/^[A-Z0-9]+_\s*/i, '')
    .replace(/\s+\d+[;,.]\d+\s*[xX]\s*\d+[;,.]\d+.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extraerColorDeMaterial(material = '') {
  const sinMedidas = limpiarNombreMaterial(material)
    .replace(/\s+\d+(?:[.,]\d+)?\s*mm\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!sinMedidas) return 'SIN ESPECIFICAR';

  const sinSustrato = sinMedidas
    .replace(/^(MDF|AGLO|AGLOMERADO|FIBROPLUS|MELAMINA|TERCIADO|FENOLICO|OSB)\s+/i, '')
    .trim();
  return (sinSustrato || sinMedidas).toUpperCase();
}

function parseFechaIsoPedido(fechaPedido = '', createdAt = null) {
  const m = String(fechaPedido || '').trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (m) {
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if (createdAt) {
    const d = new Date(createdAt);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  return '';
}

function calcularMetrosCantoPieza(pz) {
  const b = pz?.bordes || {};
  const largo = Number(pz?.largoMm) || 0;
  const ancho = Number(pz?.anchoMm) || 0;
  const cant = Number(pz?.cantidad) || 0;
  const mmUnit =
    (b.top ? largo : 0) +
    (b.bottom ? largo : 0) +
    (b.left ? ancho : 0) +
    (b.right ? ancho : 0);
  return (mmUnit * cant) / 1000;
}

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function calcularResumenCantoPedido(piezas = []) {
  let metrosTotal = 0;
  const porTipo = new Map();

  for (const pz of piezas || []) {
    const m = calcularMetrosCantoPieza(pz);
    if (m <= 0) continue;
    metrosTotal += m;
    const key = (pz.cantoNombre || 'CANTO').trim().toUpperCase();
    porTipo.set(key, (porTipo.get(key) || 0) + m);
  }

  return {
    metrosCanto: round1(metrosTotal),
    desgloseCantos: Array.from(porTipo.entries()).map(([canto, metros]) => ({
      canto,
      metros: round1(metros),
    })),
  };
}

function calcularEstadisticasPedidos(pedidos = [], filtros = {}) {
  const { sucursal = 'Todas', desde = '', hasta = '' } = filtros;

  const filtrados = pedidos.filter((p) => {
    if (sucursal && sucursal !== 'Todas' && p.sucursal !== sucursal) return false;
    const iso = parseFechaIsoPedido(p.fechaPedido, p.createdAt);
    if (desde && (!iso || iso < desde)) return false;
    if (hasta && (!iso || iso > hasta)) return false;
    return true;
  });

  const resumen = {
    totalPedidos: 0,
    pedidosCortados: 0,
    pedidosEnCorte: 0,
    pedidosPendientesCorte: 0,
    pedidosConCantoListo: 0,
    pedidosListosRetirar: 0,
    pedidosEntregados: 0,
    pedidosDescargados: 0,
    pedidosPendientesDescarga: 0,
    pedidosModificados: 0,
    totalPlacas: 0,
    placasCortadas: 0,
    placasEnCorte: 0,
    placasPendientes: 0,
    totalPiezas: 0,
    piezasCortadas: 0,
    piezasConCantoListo: 0,
    m2PlacasTotal: 0,
    m2PiezasTotal: 0,
    aprovechamientoPct: 0,
    metrosCantoTotal: 0,
    metrosCantoPegados: 0,
  };

  const coloresMap = new Map();
  const materialesMap = new Map();
  const cantosMap = new Map();
  const espesoresMap = new Map();
  const diasMap = new Map();
  const sucursalesMap = new Map();
  const clientesMap = new Map();

  const estadosCortesMap = { Pendiente: 0, 'En corte': 0, Listo: 0 };
  const estadosCantosMap = { 'No lleva': 0, Pendiente: 0, 'En pegado': 0, Listo: 0 };
  const estadosEntregaMap = { 'En taller': 0, 'Listo para retirar': 0, Entregado: 0 };

  for (const p of filtrados) {
    const placas = Number(p.cantidadPlacas) || 0;
    const largoPlaca = Number(p.placaLargoMm) || 2750;
    const anchoPlaca = Number(p.placaAnchoMm) || 1830;
    const m2PlacaPedido = (largoPlaca * anchoPlaca * placas) / 1_000_000;
    const cortadoPedido = p.estadoCortes === 'Listo';
    const cantosPedidoListo = p.estadoCantos === 'Listo';

    let piezasPedido = 0;
    let piezasCortadasPedido = 0;
    let piezasCantoPedido = 0;
    let m2PiezasPedido = 0;
    let metrosCantoPedido = 0;
    let metrosCantoPegadosPedido = 0;
    const cantosVistosEnPedido = new Set();

    for (const pz of p.piezas || []) {
      const cant = Number(pz.cantidad) || 0;
      const m2Pz = ((Number(pz.largoMm) || 0) * (Number(pz.anchoMm) || 0) * cant) / 1_000_000;
      const mCanto = calcularMetrosCantoPieza(pz);
      const tieneCantoPz =
        Boolean(pz.cantoNombre) ||
        pz.bordes?.top ||
        pz.bordes?.bottom ||
        pz.bordes?.left ||
        pz.bordes?.right;

      piezasPedido += cant;
      m2PiezasPedido += m2Pz;
      if (cortadoPedido || pz.corteListo) piezasCortadasPedido += cant;
      if (tieneCantoPz) {
        metrosCantoPedido += mCanto;
        if (cantosPedidoListo || pz.cantoListo) {
          piezasCantoPedido += cant;
          metrosCantoPegadosPedido += mCanto;
        }
        const cantoKey = (pz.cantoNombre || 'CANTO SIN NOMBRE').trim().toUpperCase();
        const prevCanto = cantosMap.get(cantoKey) || {
          canto: cantoKey,
          metros: 0,
          piezas: 0,
          pedidos: 0,
        };
        prevCanto.metros += mCanto;
        prevCanto.piezas += cant;
        if (!cantosVistosEnPedido.has(cantoKey)) {
          prevCanto.pedidos += 1;
          cantosVistosEnPedido.add(cantoKey);
        }
        cantosMap.set(cantoKey, prevCanto);
      }
    }

    resumen.totalPedidos += 1;
    resumen.totalPlacas += placas;
    resumen.totalPiezas += piezasPedido;
    resumen.piezasCortadas += piezasCortadasPedido;
    resumen.piezasConCantoListo += piezasCantoPedido;
    resumen.m2PlacasTotal += m2PlacaPedido;
    resumen.m2PiezasTotal += m2PiezasPedido;
    resumen.metrosCantoTotal += metrosCantoPedido;
    resumen.metrosCantoPegados += metrosCantoPegadosPedido;

    if (p.estadoCortes === 'Listo') {
      resumen.pedidosCortados += 1;
      resumen.placasCortadas += placas;
    } else if (p.estadoCortes === 'En corte') {
      resumen.pedidosEnCorte += 1;
      resumen.placasEnCorte += placas;
    } else {
      resumen.pedidosPendientesCorte += 1;
      resumen.placasPendientes += placas;
    }

    if (p.estadoCantos === 'Listo') resumen.pedidosConCantoListo += 1;
    if (p.estadoEntrega === 'Listo para retirar') resumen.pedidosListosRetirar += 1;
    if (p.estadoEntrega === 'Entregado') resumen.pedidosEntregados += 1;
    if (p.descargadoPorRioBlanco) resumen.pedidosDescargados += 1;
    else resumen.pedidosPendientesDescarga += 1;
    if ((p.versionPedido || 1) > 1) resumen.pedidosModificados += 1;

    if (estadosCortesMap[p.estadoCortes] !== undefined) estadosCortesMap[p.estadoCortes] += 1;
    if (estadosCantosMap[p.estadoCantos] !== undefined) estadosCantosMap[p.estadoCantos] += 1;
    if (estadosEntregaMap[p.estadoEntrega] !== undefined) estadosEntregaMap[p.estadoEntrega] += 1;

    // Color
    const color = extraerColorDeMaterial(p.material);
    const prevColor = coloresMap.get(color) || {
      color,
      placas: 0,
      placasCortadas: 0,
      pedidos: 0,
      piezas: 0,
      m2: 0,
    };
    prevColor.placas += placas;
    if (cortadoPedido) prevColor.placasCortadas += placas;
    prevColor.pedidos += 1;
    prevColor.piezas += piezasPedido;
    prevColor.m2 += m2PiezasPedido;
    coloresMap.set(color, prevColor);

    // Material exacto limpio
    const matLimpio = limpiarNombreMaterial(p.material) || 'SIN MATERIAL';
    const prevMat = materialesMap.get(matLimpio) || {
      material: matLimpio,
      espesorMm: Number(p.espesorMm) || 0,
      placas: 0,
      placasCortadas: 0,
      pedidos: 0,
      piezas: 0,
      m2: 0,
    };
    prevMat.placas += placas;
    if (cortadoPedido) prevMat.placasCortadas += placas;
    prevMat.pedidos += 1;
    prevMat.piezas += piezasPedido;
    prevMat.m2 += m2PiezasPedido;
    materialesMap.set(matLimpio, prevMat);

    // Espesor
    const esp = Number(p.espesorMm) || 0;
    const espKey = esp > 0 ? `${esp} mm` : 'Otro';
    const prevEsp = espesoresMap.get(espKey) || {
      espesorMm: esp,
      label: espKey,
      placas: 0,
      placasCortadas: 0,
      pedidos: 0,
    };
    prevEsp.placas += placas;
    if (cortadoPedido) prevEsp.placasCortadas += placas;
    prevEsp.pedidos += 1;
    espesoresMap.set(espKey, prevEsp);

    // Día
    const fechaTxt = (p.fechaPedido || 'Sin fecha').trim();
    const fechaIso = parseFechaIsoPedido(p.fechaPedido, p.createdAt) || '0000-00-00';
    const prevDia = diasMap.get(fechaTxt) || {
      fecha: fechaTxt,
      fechaIso,
      pedidos: 0,
      placas: 0,
      placasCortadas: 0,
      piezas: 0,
    };
    prevDia.pedidos += 1;
    prevDia.placas += placas;
    if (cortadoPedido) prevDia.placasCortadas += placas;
    prevDia.piezas += piezasPedido;
    diasMap.set(fechaTxt, prevDia);

    // Sucursal destino
    const suc = p.sucursal || 'Rio Blanco';
    const prevSuc = sucursalesMap.get(suc) || {
      sucursal: suc,
      pedidos: 0,
      placas: 0,
      placasCortadas: 0,
      piezas: 0,
    };
    prevSuc.pedidos += 1;
    prevSuc.placas += placas;
    if (cortadoPedido) prevSuc.placasCortadas += placas;
    prevSuc.piezas += piezasPedido;
    sucursalesMap.set(suc, prevSuc);

    // Cliente
    const cli = (p.cliente || 'SIN NOMBRE').trim().toUpperCase();
    const prevCli = clientesMap.get(cli) || {
      cliente: cli,
      pedidos: 0,
      placas: 0,
      placasCortadas: 0,
      piezas: 0,
      ultimaFecha: fechaTxt,
      ultimaIso: fechaIso,
    };
    prevCli.pedidos += 1;
    prevCli.placas += placas;
    if (cortadoPedido) prevCli.placasCortadas += placas;
    prevCli.piezas += piezasPedido;
    if (fechaIso > prevCli.ultimaIso) {
      prevCli.ultimaIso = fechaIso;
      prevCli.ultimaFecha = fechaTxt;
    }
    clientesMap.set(cli, prevCli);
  }

  resumen.m2PlacasTotal = round2(resumen.m2PlacasTotal);
  resumen.m2PiezasTotal = round2(resumen.m2PiezasTotal);
  resumen.aprovechamientoPct =
    resumen.m2PlacasTotal > 0 ? round1(Math.min(100, (resumen.m2PiezasTotal / resumen.m2PlacasTotal) * 100)) : 0;
  resumen.metrosCantoTotal = round1(resumen.metrosCantoTotal);
  resumen.metrosCantoPegados = round1(resumen.metrosCantoPegados);

  const divPlacas = resumen.totalPlacas || 1;
  const coloresMasUsados = Array.from(coloresMap.values())
    .sort((a, b) => b.placas - a.placas || b.pedidos - a.pedidos)
    .slice(0, 15)
    .map((c) => ({
      ...c,
      m2: round2(c.m2),
      porcentajePlacas: round1((c.placas / divPlacas) * 100),
    }));

  const materialesMasUsados = Array.from(materialesMap.values())
    .sort((a, b) => b.placas - a.placas || b.pedidos - a.pedidos)
    .slice(0, 15)
    .map((m) => ({
      ...m,
      m2: round2(m.m2),
      porcentajePlacas: round1((m.placas / divPlacas) * 100),
    }));

  const cantosMasUsados = Array.from(cantosMap.values())
    .sort((a, b) => b.metros - a.metros || b.piezas - a.piezas)
    .slice(0, 12)
    .map((c) => ({
      ...c,
      metros: round1(c.metros),
    }));

  const porEspesor = Array.from(espesoresMap.values())
    .sort((a, b) => b.placas - a.placas)
    .map((e) => ({
      ...e,
      porcentajePlacas: round1((e.placas / divPlacas) * 100),
    }));

  const porDia = Array.from(diasMap.values())
    .sort((a, b) => b.fechaIso.localeCompare(a.fechaIso))
    .slice(0, 30);

  const porSucursal = Array.from(sucursalesMap.values()).sort((a, b) => b.placas - a.placas);

  const topClientes = Array.from(clientesMap.values())
    .sort((a, b) => b.placas - a.placas || b.pedidos - a.pedidos)
    .slice(0, 10)
    .map(({ ultimaIso, ...rest }) => rest);

  return {
    resumen,
    coloresMasUsados,
    materialesMasUsados,
    cantosMasUsados,
    porEspesor,
    porDia,
    porSucursal,
    estados: {
      cortes: estadosCortesMap,
      cantos: estadosCantosMap,
      entrega: estadosEntregaMap,
    },
    topClientes,
  };
}

module.exports = {
  calcularEstadisticasPedidos,
  calcularMetrosCantoPieza,
  calcularResumenCantoPedido,
  limpiarNombreMaterial,
  extraerColorDeMaterial,
};
