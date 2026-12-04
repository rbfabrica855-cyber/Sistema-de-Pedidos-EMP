const bufferMod = require("buffer");
if (!bufferMod.SlowBuffer) {
  bufferMod.SlowBuffer = bufferMod.Buffer;
}

const { checkToken } = require("./utils/middleware");
const { client, whatsappEnabled } = require("./utils/whatsapp");
const conectarDB = require("./config/db");
const cors = require("cors");
const express = require("express");
const http = require("http");
const mongoose = require("mongoose");
const qrcode2 = require("qrcode");
const socketIo = require("socket.io");
const whatsappRoutes = require("./routes/whatsapp.route");

// Evitar crasheos fatales
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

//Creamos servidor
const app = express();

const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});
app.set("io", io);

conectarDB();

app.use(cors());
app.use(express.json({ limit: '25mb' }));

let isClientReady = false; // Variable para almacenar el estado del cliente

// Función para manejar la generación del QR
const handleQRCodeGeneration = (qr) => {
  qrcode2.toDataURL(qr, (err, url) => {
    if (err) {
      console.error("Error generating QR code", err);
      return; // Salir si hay un error
    }
    io.emit("qr", url);
  });
};

// Eventos de cliente
client.on("qr", handleQRCodeGeneration);

client.on("ready", () => {
  console.log("Client is ready!");
  isClientReady = true; // Actualizar el estado cuando el cliente esté listo
  io.emit("qr-read", true); // Emitir evento para el frontend
  io.emit("ready"); // Emitir evento 'ready' para los clientes conectados
});

// Emitir el estado actual al conectar un nuevo cliente al socket
io.on("connection", (socket) => {
  console.log("New client connected");

  // Enviar el estado actual del cliente de WhatsApp al frontend
  if (isClientReady) {
    socket.emit("ready"); // Emitir solo al cliente recién conectado
  }

  socket.on("disconnect", () => {
    console.log("Client disconnected");
  });
});

client.on("disconnected", (reason) => {
  console.log("WhatsApp client disconnected", reason);
});
client.on("auth_failure", (msg) => {
  console.error("WhatsApp auth failure", msg);
});

if (whatsappEnabled) {
  client.initialize().catch(err => {
    console.error("Error crítico al inicializar WhatsApp:", err);
  });
} else {
  console.log("WhatsApp/Puppeteer desactivado (define ENABLE_WHATSAPP=true para activarlo)");
}

if (process.env.ENABLE_CRON === 'true') {
  require("./cron");
}

app.get("/", (_req, res) => {
  res.json({
    ok: true,
    service: "sistema-pedidos-emp-back",
    dbReady: mongoose.connection.readyState === 1,
    dbError: conectarDB.getLastDbError ? conectarDB.getLastDbError() : null,
  });
});

app.get("/api/health", (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({
    ok: ready,
    dbReady: ready,
    dbState: mongoose.connection.readyState,
    dbError: conectarDB.getLastDbError ? conectarDB.getLastDbError() : null,
  });
});

app.use("/api/login", require("./routes/login"));
app.use("/api/medico", checkToken, require("./routes/medico"));
app.use("/api/especialidad", checkToken, require("./routes/especialidad"));
app.use("/api/paciente", require("./routes/paciente"));
app.use("/api/turno", checkToken, require("./routes/turno"));
app.use("/api/obra", checkToken, require("./routes/obrasocial"));
app.use("/api/whatsapp", whatsappRoutes);
app.use("/api/recetario", require("./routes/recetario"));
app.use("/api/arancelamiento", require("./routes/arancelamiento"));
app.use("/api/pedidos", require("./routes/pedidos"));
//Inicio
// Iniciar servidor
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`El servidor está corriendo en el puerto ${PORT}`);
});
