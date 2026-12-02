# Sistema de Pedidos - El Mundo de las Placas (EMP)

Sistema web de pasaje de pedidos de corte y cantos (Lepton `.xml`/`.emf`), gestión de taller entre sucursales (**Iriarte** y **Rio Blanco**), generación de etiquetas grandes y tablero público de seguimiento para clientes (`/seguimiento`).

## Despliegue en Render (2 servicios)

1. **Backend (`sistema-back`)**:
   - **Root Directory**: `sistema-back`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start` (`node index.js`)
   - **Environment Variables**: `DB_MONGO` (URI de MongoDB Atlas `EMP_PEDIDOS`)
2. **Frontend (raíz del repositorio)**:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start` (`node server.js`) o publicar `dist/sistema-de-pedidos-emp/browser`
   - La URL del backend de producción se configura en `src/environments/environment.ts`.
