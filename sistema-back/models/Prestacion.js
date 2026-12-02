const mongoose = require('mongoose');

const PrestacionSchema = new mongoose.Schema({
    item: {
        type: Number,
        required: true
    },
    codigo: {
        type: String,
        default: 'S/C',
        trim: true
    },
    descripcion: {
        type: String,
        required: true,
        trim: true
    },
    honorarios: {
        type: Number,
        default: 0
    },
    gastos: {
        type: Number,
        default: 0
    },
    medicacion: {
        type: Number,
        default: 0
    },
    total: {
        type: Number,
        required: true,
        default: 0
    },
    activo: {
        type: Boolean,
        default: true
    }
}, { timestamps: true });

PrestacionSchema.index({ activo: 1, item: 1 });
PrestacionSchema.index({ codigo: 1 });

module.exports = mongoose.model('Prestacion', PrestacionSchema);
