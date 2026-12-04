import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { EstadisticasPedidosResponse } from '../../models/pedido-corte';
import { PedidoCorteService } from '../../services/pedido-corte.service';
import { NavComponent } from '../main-page/nav/nav.component';

@Component({
  selector: 'app-estadisticas-pedidos',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavComponent],
  templateUrl: './estadisticas-pedidos.component.html',
  styleUrl: './estadisticas-pedidos.component.css',
})
export class EstadisticasPedidosComponent implements OnInit {
  datos: EstadisticasPedidosResponse | null = null;
  cargando = false;

  filtroSucursal = 'Todas';
  fechaDesde = '';
  fechaHasta = '';
  rangoActivo: 'todo' | 'hoy' | '7d' | '30d' | 'custom' = 'todo';
  vistaRanking: 'colores' | 'materiales' = 'colores';

  constructor(
    private pedidoService: PedidoCorteService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    this.cargarEstadisticas();
  }

  aplicarRango(rango: 'todo' | 'hoy' | '7d' | '30d'): void {
    this.rangoActivo = rango;
    if (rango === 'todo') {
      this.fechaDesde = '';
      this.fechaHasta = '';
    } else {
      const hoy = new Date();
      const isoHoy = hoy.toISOString().slice(0, 10);
      this.fechaHasta = isoHoy;
      if (rango === 'hoy') {
        this.fechaDesde = isoHoy;
      } else {
        const dias = rango === '7d' ? 6 : 29;
        const inicio = new Date(hoy.getTime() - dias * 86400000);
        this.fechaDesde = inicio.toISOString().slice(0, 10);
      }
    }
    this.cargarEstadisticas();
  }

  cargarEstadisticas(): void {
    this.cargando = true;
    this.pedidoService
      .getEstadisticas({
        sucursal: this.filtroSucursal,
        desde: this.fechaDesde,
        hasta: this.fechaHasta,
      })
      .subscribe({
        next: (res) => {
          this.datos = res;
          this.cargando = false;
        },
        error: () => {
          this.cargando = false;
          this.toastr.error('No se pudieron cargar las estadísticas.');
        },
      });
  }

  get porcentajePlacasCortadas(): number {
    if (!this.datos?.resumen.totalPlacas) return 0;
    return Math.round((this.datos.resumen.placasCortadas / this.datos.resumen.totalPlacas) * 100);
  }

  get topColor() {
    return this.datos?.coloresMasUsados?.length ? this.datos.coloresMasUsados[0] : null;
  }

  get maxPlacasDia(): number {
    if (!this.datos?.porDia?.length) return 1;
    return Math.max(1, ...this.datos.porDia.map((d) => d.placas || 0));
  }

  get maxMetrosCanto(): number {
    if (!this.datos?.cantosMasUsados?.length) return 1;
    return Math.max(1, ...this.datos.cantosMasUsados.map((c) => c.metros || 0));
  }

  barraPct(valor: number, maximo: number): number {
    if (!maximo) return 0;
    return Math.min(100, Math.round((valor / maximo) * 100));
  }

  exportarCsv(): void {
    if (!this.datos) return;
    const d = this.datos;
    const lineas: string[] = [
      'RESUMEN EMP',
      `Total Pedidos;${d.resumen.totalPedidos}`,
      `Total Placas;${d.resumen.totalPlacas}`,
      `Placas Cortadas;${d.resumen.placasCortadas}`,
      `Placas En Corte;${d.resumen.placasEnCorte}`,
      `Placas Pendientes;${d.resumen.placasPendientes}`,
      `Piezas Totales;${d.resumen.totalPiezas}`,
      `m2 Piezas;${d.resumen.m2PiezasTotal}`,
      `m2 Placas;${d.resumen.m2PlacasTotal}`,
      `Metros Canto Total;${d.resumen.metrosCantoTotal}`,
      `Metros Canto Pegados;${d.resumen.metrosCantoPegados}`,
      '',
      'COLORES MAS USADOS',
      'Color;Placas;Placas Cortadas;Pedidos;Piezas;m2;% Placas',
      ...d.coloresMasUsados.map(
        (c) => `${c.color};${c.placas};${c.placasCortadas};${c.pedidos};${c.piezas};${c.m2};${c.porcentajePlacas}%`
      ),
      '',
      'CANTOS MAS USADOS',
      'Canto;Metros;Piezas;Pedidos',
      ...d.cantosMasUsados.map((c) => `${c.canto};${c.metros};${c.piezas};${c.pedidos}`),
      '',
      'PRODUCCION POR DIA',
      'Fecha;Pedidos;Placas Totales;Placas Cortadas;Piezas',
      ...d.porDia.map((dia) => `${dia.fecha};${dia.pedidos};${dia.placas};${dia.placasCortadas};${dia.piezas}`),
    ];

    const blob = new Blob(['\uFEFF' + lineas.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Estadisticas_EMP_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
