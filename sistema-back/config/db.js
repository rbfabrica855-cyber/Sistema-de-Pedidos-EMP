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

const conectarDB = async () => {
  const mongoUri =
    process.env.DB_MONGO ||
    process.env.MONGODB_URI ||
    process.env.MONGO_URI ||
    '';

  if (!mongoUri.trim()) {
    console.error(
      'ERROR: No se encontró la variable de entorno DB_MONGO (ni MONGODB_URI / MONGO_URI). ' +
        'En Render, ve a tu servicio -> Environment -> Add Environment Variable y agrega DB_MONGO con la URI de MongoDB Atlas.'
    );
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoUri.trim());
    console.log('Base de datos Conectada');
  } catch (error) {
    console.error('Error al conectar con MongoDB:', error.message || error);
    process.exit(1);
  }
};

module.exports = conectarDB;
