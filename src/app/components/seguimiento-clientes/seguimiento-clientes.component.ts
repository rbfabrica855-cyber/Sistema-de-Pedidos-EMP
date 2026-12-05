import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { PedidoCorte } from '../../models/pedido-corte';
import { PedidoCorteService } from '../../services/pedido-corte.service';
import { NavComponent } from '../main-page/nav/nav.component';

export interface GrupoDiaSeguimiento {
  fecha: string;
  pedidos: PedidoCorte[];
}

@Component({
  selector: 'app-seguimiento-clientes',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavComponent],
  templateUrl: './seguimiento-clientes.component.html',
  styleUrl: './seguimiento-clientes.component.css',
})
export class SeguimientoClientesComponent implements OnInit {
  pedidos: PedidoCorte[] = [];
  gruposPorDia: GrupoDiaSeguimiento[] = [];
  cargando = false;
  busqueda = '';
  filtroEntrega = 'Activos';

  constructor(
    private pedidoService: PedidoCorteService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    this.consultar();
  }

  consultar(): void {
    this.cargando = true;
    this.pedidoService.getSeguimientoClientes(this.busqueda, this.filtroEntrega).subscribe({
      next: (data) => {
        this.pedidos = data;
        this.reconstruirGrupos();
        this.cargando = false;
      },
      error: () => {
        this.cargando = false;
        this.toastr.error('No se pudo consultar el tablero de pedidos.');
      },
    });
  }

  private parseFechaOrden(f: string): number {
    const m = String(f || '').match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
    if (!m) return 0;
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime();
  }

  private reconstruirGrupos(): void {
    const mapa = new Map<string, PedidoCorte[]>();
    for (const p of this.pedidos) {
      const f = (p.fechaPedido || 'Sin fecha').trim();
      if (!mapa.has(f)) mapa.set(f, []);
      mapa.get(f)!.push(p);
    }
    this.gruposPorDia = Array.from(mapa.entries())
      .sort((a, b) => this.parseFechaOrden(b[0]) - this.parseFechaOrden(a[0]))
      .map(([fecha, lista]) => ({ fecha, pedidos: lista }));
  }

  setFiltroEntrega(estado: string): void {
    this.filtroEntrega = estado;
    this.consultar();
  }
}
