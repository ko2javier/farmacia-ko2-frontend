import { Component, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { EstadoPedido, Pedido } from '../../models/pedido.model';
import { AccionPedido, PedidosService } from '../../services/pedidos.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-pedidos',
  standalone: false,
  templateUrl: './pedidos.component.html'
})
export class PedidosComponent implements OnInit {

  readonly estados: EstadoPedido[] = ['propuesto', 'aprobado', 'enviado', 'recibido', 'rechazado'];
  readonly colores: Record<EstadoPedido, string> = {
    propuesto: 'bg-warning text-black',
    aprobado:  'bg-info text-black',
    enviado:   'bg-primary',
    recibido:  'bg-success',
    rechazado: 'bg-secondary'
  };

  pedidos: Pedido[] = [];
  filtro: EstadoPedido | '' = '';

  readonly porPagina = 10;
  pagina = 1;

  // Bloquea los botones mientras hay una petición en marcha
  ocupado = false;

  constructor(
    private pedidosService: PedidosService,
    private toastService: ToastService,
    private translate: TranslateService
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  get filtrados(): Pedido[] {
    return this.filtro ? this.pedidos.filter(p => p.estado === this.filtro) : this.pedidos;
  }

  get totalPaginas(): number {
    return Math.max(1, Math.ceil(this.filtrados.length / this.porPagina));
  }

  get visibles(): Pedido[] {
    const inicio = (this.pagina - 1) * this.porPagina;
    return this.filtrados.slice(inicio, inicio + this.porPagina);
  }

  cargar(): void {
    this.ocupado = true;
    this.pedidosService.getAll().subscribe({
      next: (pedidos) => {
        this.pedidos = pedidos;
        // Al cambiar de estado, la última página puede quedarse sin filas
        this.pagina = Math.min(this.pagina, this.totalPaginas);
        this.ocupado = false;
      },
      error: (error) => this.fallo(error)
    });
  }

  proponer(): void {
    this.ocupado = true;
    this.pedidosService.proponer().subscribe({
      next: (nuevos) => {
        this.aviso(nuevos.length ? 'PEDIDOS.MSG.NUEVOS' : 'PEDIDOS.MSG.NADA', { n: nuevos.length });
        this.cargar();
      },
      error: (error) => this.fallo(error)
    });
  }

  cambiar(pedido: Pedido, accion: AccionPedido): void {
    this.ocupado = true;
    this.pedidosService.cambiar(pedido.id, accion).subscribe({
      next: () => {
        this.aviso(`PEDIDOS.MSG.${accion.toUpperCase()}`, { nombre: pedido.nombre, n: pedido.cantidad });
        this.cargar();
      },
      error: (error) => {
        this.fallo(error);
        // 409: otra persona lo ha cambiado antes. Se enseña cómo ha quedado
        if (error.status === 409) this.cargar();
      }
    });
  }

  private aviso(clave: string, datos: object): void {
    this.toastService.showToast(this.translate.instant('SIDEBAR.PEDIDOS'), this.translate.instant(clave, datos), false);
  }

  private fallo(error: any): void {
    this.ocupado = false;
    this.toastService.showToast(
      this.translate.instant('SIDEBAR.PEDIDOS'),
      error.error?.error || this.translate.instant('PEDIDOS.MSG.ERROR'),
      true
    );
  }
}
