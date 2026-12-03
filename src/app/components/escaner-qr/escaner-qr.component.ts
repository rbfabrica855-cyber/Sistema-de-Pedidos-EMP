import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import jsQR from 'jsqr';
import { ToastrService } from 'ngx-toastr';
import {
  EstadoCantos,
  EstadoCortes,
  EstadoEntrega,
  PedidoCorte,
  PiezaCorte,
} from '../../models/pedido-corte';
import { LoginService } from '../../services/login.service';
import { PedidoCorteService } from '../../services/pedido-corte.service';
import { NavComponent } from '../main-page/nav/nav.component';

interface HistorialScan {
  pedidoId: string;
  numeroPedido: string;
  cliente: string;
  piezaIndice: number;
  medida: string;
}

@Component({
  selector: 'app-escaner-qr',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavComponent],
  templateUrl: './escaner-qr.component.html',
  styleUrl: './escaner-qr.component.css',
})
export class EscanerQrComponent implements OnInit, OnDestroy {
  @ViewChild('videoEl') videoRef?: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasEl') canvasRef?: ElementRef<HTMLCanvasElement>;

  camaraActiva = false;
  escaneando = false;
  camaraError = '';
  cargandoPedido = false;
  guardando = false;

  pedido: PedidoCorte | null = null;
  piezaActual: PiezaCorte | null = null;
  piezaIndiceActual = 1;
  svgRectW = 240;
  svgRectH = 120;
  svgX = 60;
  svgY = 40;

  busquedaManual = '';
  piezaManualNum: number | null = null;
  historial: HistorialScan[] = [];

  // Login rápido en escáner si aún no inició sesión
  usuarioLogin = '';
  passwLogin = '';
  recordarMovil = true;
  autenticando = false;
  errorLogin = '';

  private stream: MediaStream | null = null;
  private rafId: number | null = null;
  private barcodeDetector: any = null;
  private ultimoRaw = '';
  private ultimoTs = 0;

  constructor(
    private pedidoService: PedidoCorteService,
    public loginService: LoginService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    const win = window as any;
    if ('BarcodeDetector' in win) {
      try {
        this.barcodeDetector = new win.BarcodeDetector({ formats: ['qr_code'] });
      } catch {
        this.barcodeDetector = null;
      }
    }
    this.iniciarCamara();
  }

  ngOnDestroy(): void {
    this.detenerCamara();
  }

  get autenticado(): boolean {
    return Boolean(this.loginService.getToken());
  }

  get cantosListosCount(): number {
    return (this.pedido?.piezas || []).filter((p) => Boolean(p.cantoListo)).length;
  }

  get cortesListosCount(): number {
    return (this.pedido?.piezas || []).filter((p) => Boolean(p.corteListo)).length;
  }

  async iniciarCamara(): Promise<void> {
    this.camaraError = '';
    if (!navigator?.mediaDevices?.getUserMedia) {
      this.camaraError =
        'Este navegador no permite cámara en vivo (usá HTTPS o el botón "Sacar foto al QR").';
      return;
    }

    try {
      this.detenerCamara();
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      this.camaraActiva = true;
      this.escaneando = true;

      setTimeout(async () => {
        const video = this.videoRef?.nativeElement;
        if (!video || !this.stream) return;
        video.srcObject = this.stream;
        try {
          await video.play();
        } catch {
          // autoplay bloqueado hasta interacción
        }
        this.loopEscaneo();
      }, 60);
    } catch (err: any) {
      this.camaraActiva = false;
      this.escaneando = false;
      this.camaraError =
        'No se pudo abrir la cámara (verificá el permiso o usá "Sacar foto al QR" / código manual).';
    }
  }

