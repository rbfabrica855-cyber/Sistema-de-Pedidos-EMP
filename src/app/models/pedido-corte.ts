export interface BordesCanto {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
}

export interface PiezaCorte {
  _id?: string;
  numero: number;
  cantidad: number;
  largoMm: number;
  anchoMm: number;
  cantoNombre: string;
  bordes: BordesCanto;
  origenArchivo?: string;
  corteListo?: boolean;
  cantoListo?: boolean;
}

export interface PanelXml {
  panelNombre: string;
  largoMm: number;
  anchoMm: number;
  cantidadPlacas: number;
  sawMm: number;
}

export type SucursalEMP = 'Rio Blanco' | 'Iriarte';
export type EstadoCortes = 'Pendiente' | 'En corte' | 'Listo';
export type EstadoCantos = 'No lleva' | 'Pendiente' | 'En pegado' | 'Listo';
export type EstadoEntrega = 'En taller' | 'Listo para retirar' | 'Entregado';

export interface PedidoCorte {
  _id?: string;
  numeroPedido: string;
  cliente: string;
  sucursal: SucursalEMP;
  sucursalOrigen?: SucursalEMP;
  fechaPedido: string;
  material: string;
  espesorMm: number;
  placaLargoMm: number;
  placaAnchoMm: number;
  cantidadPlacas: number;
  panelesXml?: PanelXml[];
  piezas: PiezaCorte[];
  llevaCantos: boolean;
  estadoCortes: EstadoCortes;
  estadoCantos: EstadoCantos;
  estadoEntrega: EstadoEntrega;
  observaciones?: string;
  carpetaOrigen?: string;
  creadoPor?: string;
  tieneArchivos?: boolean;
  descargadoPorRioBlanco?: boolean;
  versionPedido?: number;
  fechaUltimaModificacion?: string;
  metrosCanto?: number;
  desgloseCantos?: { canto: string; metros: number }[];
  createdAt?: string;
  updatedAt?: string;
}

export interface EstadisticasPedidosResponse {
  resumen: {
    totalPedidos: number;
    pedidosCortados: number;
    pedidosEnCorte: number;
    pedidosPendientesCorte: number;
    pedidosConCantoListo: number;
    pedidosListosRetirar: number;
    pedidosEntregados: number;
    pedidosDescargados: number;
    pedidosPendientesDescarga: number;
    pedidosModificados: number;
    totalPlacas: number;
    placasCortadas: number;
    placasEnCorte: number;
    placasPendientes: number;
    totalPiezas: number;
    piezasCortadas: number;
    piezasConCantoListo: number;
    m2PlacasTotal: number;
    m2PiezasTotal: number;
    aprovechamientoPct: number;
    metrosCantoTotal: number;
    metrosCantoPegados: number;
  };
  coloresMasUsados: {
    color: string;
    placas: number;
    placasCortadas: number;
    pedidos: number;
    piezas: number;
    m2: number;
    porcentajePlacas: number;
  }[];
  materialesMasUsados: {
    material: string;
    espesorMm: number;
    placas: number;
    placasCortadas: number;
    pedidos: number;
    piezas: number;
    m2: number;
    porcentajePlacas: number;
  }[];
  cantosMasUsados: {
    canto: string;
    metros: number;
    piezas: number;
    pedidos: number;
  }[];
  porEspesor: {
    espesorMm: number;
    label: string;
    placas: number;
    placasCortadas: number;
    pedidos: number;
    porcentajePlacas: number;
  }[];
  porDia: {
    fecha: string;
    fechaIso: string;
    pedidos: number;
    placas: number;
    placasCortadas: number;
    piezas: number;
  }[];
  porSucursal: {
    sucursal: string;
    pedidos: number;
    placas: number;
    placasCortadas: number;
    piezas: number;
  }[];
  estados: {
    cortes: Record<string, number>;
    cantos: Record<string, number>;
    entrega: Record<string, number>;
  };
  topClientes: {
    cliente: string;
    pedidos: number;
    placas: number;
    placasCortadas: number;
    piezas: number;
    ultimaFecha: string;
  }[];
}
