import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { baseUrl } from '../../environments/environment';
import { PedidoCorte } from '../models/pedido-corte';

@Injectable({
  providedIn: 'root',
})
export class PedidoCorteService {
  private url = `${baseUrl}/api/pedidos`;

  constructor(private http: HttpClient) {}

  private headers() {
    const token = sessionStorage.getItem('token') || '';
    return {
      headers: new HttpHeaders({
        Authorization: token,
      }),
    };
  }

  getSeguimientoClientes(q = '', estadoEntrega = 'Todos'): Observable<PedidoCorte[]> {
    let params = new HttpParams();
    if (q) params = params.set('q', q);
    if (estadoEntrega && estadoEntrega !== 'Todos') params = params.set('estadoEntrega', estadoEntrega);
    return this.http.get<PedidoCorte[]>(`${this.url}/seguimiento`, { params });
  }

  getPedidos(filtros: {
    sucursal?: string;
    estadoCortes?: string;
    estadoCantos?: string;
    estadoEntrega?: string;
    estadoDescarga?: string;
    q?: string;
  } = {}): Observable<PedidoCorte[]> {
    let params = new HttpParams();
    if (filtros.sucursal) params = params.set('sucursal', filtros.sucursal);
    if (filtros.estadoCortes) params = params.set('estadoCortes', filtros.estadoCortes);
    if (filtros.estadoCantos) params = params.set('estadoCantos', filtros.estadoCantos);
    if (filtros.estadoEntrega) params = params.set('estadoEntrega', filtros.estadoEntrega);
    if (filtros.estadoDescarga) params = params.set('estadoDescarga', filtros.estadoDescarga);
    if (filtros.q) params = params.set('q', filtros.q);

    return this.http.get<PedidoCorte[]>(this.url, { ...this.headers(), params });
  }

  getPedidoById(id: string): Observable<PedidoCorte> {
    return this.http.get<PedidoCorte>(`${this.url}/${id}`, this.headers());
  }

  descargarCarpetaZip(id: string): Observable<Blob> {
    return this.http.get(`${this.url}/${id}/descargar`, {
      ...this.headers(),
      responseType: 'blob',
    });
  }

  descargarLoteZip(opciones: {
    ids?: string[];
    soloPendientes?: boolean;
    fechaPedido?: string;
    sucursal?: string;
  }): Observable<Blob> {
    return this.http.post(`${this.url}/descargar-lote`, opciones, {
      ...this.headers(),
      responseType: 'blob',
    });
  }

  previsualizarImportacion(payload: any): Observable<any> {
    return this.http.post<any>(`${this.url}/previsualizar`, payload, this.headers());
  }

  importarPedido(payload: any): Observable<any> {
    return this.http.post<any>(`${this.url}/importar`, payload, this.headers());
  }

  crearManual(payload: Partial<PedidoCorte>): Observable<any> {
    return this.http.post<any>(this.url, payload, this.headers());
  }

  actualizarEstado(
    id: string,
    estado: Partial<Pick<PedidoCorte, 'estadoCortes' | 'estadoCantos' | 'estadoEntrega' | 'sucursal' | 'observaciones'>>
  ): Observable<any> {
    return this.http.patch<any>(`${this.url}/${id}/estado`, estado, this.headers());
  }

  eliminarPedido(id: string): Observable<any> {
    return this.http.delete<any>(`${this.url}/${id}`, this.headers());
  }
}
