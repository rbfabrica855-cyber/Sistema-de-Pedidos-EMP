const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

// Cargar variables locales o Secret Files (Render) si existen; en Render se leen desde process.env
const envCandidates = [
  path.join(__dirname, '..', 'variables.env'),
  path.join(__dirname, '..', '.env'),
  '/etc/secrets/variables.env',
];

for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}

let lastDbError = null;
let retryTimer = null;

const conectarDB = async () => {
  const mongoUri =
    process.env.DB_MONGO ||
    process.env.MONGODB_URI ||
    process.env.MONGO_URI ||
    '';

  if (!mongoUri.trim()) {
    lastDbError = 'Falta variable de entorno DB_MONGO / MONGODB_URI / MONGO_URI';
    console.error(
      'ERROR: No se encontró la variable de entorno DB_MONGO (ni MONGODB_URI / MONGO_URI). ' +
        'En Render, ve a tu servicio -> Environment -> Add Environment Variable y agrega DB_MONGO con la URI de MongoDB Atlas.'
    );
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoUri.trim(), {
      serverSelectionTimeoutMS: 10000,
    });
    lastDbError = null;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    console.log('Base de datos Conectada');
  } catch (error) {
    lastDbError = error.message || String(error);
    console.error(
      'Error al conectar con MongoDB (revisa Network Access 0.0.0.0/0 en Atlas y DB_MONGO):',
      lastDbError
    );
    if (!retryTimer) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        conectarDB();
      }, 15000);
    }
  }
};

conectarDB.getLastDbError = () => lastDbError;

module.exports = conectarDB;
