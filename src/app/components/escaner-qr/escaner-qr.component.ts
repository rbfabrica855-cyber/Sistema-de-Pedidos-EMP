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
  modo: 'etiqueta' | 'estado';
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

  modoResultado: 'etiqueta' | 'estado' = 'etiqueta';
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

  usuarioLogin = '';
  passwLogin = '';
  recordarMovil = true;
  autenticando = false;
  errorLogin = '';

  private stream: MediaStream | null = null;
  private scanTimer: any = null;
  private detectando = false;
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
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 960 },
          height: { ideal: 540 },
        },
        audio: false,
      });

      // Intentar foco continuo si la cámara del teléfono lo soporta
      const track = this.stream.getVideoTracks()[0];
      if (track?.applyConstraints) {
        track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] }).catch(() => {});
      }

      this.camaraActiva = true;
      this.escaneando = true;

      setTimeout(async () => {
        const video = this.videoRef?.nativeElement;
        if (!video || !this.stream) return;
        video.srcObject = this.stream;
        try {
          await video.play();
        } catch {
          // autoplay pendiente
        }
        this.programarEscaneo();
      }, 40);
    } catch {
      this.camaraActiva = false;
      this.escaneando = false;
      this.camaraError =
        'No se pudo abrir la cámara (verificá el permiso o usá "Sacar foto al QR" / código manual).';
    }
  }

  detenerCamara(): void {
    this.pausarLoop();
    if (this.stream) {
      for (const t of this.stream.getTracks()) {
        t.stop();
      }
      this.stream = null;
    }
    this.camaraActiva = false;
  }

  private pausarLoop(): void {
    this.escaneando = false;
    if (this.scanTimer !== null) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
  }

  leerSiguiente(): void {
    this.ultimoRaw = '';
    if (this.camaraActiva && this.stream) {
      // Cámara ya está encendida en memoria: reanuda en 0ms
      const video = this.videoRef?.nativeElement;
      if (video && video.paused) {
        video.play().catch(() => {});
      }
      this.escaneando = true;
      this.programarEscaneo();
    } else {
      this.iniciarCamara();
    }
  }

  private programarEscaneo(): void {
    if (!this.escaneando) return;
    this.scanTimer = setTimeout(() => this.tickEscaneo(), 75);
  }

  private async tickEscaneo(): Promise<void> {
    if (!this.escaneando) return;
    if (this.detectando) {
      this.programarEscaneo();
      return;
    }

    const video = this.videoRef?.nativeElement;
    if (video && video.readyState >= 2 && video.videoWidth > 0) {
      this.detectando = true;
      try {
        let decoded = '';

        // Vía rápida nativa en Android/Chrome directo sobre <video>
        if (this.barcodeDetector) {
          try {
            const codes = await this.barcodeDetector.detect(video);
            if (codes?.length > 0 && codes[0].rawValue) {
              decoded = String(codes[0].rawValue);
            }
          } catch {
            // fallback a jsQR
          }
        }

        // Fallback jsQR escalado a 520px ancho (ultra rápido en celular)
        if (!decoded) {
          const canvas = this.canvasRef?.nativeElement;
          if (canvas) {
            const targetW = Math.min(520, video.videoWidth);
            const targetH = Math.round((video.videoHeight / video.videoWidth) * targetW);
            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, targetW, targetH);
              const imgData = ctx.getImageData(0, 0, targetW, targetH);
              const qr = jsQR(imgData.data, targetW, targetH, { inversionAttempts: 'dontInvert' });
              if (qr?.data) decoded = qr.data;
            }
          }
        }

        if (decoded) {
          const ahora = Date.now();
          if (decoded !== this.ultimoRaw || ahora - this.ultimoTs > 1500) {
            this.ultimoRaw = decoded;
            this.ultimoTs = ahora;
            this.onQrDetectado(decoded);
            return;
          }
        }
      } finally {
        this.detectando = false;
      }
    }

    if (this.escaneando) {
      this.programarEscaneo();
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
        const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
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
    this.cargarPedido(parsed.idOrNumero, parsed.pieza || this.piezaManualNum || 1, parsed.modo);
  }

  private parsearTextoQr(raw: string): {
    idOrNumero: string;
    pieza: number | null;
    modo: 'etiqueta' | 'estado';
  } {
    const txt = String(raw || '').trim();
    const esEstado = /\/pedido-estado\//i.test(txt);
    const modo: 'etiqueta' | 'estado' = esEstado ? 'estado' : 'etiqueta';

    try {
      const u = new URL(txt);
      const piezaQ = Number(u.searchParams.get('pieza'));
      const parts = u.pathname.split('/').filter(Boolean);
      const id = parts[parts.length - 1] || txt;
      return {
        idOrNumero: id,
        pieza: Number.isFinite(piezaQ) && piezaQ > 0 ? piezaQ : null,
        modo,
      };
    } catch {
      const m = txt.match(/(?:etiquetas|pedido-estado)\/([a-zA-Z0-9_-]+)(?:.*pieza=(\d+))?/i);
      if (m) {
        return { idOrNumero: m[1], pieza: m[2] ? Number(m[2]) : null, modo };
      }
      return { idOrNumero: txt, pieza: null, modo };
    }
  }

  private onQrDetectado(raw: string): void {
    // Pausamos solo la detección manteniendo el stream vivo para volver al instante
    this.pausarLoop();
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(60);
    }

    const { idOrNumero, pieza, modo } = this.parsearTextoQr(raw);
    this.cargarPedido(idOrNumero, pieza || 1, modo);
  }

  cargarPedido(idOrNumero: string, piezaObjetivo = 1, modo: 'etiqueta' | 'estado' = 'etiqueta'): void {
    this.cargandoPedido = true;
    this.modoResultado = modo;
    this.pedidoService.getEtiquetaPublica(idOrNumero).subscribe({
      next: (data) => {
        this.cargandoPedido = false;
        this.pedido = data;
        this.seleccionarPieza(piezaObjetivo);
        this.registrarHistorial(modo);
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

  private registrarHistorial(modo: 'etiqueta' | 'estado'): void {
    if (!this.pedido?._id) return;
    const item: HistorialScan = {
      pedidoId: this.pedido._id,
      numeroPedido: this.pedido.numeroPedido,
      cliente: this.pedido.cliente,
      piezaIndice: this.piezaIndiceActual,
      medida: this.piezaActual ? `${this.piezaActual.largoMm}×${this.piezaActual.anchoMm}` : '',
      modo,
    };
    this.historial = [
      item,
      ...this.historial.filter(
        (h) => !(h.pedidoId === item.pedidoId && h.piezaIndice === item.piezaIndice && h.modo === item.modo)
      ),
    ].slice(0, 8);
  }

  private calcularCajaSvg(largo: number, ancho: number): void {
    const maxW = 280;
    const maxH = 145;
    const l = Math.max(1, largo || 100);
    const a = Math.max(1, ancho || 100);
    const ratio = Math.min(maxW / l, maxH / a);
    this.svgRectW = Math.max(70, Math.round(l * ratio));
    this.svgRectH = Math.max(45, Math.round(a * ratio));
    this.svgX = Math.round((360 - this.svgRectW) / 2);
    this.svgY = Math.round((195 - this.svgRectH) / 2);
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
        }
        this.toastr.success('Estado actualizado');
      },
      error: () => {
        this.guardando = false;
        this.toastr.error('No se pudo actualizar el estado.');
      },
    });
  }
}
