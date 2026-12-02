const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/pedidoCorteController');
const { checkToken } = require('../utils/middleware');

// Ruta pública para tablero de seguimiento de clientes
router.get('/seguimiento', ctrl.seguimientoClientes);

router.get('/', checkToken, ctrl.obtenerPedidos);
router.post('/descargar-lote', checkToken, ctrl.descargarLoteZip);
router.get('/:id/descargar', checkToken, ctrl.descargarCarpetaZip);
router.get('/:id', checkToken, ctrl.obtenerPedidoPorId);
router.post('/previsualizar', checkToken, ctrl.previsualizarImportacion);
router.post('/importar', checkToken, ctrl.importarPedido);
router.post('/', checkToken, ctrl.crearPedidoManual);
router.patch('/:id/estado', checkToken, ctrl.actualizarEstado);
router.delete('/:id', checkToken, ctrl.eliminarPedido);

module.exports = router;
