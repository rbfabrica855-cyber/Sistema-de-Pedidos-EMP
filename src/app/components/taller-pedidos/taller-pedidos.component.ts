import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { firstValueFrom, Subscription } from 'rxjs';
import {
  EstadoCantos,
  EstadoCortes,
  EstadoEntrega,
  PedidoCorte,
} from '../../models/pedido-corte';
import { LoginService } from '../../services/login.service';
import { PedidoCorteService } from '../../services/pedido-corte.service';
import { SocketService } from '../../services/socket.service';
import {
  calcularMetrosCantoPieza,
  calcularMetrosCantoPiezas,
} from '../../utils/canto-metrics.util';
import { leerPaqueteLeptonUnico, PaqueteLeptonLeido } from '../../utils/lepton-files.util';
import { NavComponent } from '../main-page/nav/nav.component';

export interface GrupoDiaTaller {
  fecha: string;
  pedidos: PedidoCorte[];
  pendientesDescarga: number;
  metrosCantoDia: number;
}

export interface AlertaPedidoEntrante {
  id: string;
  numeroPedido: string;
  cliente: string;
  material: string;
  cantidadPlacas: number;
  tipo: 'nuevo' | 'modificado';
}

@Component({
  selector: 'app-taller-pedidos',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavComponent],
  templateUrl: './taller-pedidos.component.html',
  styleUrl: './taller-pedidos.component.css',
})
export class TallerPedidosComponent implements OnInit, OnDestroy {
  pedidos: PedidoCorte[] = [];
  gruposPorDia: GrupoDiaTaller[] = [];
  cargando = false;
  descargandoLote = false;
  expandidos = new Set<string>();
  diasColapsados = new Set<string>();

  filtroSucursal = 'Todas';
  filtroCortes = 'Todos';
  filtroCantos = 'Todos';
  filtroEntrega = 'Activos';
  filtroDescarga = 'Todos';
  busqueda = '';

  // Alertas en tiempo real de nuevos pedidos / modificaciones
  alertasNuevas: AlertaPedidoEntrante[] = [];
  sonidoActivo = true;
  permisoNotif: string = 'default';
  private baseTitle = 'El Mundo de las Placas - EMP';
  private pedidosConocidos = new Map<string, number>();
  private inicializadoConocidos = false;
  private subs: Subscription[] = [];
  private pollTimer: any = null;

  // Modal de re-importación XML/EMF para modificar pedido
  reimportarObjetivo: PedidoCorte | null = null;
  reimportarPaquete: PaqueteLeptonLeido | null = null;
  reimportarPreview: any = null;
  reimportarObs = '';
  reimportando = false;

  constructor(
    private pedidoService: PedidoCorteService,
    public _loginService: LoginService,
    private socketService: SocketService,
    private titleService: Title,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    const suc = this._loginService.sucursalLogged();
    this.filtroSucursal = suc === 'Rio Blanco' ? 'Rio Blanco' : 'Todas';
    if (typeof localStorage !== 'undefined') {
      this.sonidoActivo = localStorage.getItem('emp_alerta_sonido') !== 'off';
    }
    if (typeof Notification !== 'undefined') {
      this.permisoNotif = Notification.permission;
    }
    this.baseTitle = this.titleService.getTitle() || this.baseTitle;

    this.cargarPedidos();
    this.suscribirAlertasTiempoReal();
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.titleService.setTitle(this.baseTitle);
  }

  private suscribirAlertasTiempoReal(): void {
    this.subs.push(
      this.socketService.onNuevoPedido().subscribe((p) => {
        if (!p?._id) return;
        this.registrarNovedad(p, 'nuevo');
        this.cargarPedidos(true);
      })
    );
    this.subs.push(
      this.socketService.onPedidoActualizado().subscribe((p) => {
        if (!p?._id) return;
        this.registrarNovedad(p, 'modificado');
        this.cargarPedidos(true);
      })
    );

    // Respaldo cada 20s por si el socket se desconectó o Render estaba reactivándose
    this.pollTimer = setInterval(() => {
      this.cargarPedidos(true);
    }, 20000);
  }

