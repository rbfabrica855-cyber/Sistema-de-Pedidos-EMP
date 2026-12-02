import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { baseUrl } from '../../environments/environment';
import { ComprobanteArancelamiento, PrestacionItem } from '../models/arancelamiento';

@Injectable({
  providedIn: 'root'
})
export class ArancelamientoService {
  private url = `${baseUrl}/api/arancelamiento`;

  constructor(private http: HttpClient) {}

  private createHeader() {
    const token = sessionStorage.getItem('token') || '';
    return {
      headers: new HttpHeaders({
        'Authorization': token
      })
    };
  }

  getNomenclador(): Observable<PrestacionItem[]> {
    return this.http.get<PrestacionItem[]>(`${this.url}/nomenclador`, this.createHeader());
  }

  getPrestacion(id: string): Observable<PrestacionItem> {
    return this.http.get<PrestacionItem>(`${this.url}/nomenclador/${id}`, this.createHeader());
  }

  crearPrestacion(prestacion: Partial<PrestacionItem>): Observable<any> {
    return this.http.post<any>(`${this.url}/nomenclador`, prestacion, this.createHeader());
  }

  actualizarPrestacion(id: string, data: Partial<PrestacionItem>): Observable<any> {
    return this.http.put<any>(`${this.url}/nomenclador/${id}`, data, this.createHeader());
  }

  eliminarPrestacion(id: string): Observable<any> {
    return this.http.delete<any>(`${this.url}/nomenclador/${id}`, this.createHeader());
  }

  guardarComprobante(comprobante: ComprobanteArancelamiento): Observable<any> {
    return this.http.post<any>(`${this.url}/comprobantes`, comprobante, this.createHeader());
  }

  getComprobantes(busqueda?: string, fecha?: string, tipoDocumento?: string): Observable<ComprobanteArancelamiento[]> {
    const params: string[] = [];
    if (busqueda) params.push(`busqueda=${encodeURIComponent(busqueda)}`);
    if (fecha) params.push(`fecha=${encodeURIComponent(fecha)}`);
    if (tipoDocumento) params.push(`tipoDocumento=${encodeURIComponent(tipoDocumento)}`);
    const query = params.length > 0 ? `?${params.join('&')}` : '';

    return this.http.get<ComprobanteArancelamiento[]>(`${this.url}/comprobantes${query}`, this.createHeader());
  }

  getComprobante(id: string): Observable<ComprobanteArancelamiento> {
    return this.http.get<ComprobanteArancelamiento>(`${this.url}/comprobantes/${id}`, this.createHeader());
  }

  eliminarComprobante(id: string, password: string): Observable<any> {
    const token = sessionStorage.getItem('token') || '';
    const options = {
      headers: new HttpHeaders({
        'Authorization': token,
        'Content-Type': 'application/json'
      }),
      body: { password }
    };
    return this.http.delete<any>(`${this.url}/comprobantes/${id}`, options);
  }

  getPrestacionesMasSolicitadas(fechaInicio?: string, fechaFin?: string): Observable<any[]> {
    const params: string[] = [];
    if (fechaInicio) params.push(`fechaInicio=${encodeURIComponent(fechaInicio)}`);
    if (fechaFin) params.push(`fechaFin=${encodeURIComponent(fechaFin)}`);
    const query = params.length > 0 ? `?${params.join('&')}` : '';

    return this.http.get<any[]>(`${this.url}/informes/mas-solicitadas${query}`, this.createHeader())
      .pipe(
        catchError((err) => {
          console.warn('Error al obtener prácticas más solicitadas:', err);
          return of([]);
        })
      );
  }

  buscarPacientePorDni(dni: string | number): Observable<any> {
    const cleanDni = `${dni}`.trim();
    return this.http.get<any>(`${this.url}/paciente/${cleanDni}`, this.createHeader())
      .pipe(
        catchError(() => {
          return this.http.get<any>(`${baseUrl}/api/paciente/termino/${cleanDni}`, this.createHeader());
        })
      );
  }
}
