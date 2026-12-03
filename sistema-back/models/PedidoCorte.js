const mongoose = require('mongoose');

const PiezaSchema = new mongoose.Schema(
  {
    numero: { type: Number, default: 1 },
    cantidad: { type: Number, required: true, min: 1 },
    largoMm: { type: Number, required: true },
    anchoMm: { type: Number, required: true },
    cantoNombre: { type: String, default: '' },
    bordes: {
      top: { type: Boolean, default: false },
      bottom: { type: Boolean, default: false },
      left: { type: Boolean, default: false },
      right: { type: Boolean, default: false },
    },
    origenArchivo: { type: String, default: '' },
    corteListo: { type: Boolean, default: false },
    cantoListo: { type: Boolean, default: false },
  },
  { _id: true }
);

const PanelXmlSchema = new mongoose.Schema(
  {
    panelNombre: { type: String, default: 'panel1' },
    largoMm: { type: Number, default: 2750 },
    anchoMm: { type: Number, default: 1830 },
    cantidadPlacas: { type: Number, default: 1 },
    sawMm: { type: Number, default: 4.4 },
  },
  { _id: false }
);

const PedidoCorteSchema = new mongoose.Schema(
  {
    numeroPedido: { type: String, required: true, unique: true },
    cliente: { type: String, required: true, trim: true },
    sucursal: {
      type: String,
      enum: ['Rio Blanco', 'Iriarte'],
      required: true,
      default: 'Rio Blanco',
    },
    sucursalOrigen: {
      type: String,
      enum: ['Iriarte', 'Rio Blanco'],
      default: 'Iriarte',
    },
    fechaPedido: { type: String, default: '' },
    material: { type: String, required: true, trim: true },
    espesorMm: { type: Number, default: 18 },
    placaLargoMm: { type: Number, default: 2750 },
    placaAnchoMm: { type: Number, default: 1830 },
    cantidadPlacas: { type: Number, default: 1 },
    panelesXml: { type: [PanelXmlSchema], default: [] },
    piezas: { type: [PiezaSchema], default: [] },
    llevaCantos: { type: Boolean, default: false },
    estadoCortes: {
      type: String,
      enum: ['Pendiente', 'En corte', 'Listo'],
      default: 'Pendiente',
    },
    estadoCantos: {
      type: String,
      enum: ['No lleva', 'Pendiente', 'En pegado', 'Listo'],
      default: 'No lleva',
    },
    estadoEntrega: {
      type: String,
      enum: ['En taller', 'Listo para retirar', 'Entregado'],
      default: 'En taller',
    },
    observaciones: { type: String, default: '' },
    carpetaOrigen: { type: String, default: '' },
    huellaImportacion: { type: String, default: '', index: true },
    creadoPor: { type: String, default: '' },
    tieneArchivos: { type: Boolean, default: false },
    descargadoPorRioBlanco: { type: Boolean, default: false },
    fechaDescarga: { type: Date },
    versionPedido: { type: Number, default: 1 },
    fechaUltimaModificacion: { type: Date },
    archivosOriginales: {
      xmlNombre: { type: String, default: '' },
      xmlContenido: { type: String, default: '' },
      tempTxt: { type: String, default: '' },
      archivosEmf: [
        {
          nombre: { type: String },
          base64: { type: String },
        },
      ],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PedidoCorte', PedidoCorteSchema);