  toggleSonido(): void {
    this.sonidoActivo = !this.sonidoActivo;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('emp_alerta_sonido', this.sonidoActivo ? 'on' : 'off');
    }
    if (this.sonidoActivo) {
      this.reproducirChime();
    }
  }

  async solicitarNotificaciones(): Promise<void> {
    if (typeof Notification === 'undefined') {
      this.toastr.info('Este navegador no soporta notificaciones de escritorio.');
      return;
    }
    const perm = await Notification.requestPermission();
    this.permisoNotif = perm;
    if (perm === 'granted') {
      this.toastr.success('Alertas de Windows activadas para nuevos pedidos.');
    }
  }

  descartarAlertas(): void {
    this.alertasNuevas = [];
    this.titleService.setTitle(this.baseTitle);
  }

  private registrarNovedad(p: any, tipo: 'nuevo' | 'modificado'): void {
    const id = String(p._id || '');
    if (!id) return;
    const version = Number(p.versionPedido) || 1;
    const versionPrevia = this.pedidosConocidos.get(id);

    if (tipo === 'nuevo' && versionPrevia !== undefined) return;
    if (tipo === 'modificado' && versionPrevia !== undefined && version <= versionPrevia) return;

    this.pedidosConocidos.set(id, version);
    const yaEnBanner = this.alertasNuevas.some((a) => a.id === id && a.tipo === tipo);
    if (!yaEnBanner) {
      this.alertasNuevas = [
        {
          id,
          numeroPedido: p.numeroPedido || 'PEDIDO',
          cliente: p.cliente || 'Cliente',
          material: p.material || '',
          cantidadPlacas: Number(p.cantidadPlacas) || 1,
          tipo,
        },
        ...this.alertasNuevas,
      ].slice(0, 10);
    }

    this.titleService.setTitle(`(${this.alertasNuevas.length} NUEVO) EMP Pedidos`);
    if (this.sonidoActivo) {
      this.reproducirChime();
    }

    const tituloNotif =
      tipo === 'nuevo'
        ? `Nuevo pedido ${p.numeroPedido || ''}: ${p.cliente || ''}`
        : `Pedido modificado ${p.numeroPedido || ''} (v${version}): ${p.cliente || ''}`;

    this.toastr.info(tituloNotif, tipo === 'nuevo' ? '🔔 Ingresó un pedido' : '🔄 Pedido actualizado');

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(tituloNotif, {
          body: `${p.material || ''} · ${p.cantidadPlacas || 1} placa(s)`,
        });
      } catch {
        // Ignorar en entornos sin soporte constructor Notification directo
      }
    }
  }

  private reproducirChime(): void {
    try {
      const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const notas = [880, 1174.66];
      notas.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.18, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.3);
      });
    } catch {
      // Autoplay de audio requiere interacción previa del usuario
    }
  }

  cargarPedidos(silencioso = false): void {
    if (!silencioso) this.cargando = true;
    this.pedidoService
      .getPedidos({
        sucursal: this.filtroSucursal,
        estadoCortes: this.filtroCortes,
        estadoCantos: this.filtroCantos,
        estadoEntrega: this.filtroEntrega,
        estadoDescarga: this.filtroDescarga,
        q: this.busqueda,
      })
      .subscribe({
        next: (data) => {
          if (!this.inicializadoConocidos) {
            for (const item of data) {
              if (item._id) {
                this.pedidosConocidos.set(item._id, item.versionPedido || 1);
              }
            }
            this.inicializadoConocidos = true;
          } else {
            for (const item of data) {
              if (!item._id) continue;
              const prevV = this.pedidosConocidos.get(item._id);
              const curV = item.versionPedido || 1;
              if (prevV === undefined) {
                this.registrarNovedad(item, 'nuevo');
              } else if (curV > prevV) {
                this.registrarNovedad(item, 'modificado');
              }
            }
          }

          this.pedidos = data;
          this.reconstruirGrupos();
          if (!silencioso) this.cargando = false;
        },
        error: () => {
          if (!silencioso) {
            this.cargando = false;
            this.toastr.error('No se pudieron cargar los pedidos.');
          }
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
      .map(([fecha, lista]) => ({
        fecha,
        pedidos: lista,
        pendientesDescarga: lista.filter((x) => !x.descargadoPorRioBlanco).length,
        metrosCantoDia:
          Math.round(lista.reduce((acc, item) => acc + this.metrosCantoPedido(item), 0) * 10) / 10,
      }));
  }

  metrosCantoPedido(p: PedidoCorte): number {
    if (typeof p.metrosCanto === 'number') return p.metrosCanto;
    return calcularMetrosCantoPiezas(p.piezas || []);
  }

  metrosCantoPz(pz: any): number {
    return calcularMetrosCantoPieza(pz);
  }

  toggleDia(fecha: string): void {
    if (this.diasColapsados.has(fecha)) this.diasColapsados.delete(fecha);
    else this.diasColapsados.add(fecha);
  }

  totalPiezas(p: PedidoCorte): number {
    return (p.piezas || []).reduce((acc, item) => acc + (item.cantidad || 0), 0);
  }

  get pendientesCorteCount(): number {
    return this.pedidos.filter((p) => p.estadoCortes !== 'Listo').length;
  }

  get pendientesCantoCount(): number {
    return this.pedidos.filter((p) => p.llevaCantos && p.estadoCantos !== 'Listo').length;
  }

  get pendientesDescargaCount(): number {
    return this.pedidos.filter((p) => !p.descargadoPorRioBlanco).length;
  }

  toggleDespiece(id?: string): void {
    if (!id) return;
    if (this.expandidos.has(id)) this.expandidos.delete(id);
    else this.expandidos.add(id);
  }

  cambiarCortes(p: PedidoCorte, estadoCortes: EstadoCortes): void {
    if (!p._id) return;
    this.pedidoService.actualizarEstado(p._id, { estadoCortes }).subscribe({
      next: (res) => {
        p.estadoCortes = res.pedido.estadoCortes;
        this.toastr.success(`${p.numeroPedido}: Cortes -> ${estadoCortes}`);
      },
      error: () => this.toastr.error('Error al actualizar estado de cortes.'),
    });
  }

  cambiarCantos(p: PedidoCorte, estadoCantos: EstadoCantos): void {
    if (!p._id) return;
    this.pedidoService.actualizarEstado(p._id, { estadoCantos }).subscribe({
      next: (res) => {
        p.estadoCantos = res.pedido.estadoCantos;
        this.toastr.success(`${p.numeroPedido}: Cantos -> ${estadoCantos}`);
      },
      error: () => this.toastr.error('Error al actualizar estado de cantos.'),
    });
  }

  cambiarEntrega(p: PedidoCorte, estadoEntrega: EstadoEntrega): void {
    if (!p._id) return;
    this.pedidoService.actualizarEstado(p._id, { estadoEntrega }).subscribe({
      next: (res) => {
        p.estadoEntrega = res.pedido.estadoEntrega;
        if (estadoEntrega === 'Entregado' && this.filtroEntrega === 'Activos') {
          this.pedidos = this.pedidos.filter((item) => item._id !== p._id);
          this.reconstruirGrupos();
          this.toastr.success(`${p.numeroPedido} marcado Entregado y ocultado del tablero activo.`);
        } else {
          this.toastr.success(`${p.numeroPedido}: Entrega -> ${estadoEntrega}`);
        }
      },
      error: () => this.toastr.error('Error al actualizar entrega.'),
    });
  }

  descargarCarpeta(p: PedidoCorte): void {
    if (!p._id) return;
    this.pedidoService.descargarCarpetaZip(p._id).subscribe({
      next: (blob) => {
        const safeCliente = (p.cliente || 'PEDIDO').replace(/[^a-zA-Z0-9_-]+/g, '_');
        this.dispararDescargaBlob(blob, `${p.numeroPedido}_${safeCliente}.zip`);
        p.descargadoPorRioBlanco = true;
        this.reconstruirGrupos();
        this.toastr.success(`Carpeta de ${p.numeroPedido} descargada.`);
      },
      error: () => this.toastr.error('No se pudo descargar la carpeta del pedido.'),
    });
  }

  descargarLote(soloPendientes: boolean, fechaDia?: string): void {
    const listaBase = fechaDia
      ? this.pedidos.filter((p) => (p.fechaPedido || 'Sin fecha').trim() === fechaDia)
      : this.pedidos;
    const candidatos = soloPendientes
      ? listaBase.filter((p) => !p.descargadoPorRioBlanco)
      : listaBase;

    const ids = candidatos.map((p) => p._id!).filter(Boolean);
    if (ids.length === 0) {
      this.toastr.info('No hay pedidos pendientes de descarga en esta selección.');
      return;
    }

    this.descargandoLote = true;
    this.pedidoService
      .descargarLoteZip({ ids, soloPendientes, fechaPedido: fechaDia })
      .subscribe({
        next: (blob) => {
          this.descargandoLote = false;
          const tag = fechaDia ? fechaDia.replace(/[\\/]+/g, '-') : 'TODOS';
          const sufijo = soloPendientes ? 'PENDIENTES' : 'COMPLETO';
          this.dispararDescargaBlob(blob, `Pedidos_EMP_${tag}_${sufijo}.zip`);
          for (const p of candidatos) {
            p.descargadoPorRioBlanco = true;
          }
          this.reconstruirGrupos();
          this.toastr.success(`Descargado ZIP con ${ids.length} pedido(s).`);
        },
        error: () => {
          this.descargandoLote = false;
          this.toastr.error('Error al generar la descarga masiva.');
        },
      });
  }

  descargarScriptOrganizador(): void {
    this.pedidoService.descargarScriptOrganizador().subscribe({
      next: (blob) => {
        this.dispararDescargaBlob(blob, 'Organizador_EMP_RioBlanco.zip');
        this.toastr.success('Script descargado. Descomprimilo en Rio Blanco y abrí Iniciar_Organizador_EMP.bat.');
      },
      error: () => this.toastr.error('No se pudo descargar el script organizador.'),
    });
  }

  private dispararDescargaBlob(blob: Blob, filename: string): void {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  }

  eliminar(p: PedidoCorte): void {
    if (!p._id) return;
    if (!confirm(`¿Eliminar el pedido ${p.numeroPedido} (${p.cliente})?`)) return;
    this.pedidoService.eliminarPedido(p._id).subscribe({
      next: () => {
        this.pedidos = this.pedidos.filter((x) => x._id !== p._id);
        this.reconstruirGrupos();
        this.toastr.info(`Pedido ${p.numeroPedido} eliminado.`);
      },
      error: () => this.toastr.error('No se pudo eliminar el pedido.'),
    });
  }

  resumenBordes(b: { top?: boolean; bottom?: boolean; left?: boolean; right?: boolean }): string {
    const lados: string[] = [];
    if (b?.top) lados.push('Arriba');
    if (b?.bottom) lados.push('Abajo');
    if (b?.left) lados.push('Izq');
    if (b?.right) lados.push('Der');
    return lados.length ? lados.join(' + ') : 'Sin canto';
  }

  abrirReimportar(p: PedidoCorte): void {
    this.reimportarObjetivo = p;
    this.reimportarPaquete = null;
    this.reimportarPreview = null;
    this.reimportarObs = p.observaciones || '';
  }

  cerrarReimportar(): void {
    if (this.reimportando) return;
    this.reimportarObjetivo = null;
    this.reimportarPaquete = null;
    this.reimportarPreview = null;
  }

  async onArchivosReimportar(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    if (files.length === 0) return;

    const paquete = await leerPaqueteLeptonUnico(files);
    if (!paquete) {
      this.toastr.warning('No se encontraron archivos .xml o .emf válidos.');
      return;
    }

    this.reimportarPaquete = paquete;
    try {
      this.reimportarPreview = await firstValueFrom(
        this.pedidoService.previsualizarImportacion({
          xmlContenido: paquete.xmlContenido,
          tempTxt: paquete.tempTxt,
          archivosEmf: paquete.archivosEmf,
          carpetaOrigen: paquete.carpetaOrigen || this.reimportarObjetivo?.carpetaOrigen || '',
        })
      );
    } catch {
      this.toastr.error('No se pudieron analizar los archivos nuevos.');
    }
  }

  confirmarReimportar(): void {
    if (!this.reimportarObjetivo?._id || !this.reimportarPaquete) return;
    this.reimportando = true;
    const objetivo = this.reimportarObjetivo;

    this.pedidoService
      .reimportarPedido(objetivo._id!, {
        ...this.reimportarPaquete,
        observaciones: this.reimportarObs,
      })
      .subscribe({
        next: (res) => {
          this.reimportando = false;
          if (res?.pedido) {
            const idx = this.pedidos.findIndex((x) => x._id === objetivo._id);
            if (idx >= 0) {
              this.pedidos[idx] = res.pedido;
              this.reconstruirGrupos();
            }
          }
          this.toastr.success(res?.msg || `${objetivo.numeroPedido} actualizado.`);
          this.cerrarReimportar();
        },
        error: () => {
          this.reimportando = false;
          this.toastr.error('No se pudo re-importar el pedido.');
        },
      });
  }
}
