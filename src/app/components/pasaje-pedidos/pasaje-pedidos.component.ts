import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { firstValueFrom } from 'rxjs';
import { PiezaCorte, SucursalEMP } from '../../models/pedido-corte';
import { LoginService } from '../../services/login.service';
import { PedidoCorteService } from '../../services/pedido-corte.service';
import { calcularMetrosCantoPiezas } from '../../utils/canto-metrics.util';
import { NavComponent } from '../main-page/nav/nav.component';

interface GrupoArchivos {
  carpeta: string;
  xmlFile?: File;
  tempFile?: File;
  emfFiles: File[];
}

interface ItemPreview {
  seleccionado: boolean;
  carpetaOrigen: string;
  cliente: string;
  material: string;
  espesorMm: number;
  placaLargoMm: number;
  placaAnchoMm: number;
  cantidadPlacas: number;
  piezas: PiezaCorte[];
  llevaCantos: boolean;
  sucursal: SucursalEMP;
  observaciones: string;
  duplicado: any | null;
  xmlNombre: string;
  xmlContenido: string;
  tempTxt: string;
  archivosEmf: { nombre: string; base64: string }[];
  importadoId?: string;
  importadoNumero?: string;
}

@Component({
  selector: 'app-pasaje-pedidos',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavComponent],
  templateUrl: './pasaje-pedidos.component.html',
  styleUrl: './pasaje-pedidos.component.css',
})
export class PasajePedidosComponent implements OnInit {
  modo: 'importar' | 'manual' = 'importar';
  sucursalDefecto: SucursalEMP = 'Rio Blanco';
  procesando = false;
  guardando = false;
  previews: ItemPreview[] = [];

  // Formulario carga manual
  manualCliente = '';
  manualSucursal: SucursalEMP = 'Rio Blanco';
  manualMaterial = 'M_ MDF BLANCO 18mm 1;83x2;75';
  manualEspesor = 18;
  manualPlacas = 1;
  manualObs = '';
  manualPiezas: PiezaCorte[] = [
    {
      numero: 1,
      cantidad: 1,
      largoMm: 600,
      anchoMm: 400,
      cantoNombre: 'CANTO BLANCO 045',
      bordes: { top: true, bottom: false, left: false, right: false },
    },
  ];

  constructor(
    private pedidoService: PedidoCorteService,
    public _loginService: LoginService,
    private toastr: ToastrService,
    private router: Router
  ) {}

  ngOnInit(): void {
    // Iriarte envía y Rio Blanco recibe por defecto
    this.sucursalDefecto = 'Rio Blanco';
    this.manualSucursal = 'Rio Blanco';
  }

  async onArchivosSeleccionados(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    if (files.length === 0) return;

    const grupos = new Map<string, GrupoArchivos>();
    for (const f of files) {
      const ext = f.name.split('.').pop()?.toLowerCase() || '';
      if (!['xml', 'emf', 'txt'].includes(ext)) continue;

      const rel = (f as any).webkitRelativePath || '';
      const parts = rel.split('/').filter(Boolean);
      const carpeta = parts.length > 1 ? parts.slice(0, -1).join('/') : 'Archivos seleccionados';

      if (!grupos.has(carpeta)) {
        grupos.set(carpeta, { carpeta, emfFiles: [] });
      }
      const g = grupos.get(carpeta)!;

      if (ext === 'xml') {
        // Si ya hay otro XML y este es LEPTON.xml, preferimos el XML con nombre del cliente
        if (!g.xmlFile || f.name.toUpperCase() !== 'LEPTON.XML') {
          g.xmlFile = f;
        }
      } else if (ext === 'txt' && f.name.toLowerCase() === 'temp.txt') {
        g.tempFile = f;
      } else if (ext === 'emf') {
        g.emfFiles.push(f);
      }
    }

    const listaGrupos = Array.from(grupos.values()).filter((g) => g.xmlFile || g.emfFiles.length > 0);
    if (listaGrupos.length === 0) {
      this.toastr.warning('No se encontraron archivos .xml o .emf válidos en la selección.');
      return;
    }

    this.procesando = true;
    this.previews = [];

    try {
      for (const g of listaGrupos) {
        const xmlContenido = g.xmlFile ? await g.xmlFile.text() : '';
        const tempTxt = g.tempFile ? await g.tempFile.text() : '';
        const archivosEmf = await Promise.all(
          g.emfFiles.map(async (ef) => ({
            nombre: ef.name,
            base64: await this.fileToBase64(ef),
          }))
        );

        const res = await firstValueFrom(
          this.pedidoService.previsualizarImportacion({
            xmlContenido,
            tempTxt,
            carpetaOrigen: g.carpeta,
            archivosEmf,
          })
        );

        this.previews.push({
          seleccionado: !res.duplicado,
          carpetaOrigen: g.carpeta,
          cliente: res.cliente,
          material: res.material,
          espesorMm: res.espesorMm,
          placaLargoMm: res.placaLargoMm,
          placaAnchoMm: res.placaAnchoMm,
          cantidadPlacas: res.cantidadPlacas,
          piezas: res.piezas || [],
          llevaCantos: res.llevaCantos,
          sucursal: this.sucursalDefecto,
          observaciones: '',
          duplicado: res.duplicado,
          xmlNombre: g.xmlFile?.name || `${res.cliente}.xml`,
          xmlContenido,
          tempTxt,
          archivosEmf,
        });
      }
      this.toastr.success(`Se analizaron ${this.previews.length} pedido(s).`);
    } catch (err) {
      console.error(err);
      this.toastr.error('Ocurrió un error al leer los archivos.');
    } finally {
      this.procesando = false;
      input.value = '';
    }
  }

