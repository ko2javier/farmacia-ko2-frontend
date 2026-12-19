export type EstadoPedido = 'propuesto' | 'aprobado' | 'rechazado' | 'enviado' | 'recibido';

export interface Pedido {
  id: number;
  codigo: string;
  nombre: string;
  cantidad: number;
  estado: EstadoPedido;
  // Los números con los que el backend calculó la cantidad
  stock: number;
  vendidas: number;
  perdidas: number;
  creado_en: string;
  decidido_por: string | null;
}
