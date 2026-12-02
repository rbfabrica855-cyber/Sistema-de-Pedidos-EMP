const crypto = require('crypto');

let runtimeFallback = null;

/**
 * Devuelve JWT_SECRET configurado o genera una clave aleatoria por proceso
 * si no está definida en el entorno.
 */
function getJwtSecret() {
  const configured = (process.env.JWT_SECRET || '').trim();
  if (configured) return configured;

  if (!runtimeFallback) {
    runtimeFallback = crypto.randomBytes(32).toString('hex');
    console.warn(
      'AVISO: Falta JWT_SECRET en las variables de entorno; usando clave temporal en memoria (agregá JWT_SECRET en Render para mantener sesiones tras reinicios).'
    );
  }
  return runtimeFallback;
}

module.exports = { getJwtSecret };