  private fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
    });
  }

  async importarSeleccionados(): Promise<void> {
    const porImportar = this.previews.filter((p) => p.seleccionado && !p.importadoId);
    if (porImportar.length === 0) {
      this.toastr.warning('No hay pedidos seleccionados pendientes de pasar.');
      return;
    }

    this.guardando = true;
    let ok = 0;
    for (const item of porImportar) {
      try {
        const res = await firstValueFrom(
          this.pedidoService.importarPedido({
            xmlNombre: item.xmlNombre,
            xmlContenido: item.xmlContenido,
            tempTxt: item.tempTxt,
            archivosEmf: item.archivosEmf,
            carpetaOrigen: item.carpetaOrigen,
            sucursal: item.sucursal,
            sucursalOrigen: this._loginService.sucursalLogged() || 'Iriarte',
            clienteOverride: item.cliente,
            observaciones: item.observaciones,
            permitirDuplicado: Boolean(item.duplicado),
          })
        );
        item.importadoId = res.pedido._id;
        item.importadoNumero = res.pedido.numeroPedido;
        item.seleccionado = false;
        ok++;
      } catch (e: any) {
        if (e?.status === 409) {
          this.toastr.warning(e.error?.msg || 'Pedido duplicado.');
        } else {
          this.toastr.error(`Error al guardar ${item.cliente}`);
        }
      }
    }

    this.guardando = false;
    if (ok > 0) {
      this.toastr.success(`Se pasaron ${ok} pedido(s) al sistema correctamente.`);
    }
  }

  totalPiezasItem(item: ItemPreview): number {
    return item.piezas.reduce((acc, p) => acc + (p.cantidad || 0), 0);
  }

  metrosCantoItem(item: ItemPreview): number {
    return calcularMetrosCantoPiezas(item.piezas || []);
  }

  // Carga manual
  agregarPiezaManual(): void {
    this.manualPiezas.push({
      numero: this.manualPiezas.length + 1,
      cantidad: 1,
      largoMm: 500,
      anchoMm: 300,
      cantoNombre: '',
      bordes: { top: false, bottom: false, left: false, right: false },
    });
  }

  quitarPiezaManual(idx: number): void {
    if (this.manualPiezas.length <= 1) return;
    this.manualPiezas.splice(idx, 1);
  }

  guardarManual(): void {
    if (!this.manualCliente.trim() || !this.manualMaterial.trim()) {
      this.toastr.warning('Ingresá cliente y material.');
      return;
    }
    this.guardando = true;
    this.pedidoService
      .crearManual({
        cliente: this.manualCliente.trim(),
        sucursal: this.manualSucursal,
        material: this.manualMaterial.trim(),
        espesorMm: this.manualEspesor,
        cantidadPlacas: this.manualPlacas,
        observaciones: this.manualObs,
        piezas: this.manualPiezas,
      })
      .subscribe({
        next: (res) => {
          this.guardando = false;
          this.toastr.success(res.msg || 'Pedido creado.');
          this.router.navigate(['/taller']);
        },
        error: () => {
          this.guardando = false;
          this.toastr.error('Error al crear pedido manual.');
        },
      });
  }
}
