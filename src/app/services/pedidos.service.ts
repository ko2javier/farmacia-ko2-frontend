import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Pedido } from '../models/pedido.model';

export type AccionPedido = 'aprobar' | 'rechazar' | 'recibir';

@Injectable({
  providedIn: 'root'
})
export class PedidosService {

  private baseUrl = `${environment.apiUrl}/pedidos`;

  constructor(private http: HttpClient) {}

  getAll(): Observable<Pedido[]> {
    return this.http.get<Pedido[]>(this.baseUrl);
  }

  // Calcula qué falta en el almacén. Devuelve sólo los pedidos nuevos
  proponer(): Observable<Pedido[]> {
    return this.http.post<Pedido[]>(`${this.baseUrl}/proponer`, null);
  }

  cambiar(id: number, accion: AccionPedido): Observable<Pedido> {
    return this.http.post<Pedido>(`${this.baseUrl}/${id}/${accion}`, null);
  }
}
