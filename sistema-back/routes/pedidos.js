const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/pedidoCorteController');
const { checkToken } = require('../utils/middleware');

// Rutas públicas para clientes y escaneo de etiqueta por QR
router.get('/seguimiento', ctrl.seguimientoClientes);
router.get('/etiqueta-publica/:id', ctrl.obtenerEtiquetaPublica);

router.get('/', checkToken, ctrl.obtenerPedidos);
router.get('/estadisticas', checkToken, ctrl.obtenerEstadisticas);
router.get('/script-organizador', checkToken, ctrl.descargarScriptOrganizador);
router.post('/descargar-lote', checkToken, ctrl.descargarLoteZip);
router.get('/:id/descargar', checkToken, ctrl.descargarCarpetaZip);
router.get('/:id', checkToken, ctrl.obtenerPedidoPorId);
router.post('/previsualizar', checkToken, ctrl.previsualizarImportacion);
router.post('/importar', checkToken, ctrl.importarPedido);
router.put('/:id/reimportar', checkToken, ctrl.reimportarPedido);
router.post('/', checkToken, ctrl.crearPedidoManual);
router.patch('/:id/estado', checkToken, ctrl.actualizarEstado);
router.delete('/:id', checkToken, ctrl.eliminarPedido);

module.exports = router;
