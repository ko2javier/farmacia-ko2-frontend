// Cuerpo de POST /ventas/ticket. Sin nombre ni importe: los pone el servidor
export interface TicketDTO {
  dnicliente: string;
  lineas: { codigo: string; cantidad: number }[];
}
