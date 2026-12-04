ORGANIZADOR AUTOMATICO DE PEDIDOS EMP -> CARPETA "optimizaciones"
==================================================================

1. Hace doble clic en "Iniciar_Organizador_EMP.bat".
2. La primera vez te pide elegir tu carpeta "optimizaciones" (ej. Escritorio\optimizaciones)
   y la guarda en "config_emp.json".
3. Deja la ventana abierta mientras trabajas: cada vez que descargues desde /taller un
   ZIP (lote del dia, pendientes o un pedido suelto):
   - Descomprime el ZIP automaticamente.
   - Crea o reutiliza la carpeta del dia (ej. optimizaciones\04-12-2026\).
   - Suma cada pedido (PED-XXXX_CLIENTE) sin borrar los anteriores del mismo dia.
   - Si modificaste/re-importaste un pedido y lo volves a descargar, actualiza solo ese pedido.
   - Mueve el ZIP ya procesado a Descargas\_EMP_Procesados para mantener todo limpio.

Si queres cambiar la carpeta destino en el futuro, borra "config_emp.json" y volve a abrir el .bat.
