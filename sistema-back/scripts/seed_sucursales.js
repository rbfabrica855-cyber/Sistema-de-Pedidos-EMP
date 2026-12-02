const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', 'variables.env') });
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Paciente = require('../models/Paciente');

async function seed() {
  await mongoose.connect(process.env.DB_MONGO);
  console.log('Conectado a MongoDB:', mongoose.connection.name);

  const usuarios = [
    {
      dni: 1001,
      username: 'rioblanco',
      nombre: 'Sucursal Rio Blanco',
      sucursal: 'Rio Blanco',
      telefono: '3880001001',
      email: 'rioblanco@emp.com',
      rol: 'sucursal',
      passPlain: 'rioblanco2026',
    },
    {
      dni: 1002,
      username: 'iriarte',
      nombre: 'Sucursal Iriarte',
      sucursal: 'Iriarte',
      telefono: '3880001002',
      email: 'iriarte@emp.com',
      rol: 'sucursal',
      passPlain: 'iriarte2026',
    },
    {
      dni: 9999,
      username: 'admin',
      nombre: 'Administrador EMP',
      sucursal: 'Rio Blanco',
      telefono: '3880009999',
      email: 'admin@emp.com',
      rol: 'admin',
      passPlain: 'admin2026',
    },
  ];

  for (const u of usuarios) {
    const existing = await Paciente.findOne({
      $or: [{ username: u.username }, { dni: u.dni }],
    });
    const hash = bcrypt.hashSync(u.passPlain, 12);
    if (existing) {
      existing.username = u.username;
      existing.sucursal = u.sucursal;
      existing.nombre = u.nombre;
      existing.rol = u.rol;
      existing.passw = hash;
      await existing.save();
      console.log(`Actualizado usuario: ${u.username} (DNI ${u.dni}, sucursal: ${u.sucursal})`);
    } else {
      await Paciente.create({
        dni: u.dni,
        username: u.username,
        nombre: u.nombre,
        sucursal: u.sucursal,
        telefono: u.telefono,
        email: u.email,
        rol: u.rol,
        passw: hash,
      });
      console.log(`Creado usuario: ${u.username} (DNI ${u.dni}, sucursal: ${u.sucursal})`);
    }
  }

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('Error en seed:', err);
  process.exit(1);
});