  detenerCamara(): void {
    this.escaneando = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      for (const t of this.stream.getTracks()) {
        t.stop();
      }
      this.stream = null;
    }
    this.camaraActiva = false;
  }

  leerSiguientePieza(): void {
    this.ultimoRaw = '';
    if (this.camaraActiva && this.stream) {
      this.escaneando = true;
      this.loopEscaneo();
    } else {
      this.iniciarCamara();
    }
  }

  private async loopEscaneo(): Promise<void> {
    if (!this.escaneando) return;
    const video = this.videoRef?.nativeElement;
    const canvas = this.canvasRef?.nativeElement;

    if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (canvas.width !== vw || canvas.height !== vh) {
        canvas.width = vw;
        canvas.height = vh;
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, vw, vh);
        let decoded = '';

        if (this.barcodeDetector) {
          try {
            const codes = await this.barcodeDetector.detect(canvas);
            if (codes?.length > 0 && codes[0].rawValue) {
              decoded = String(codes[0].rawValue);
            }
          } catch {
            // fallback a jsQR abajo
          }
        }

        if (!decoded) {
          const imgData = ctx.getImageData(0, 0, vw, vh);
          const qr = jsQR(imgData.data, vw, vh, { inversionAttempts: 'dontInvert' });
          if (qr?.data) decoded = qr.data;
        }

        if (decoded) {
          const ahora = Date.now();
          if (decoded !== this.ultimoRaw || ahora - this.ultimoTs > 2000) {
            this.ultimoRaw = decoded;
            this.ultimoTs = ahora;
            this.onQrDetectado(decoded);
            return;
          }
        }
      }
    }

    if (this.escaneando) {
      this.rafId = requestAnimationFrame(() => this.loopEscaneo());
    }
  }

  async onFotoSeleccionada(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(imgData.data, canvas.width, canvas.height);
        if (qr?.data) {
          this.onQrDetectado(qr.data);
        } else {
          this.toastr.warning('No se detectó ningún código QR en la imagen.');
        }
      } finally {
        URL.revokeObjectURL(url);
        input.value = '';
      }
    };
    img.src = url;
  }

  buscarManual(): void {
    const val = this.busquedaManual.trim();
    if (!val) return;
    const parsed = this.parsearTextoQr(val);
    this.cargarPedido(parsed.idOrNumero, parsed.pieza || this.piezaManualNum || 1);
  }

  private parsearTextoQr(raw: string): { idOrNumero: string; pieza: number | null } {
    const txt = String(raw || '').trim();
    try {
      const u = new URL(txt);
      const piezaQ = Number(u.searchParams.get('pieza'));
      const parts = u.pathname.split('/').filter(Boolean);
      const id = parts[parts.length - 1] || txt;
      return {
        idOrNumero: id,
        pieza: Number.isFinite(piezaQ) && piezaQ > 0 ? piezaQ : null,
      };
    } catch {
      const m = txt.match(/(?:etiquetas|pedido-estado)\/([a-zA-Z0-9_-]+)(?:.*pieza=(\d+))?/i);
      if (m) {
        return { idOrNumero: m[1], pieza: m[2] ? Number(m[2]) : null };
      }
      return { idOrNumero: txt, pieza: null };
    }
  }

  private onQrDetectado(raw: string): void {
    this.escaneando = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(80);
    }

    const { idOrNumero, pieza } = this.parsearTextoQr(raw);
    this.cargarPedido(idOrNumero, pieza || 1);
  }

  cargarPedido(idOrNumero: string, piezaObjetivo = 1): void {
    this.cargandoPedido = true;
    this.pedidoService.getEtiquetaPublica(idOrNumero).subscribe({
      next: (data) => {
        this.cargandoPedido = false;
        this.pedido = data;
        this.seleccionarPieza(piezaObjetivo);
        this.registrarHistorial();
        this.toastr.success(`Leído: ${data.numeroPedido} · Pieza #${this.piezaIndiceActual}`);
      },
      error: () => {
        this.cargandoPedido = false;
        this.toastr.error('No se encontró el pedido del QR escaneado.');
      },
    });
  }

  seleccionarPieza(numOrIndex: number): void {
    if (!this.pedido?.piezas?.length) {
      this.piezaActual = null;
      this.piezaIndiceActual = 1;
      return;
    }
    const lista = this.pedido.piezas;
    const idxMatch = lista.findIndex((p) => Number(p.numero) === Number(numOrIndex));
    const idx =
      idxMatch >= 0
        ? idxMatch
        : numOrIndex >= 1 && numOrIndex <= lista.length
          ? numOrIndex - 1
          : 0;
    this.piezaActual = lista[idx];
    this.piezaIndiceActual = this.piezaActual.numero || idx + 1;
    this.calcularCajaSvg(this.piezaActual.largoMm, this.piezaActual.anchoMm);
  }

  private registrarHistorial(): void {
    if (!this.pedido?._id || !this.piezaActual) return;
    const item: HistorialScan = {
      pedidoId: this.pedido._id,
      numeroPedido: this.pedido.numeroPedido,
      cliente: this.pedido.cliente,
      piezaIndice: this.piezaIndiceActual,
      medida: `${this.piezaActual.largoMm}×${this.piezaActual.anchoMm}`,
    };
    this.historial = [
      item,
      ...this.historial.filter(
        (h) => !(h.pedidoId === item.pedidoId && h.piezaIndice === item.piezaIndice)
      ),
    ].slice(0, 8);
  }

  private calcularCajaSvg(largo: number, ancho: number): void {
    const maxW = 280;
    const maxH = 140;
    const l = Math.max(1, largo || 100);
    const a = Math.max(1, ancho || 100);
    const ratio = Math.min(maxW / l, maxH / a);
    this.svgRectW = Math.max(70, Math.round(l * ratio));
    this.svgRectH = Math.max(45, Math.round(a * ratio));
    this.svgX = Math.round((360 - this.svgRectW) / 2);
    this.svgY = Math.round((190 - this.svgRectH) / 2);
  }

  iniciarSesionRapida(): void {
    if (!this.usuarioLogin.trim() || !this.passwLogin.trim()) {
      this.errorLogin = 'Ingresá usuario y contraseña.';
      return;
    }
    this.autenticando = true;
    this.errorLogin = '';
    this.loginService
      .loginUsuario({ usuario: this.usuarioLogin.trim(), passw: this.passwLogin })
      .subscribe({
        next: (res) => {
          this.autenticando = false;
          if (res?.status === '1' && res?.token) {
            this.loginService.guardarSesionMovil(res, this.recordarMovil);
            this.toastr.success(`Sesión iniciada (${res.sucursal || res.nombre})`);
          } else {
            this.errorLogin = res?.msg || 'Credenciales incorrectas.';
          }
        },
        error: () => {
          this.autenticando = false;
          this.errorLogin = 'Error al conectar con el servidor.';
        },
      });
  }

  marcarPiezaCanto(listo: boolean, leerSiguiente = false): void {
    if (!this.pedido?._id || !this.autenticado) return;
    this.guardando = true;
    this.pedidoService
      .actualizarEstado(this.pedido._id, {
        piezaNumero: this.piezaIndiceActual,
        cantoListo: listo,
      })
      .subscribe({
        next: (res) => {
          this.guardando = false;
          if (res?.pedido) {
            this.pedido = res.pedido;
            this.seleccionarPieza(this.piezaIndiceActual);
          }
          this.toastr.success(
            `Pieza #${this.piezaIndiceActual}: Canto ${listo ? 'LISTO' : 'pendiente'}`
          );
          if (leerSiguiente) {
            this.leerSiguientePieza();
          }
        },
        error: () => {
          this.guardando = false;
          this.toastr.error('No se pudo actualizar la pieza.');
        },
      });
  }

  marcarPiezaCorte(listo: boolean): void {
    if (!this.pedido?._id || !this.autenticado) return;
    this.guardando = true;
    this.pedidoService
      .actualizarEstado(this.pedido._id, {
        piezaNumero: this.piezaIndiceActual,
        corteListo: listo,
      })
      .subscribe({
        next: (res) => {
          this.guardando = false;
          if (res?.pedido) {
            this.pedido = res.pedido;
            this.seleccionarPieza(this.piezaIndiceActual);
          }
          this.toastr.success(
            `Pieza #${this.piezaIndiceActual}: Corte ${listo ? 'LISTO' : 'pendiente'}`
          );
        },
        error: () => {
          this.guardando = false;
          this.toastr.error('No se pudo actualizar la pieza.');
        },
      });
  }

  cambiarEstadoPedido(cambios: {
    estadoCortes?: EstadoCortes;
    estadoCantos?: EstadoCantos;
    estadoEntrega?: EstadoEntrega;
  }): void {
    if (!this.pedido?._id || !this.autenticado) return;
    this.guardando = true;
    this.pedidoService.actualizarEstado(this.pedido._id, cambios).subscribe({
      next: (res) => {
        this.guardando = false;
        if (res?.pedido) {
          this.pedido = res.pedido;
          this.seleccionarPieza(this.piezaIndiceActual);
        }
        this.toastr.success('Estado del pedido actualizado');
      },
      error: () => {
        this.guardando = false;
        this.toastr.error('No se pudo actualizar el estado.');
      },
    });
  }
}
