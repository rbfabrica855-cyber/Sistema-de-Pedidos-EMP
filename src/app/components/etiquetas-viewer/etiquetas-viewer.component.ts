import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import QRCode from 'qrcode';
import { PedidoCorte, PiezaCorte } from '../../models/pedido-corte';
import { LoginService } from '../../services/login.service';
import { PedidoCorteService } from '../../services/pedido-corte.service';
import { NavComponent } from '../main-page/nav/nav.component';

interface EtiquetaRender {
  pieza: PiezaCorte;
  piezaIndice: number;
  copiaIndice?: number;
  copiaTotal?: number;
  svgRectW: number;
  svgRectH: number;
  svgX: number;
  svgY: number;
  qrEtiquetaDataUrl?: string;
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
  piezaFiltro: number | null = null;
  etiquetas: EtiquetaRender[] = [];
  qrEstadoDataUrl = '';

  constructor(
    private route: ActivatedRoute,
    private pedidoService: PedidoCorteService,
    public loginService: LoginService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    const piezaPath = Number(this.route.snapshot.paramMap.get('pieza'));
    const piezaQuery = Number(this.route.snapshot.queryParamMap.get('pieza'));
    const piezaParam = Number.isFinite(piezaPath) && piezaPath > 0 ? piezaPath : piezaQuery;
    this.piezaFiltro = Number.isFinite(piezaParam) && piezaParam > 0 ? piezaParam : null;
    if (!id) return;

    this.pedidoService.getEtiquetaPublica(id).subscribe({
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

  mostrarTodas(): void {
    this.piezaFiltro = null;
    this.regenerarEtiquetas();
  }

  async regenerarEtiquetas(): Promise<void> {
    if (!this.pedido) return;
    const salida: EtiquetaRender[] = [];
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const codigo = this.pedido.numeroPedido || this.pedido._id || '';

    if (codigo) {
      this.qrEstadoDataUrl = await QRCode.toDataURL(`${origin}/s/${codigo}`, {
        margin: 2,
        width: 150,
      });
    }

    const todas = this.pedido.piezas || [];
    let piezasVisibles = todas;
    if (this.piezaFiltro !== null) {
      const targetNum = this.piezaFiltro;
      const emfName = `${targetNum}.emf`.toLowerCase();
      const porArchivo = todas.filter((pz) => (pz.origenArchivo || '').toLowerCase() === emfName);
      const porNumero = todas.filter((pz, idx) => (pz.numero || idx + 1) === targetNum);
      if (porArchivo.length > 0) piezasVisibles = porArchivo;
      else if (porNumero.length > 0) piezasVisibles = porNumero;
      else if (targetNum >= 1 && targetNum <= todas.length) piezasVisibles = [todas[targetNum - 1]];
    }

    for (let idx = 0; idx < piezasVisibles.length; idx++) {
      const pz = piezasVisibles[idx];
      const piezaIndice = pz.numero || idx + 1;
      const box = this.calcularCajaSvg(pz.largoMm, pz.anchoMm);
      const qrEtiquetaDataUrl = codigo
        ? await QRCode.toDataURL(`${origin}/e/${codigo}/${piezaIndice}`, {
            margin: 2,
            width: 150,
          })
        : '';

      if (this.expandirUnidades && pz.cantidad > 1) {
        for (let i = 1; i <= pz.cantidad; i++) {
          salida.push({
            pieza: pz,
            piezaIndice,
            copiaIndice: i,
            copiaTotal: pz.cantidad,
            qrEtiquetaDataUrl,
            ...box,
          });
        }
      } else {
        salida.push({
          pieza: pz,
          piezaIndice,
          qrEtiquetaDataUrl,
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
