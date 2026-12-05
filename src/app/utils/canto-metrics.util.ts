import { PiezaCorte } from '../models/pedido-corte';

export function calcularMetrosCantoPieza(pz?: Partial<PiezaCorte> | null): number {
  if (!pz) return 0;
  const b = pz.bordes || { top: false, bottom: false, left: false, right: false };
  const largo = Number(pz.largoMm) || 0;
  const ancho = Number(pz.anchoMm) || 0;
  const cant = Number(pz.cantidad) || 0;
  const mmUnit =
    (b.top ? largo : 0) +
    (b.bottom ? largo : 0) +
    (b.left ? ancho : 0) +
    (b.right ? ancho : 0);
  return Math.round(((mmUnit * cant) / 1000) * 10) / 10;
}

export function calcularMetrosCantoPiezas(piezas: Partial<PiezaCorte>[] = []): number {
  const sum = (piezas || []).reduce((acc, pz) => acc + calcularMetrosCantoPiezaRaw(pz), 0);
  return Math.round(sum * 10) / 10;
}

function calcularMetrosCantoPiezaRaw(pz?: Partial<PiezaCorte> | null): number {
  if (!pz) return 0;
  const b = pz.bordes || { top: false, bottom: false, left: false, right: false };
  const largo = Number(pz.largoMm) || 0;
  const ancho = Number(pz.anchoMm) || 0;
  const cant = Number(pz.cantidad) || 0;
  const mmUnit =
    (b.top ? largo : 0) +
    (b.bottom ? largo : 0) +
    (b.left ? ancho : 0) +
    (b.right ? ancho : 0);
  return (mmUnit * cant) / 1000;
}
