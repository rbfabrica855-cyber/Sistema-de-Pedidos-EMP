import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import {
  EstadoCantos,
  EstadoCortes,
  EstadoEntrega,
  PedidoCorte,
} from '../../models/pedido-corte';
import { LoginService } from '../../services/login.service';
import { PedidoCorteService } from '../../services/pedido-corte.service';
import { NavComponent } from '../main-page/nav/nav.component';

@Component({
  selector: 'app-pedido-estado-qr',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavComponent],
  templateUrl: './pedido-estado-qr.component.html',
  styleUrl: './pedido-estado-qr.component.css',
})
export class PedidoEstadoQrComponent implements OnInit {
  pedido: PedidoCorte | null = null;
  cargando = true;
  guardando = false;
  observacionesEdit = '';

  // Login rápido en el celular al escanear
  usuarioLogin = '';
  passwLogin = '';
  recordarMovil = true;
  autenticando = false;
  errorLogin = '';

  constructor(
    private route: ActivatedRoute,
    private pedidoService: PedidoCorteService,
    public loginService: LoginService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.cargando = false;
      return;
    }
    this.cargarPedido(id);
  }

  get autenticado(): boolean {
    return Boolean(this.loginService.getToken());
  }

  private cargarPedido(id: string): void {
    this.cargando = true;
    this.pedidoService.getEtiquetaPublica(id).subscribe({
      next: (data) => {
        this.pedido = data;
        this.observacionesEdit = data.observaciones || '';
        this.cargando = false;
      },
      error: () => {
        this.cargando = false;
        this.toastr.error('No se encontró el pedido.');
      },
    });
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
            this.toastr.success(`Sesión iniciada como ${res.nombre || res.sucursal}`);
          } else {
            this.errorLogin = res?.msg || 'Usuario o contraseña incorrectos.';
          }
        },
        error: () => {
          this.autenticando = false;
          this.errorLogin = 'Error al conectar con el servidor.';
        },
      });
  }

  private aplicarActualizacion(cambios: Partial<PedidoCorte>, mensajeOk: string): void {
    if (!this.pedido?._id || !this.autenticado) return;
    this.guardando = true;
    this.pedidoService.actualizarEstado(this.pedido._id, cambios).subscribe({
      next: (res) => {
        this.guardando = false;
        if (res?.pedido) {
          this.pedido = { ...this.pedido!, ...res.pedido };
        }
        this.toastr.success(mensajeOk);
      },
      error: (err) => {
        this.guardando = false;
        if (err?.status === 401) {
          this.loginService.logout();
          this.toastr.warning('La sesión venció. Volvé a ingresar.');
        } else {
          this.toastr.error('No se pudo actualizar el estado.');
        }
      },
    });
  }

  marcarCortes(estadoCortes: EstadoCortes): void {
    this.aplicarActualizacion({ estadoCortes }, `Cortes -> ${estadoCortes}`);
  }

  marcarCantos(estadoCantos: EstadoCantos): void {
    this.aplicarActualizacion({ estadoCantos }, `Cantos -> ${estadoCantos}`);
  }

  marcarEntrega(estadoEntrega: EstadoEntrega): void {
    this.aplicarActualizacion({ estadoEntrega }, `Entrega -> ${estadoEntrega}`);
  }

  guardarObservaciones(): void {
    this.aplicarActualizacion({ observaciones: this.observacionesEdit }, 'Observación guardada');
  }
}
