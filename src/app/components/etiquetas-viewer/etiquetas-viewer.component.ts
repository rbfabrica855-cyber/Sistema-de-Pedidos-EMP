import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { PedidoCorte, PiezaCorte } from '../../models/pedido-corte';
import { PedidoCorteService } from '../../services/pedido-corte.service';
import { NavComponent } from '../main-page/nav/nav.component';

interface EtiquetaRender {
  pieza: PiezaCorte;
  copiaIndice?: number;
  copiaTotal?: number;
  svgRectW: number;
  svgRectH: number;
  svgX: number;
  svgY: number;
}

@Component({
  selector: 'app-etiquetas-viewer',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavComponent],
  templateUrl: './etiquetas-viewer.component.html',
  styleUrl: './etiquetas-viewer.component.css',
})
export class EtiquetasViewerComponent implements OnInit {
  pedido: PedidoCorte | null = null;
  cargando = true;
  formato: 'grande' | 'doble' | 'termica' = 'grande';
  expandirUnidades = false;
  etiquetas: EtiquetaRender[] = [];

  constructor(
    private route: ActivatedRoute,
    private pedidoService: PedidoCorteService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.pedidoService.getPedidoById(id).subscribe({
      next: (data) => {
        this.pedido = data;
        this.cargando = false;
        this.regenerarEtiquetas();
      },
      error: () => {
        this.cargando = false;
        this.toastr.error('No se pudo cargar el pedido.');
      },
    });
  }

  regenerarEtiquetas(): void {
    if (!this.pedido) return;
    const salida: EtiquetaRender[] = [];

    for (const pz of this.pedido.piezas || []) {
      const box = this.calcularCajaSvg(pz.largoMm, pz.anchoMm);
      if (this.expandirUnidades && pz.cantidad > 1) {
        for (let i = 1; i <= pz.cantidad; i++) {
          salida.push({
            pieza: pz,
            copiaIndice: i,
            copiaTotal: pz.cantidad,
            ...box,
          });
        }
      } else {
        salida.push({
          pieza: pz,
          ...box,
        });
      }
    }
    this.etiquetas = salida;
  }

  private calcularCajaSvg(largo: number, ancho: number): {
    svgRectW: number;
    svgRectH: number;
    svgX: number;
    svgY: number;
  } {
    const maxW = 280;
    const maxH = 150;
    const l = Math.max(1, largo || 100);
    const a = Math.max(1, ancho || 100);
    const ratio = Math.min(maxW / l, maxH / a);
    const w = Math.max(70, Math.round(l * ratio));
    const h = Math.max(45, Math.round(a * ratio));
    const x = Math.round((360 - w) / 2);
    const y = Math.round((200 - h) / 2);
    return { svgRectW: w, svgRectH: h, svgX: x, svgY: y };
  }

  imprimir(): void {
    window.print();
  }
}
