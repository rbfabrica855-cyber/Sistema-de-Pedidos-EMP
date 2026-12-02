export interface PrestacionItem {
  _id?: string;
  item: number;
  codigo: string;
  descripcion: string;
  honorarios: number;
  gastos: number;
  medicacion: number;
  total: number;
  activo?: boolean;
}

export interface TipoPacienteArancel {
  id: string;
  nombre: string;
  porcentajeRecargo: number;
  descripcion: string;
}

export const ARANCEL_TIPOS_DATA: TipoPacienteArancel[] = [
  {
    id: 'particular',
    nombre: 'Paciente Particular',
    porcentajeRecargo: 0,
    descripcion: 'Valor base del nomenclador (+0%)'
  },
  {
    id: 'extranjero',
    nombre: 'Paciente Extranjero',
    porcentajeRecargo: 50,
    descripcion: 'Recargo +50% sobre el nomenclador'
  },
  {
    id: 'medicina_laboral',
    nombre: 'Paciente Medicina Laboral',
    porcentajeRecargo: 20,
    descripcion: 'Recargo +20% sobre el nomenclador'
  }
];

export interface ItemCobroArancelamiento {
  item: number;
  codigo: string;
  descripcion: string;
  honorarios: number;
  gastos: number;
  medicacion: number;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
  porcentajeRecargo: number;
  importeCobrar: number;
}

export interface ComprobanteArancelamiento {
  _id?: string;
  numeroComprobante?: string;
  tipoDocumento: string;
  fecha: string | Date;
  paciente: string;
  dni: number | string;
  referencia?: string;
  tipoPaciente: string;
  porcentajeRecargo: number;
  observaciones?: string;
  items: ItemCobroArancelamiento[];
  totalHonorarios?: number;
  totalGastos?: number;
  totalMedicacion?: number;
  subtotalGeneral: number;
  totalRecargo: number;
  totalACobrar: number;
  usuarioEmisor?: string;
  createdAt?: string | Date;
}
