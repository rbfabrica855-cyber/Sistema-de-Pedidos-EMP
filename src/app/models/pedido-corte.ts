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
  createdAt?: string;
  updatedAt?: string;
}
