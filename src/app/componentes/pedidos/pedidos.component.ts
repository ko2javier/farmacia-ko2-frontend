import { Component, OnDestroy, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { catchError, concatMap, from, map, of, toArray } from 'rxjs';
import Swal from 'sweetalert2';
import { EstadoPedido, Pedido } from '../../models/pedido.model';
import { AccionPedido, PedidosService } from '../../services/pedidos.service';
import { ToastService } from '../../services/toast.service';

// En qué estado tiene que estar un pedido para cada acción
const ESTADO_PREVIO: Record<AccionPedido, EstadoPedido> = {
  aprobar:  'propuesto',
  rechazar: 'propuesto',
  recibir:  'enviado'
};

// Tras aprobar, el backend tarda unos segundos en mandar el pedido al proveedor
const ESPERA_ENVIO_MS = 4000;
const MAX_ESPERAS = 10;

@Component({
  selector: 'app-pedidos',
  standalone: false,
  templateUrl: './pedidos.component.html',
  styleUrl: './pedidos.component.css'
})
export class PedidosComponent implements OnInit, OnDestroy {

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

  // IDs marcados con el checkbox, de cualquier página del filtro actual
  readonly seleccion = new Set<number>();

  // Pedido cuyo nombre se enseña completo en el móvil
  nombreEntero: number | null = null;

  private espera?: ReturnType<typeof setTimeout>;
  private esperas = 0;

  constructor(
    private pedidosService: PedidosService,
    private toastService: ToastService,
    private translate: TranslateService
  ) {}

  ngOnInit(): void {
    this.cargar();
  }

  ngOnDestroy(): void {
    clearTimeout(this.espera);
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

  // Cambiar de filtro desmarca todo: no se puede aprobar algo que ya no se ve
  filtrar(): void {
    this.pagina = 1;
    this.seleccion.clear();
  }

  esMarcable(pedido: Pedido): boolean {
    return Object.values(ESTADO_PREVIO).includes(pedido.estado);
  }

  get marcables(): Pedido[] {
    return this.filtrados.filter(p => this.esMarcable(p));
  }

  get todosMarcados(): boolean {
    return this.marcables.length > 0 && this.marcables.every(p => this.seleccion.has(p.id));
  }

  marcar(pedido: Pedido): void {
    if (!this.seleccion.delete(pedido.id)) this.seleccion.add(pedido.id);
  }

  // Todas las páginas del filtro, no sólo la que se ve
  marcarTodos(): void {
    if (this.todosMarcados) this.seleccion.clear();
    else this.marcables.forEach(p => this.seleccion.add(p.id));
  }

  // De los marcados, los que admiten esa acción
  marcados(accion: AccionPedido): Pedido[] {
    return this.pedidos.filter(p => this.seleccion.has(p.id) && p.estado === ESTADO_PREVIO[accion]);
  }

  cargar(): void {
    this.ocupado = true;
    this.esperas = 0;
    this.pedidosService.getAll().subscribe({
      next: (pedidos) => {
        this.ocupado = false;
        this.mostrar(pedidos);
      },
      error: (error) => this.fallo(error)
    });
  }

  private mostrar(pedidos: Pedido[]): void {
    this.pedidos = pedidos;
    // Al cambiar de estado, la última página puede quedarse sin filas
    this.pagina = Math.min(this.pagina, this.totalPaginas);
    // Se desmarca lo que ya no admite ninguna acción
    const siguen = new Set(this.marcables.map(p => p.id));
    this.seleccion.forEach(id => { if (!siguen.has(id)) this.seleccion.delete(id); });
    this.esperarEnvio();
  }

  // Mientras quede alguno aprobado, se vuelve a mirar solo hasta que salga «Enviado»
  private esperarEnvio(): void {
    clearTimeout(this.espera);
    if (this.esperas >= MAX_ESPERAS || !this.pedidos.some(p => p.estado === 'aprobado')) return;
    this.espera = setTimeout(() => {
      this.esperas++;
      this.pedidosService.getAll().subscribe({
        // Si entretanto se ha pulsado algo, esta respuesta ya es vieja
        next: (pedidos) => { if (!this.ocupado) this.mostrar(pedidos); },
        error: () => {}
      });
    }, ESPERA_ENVIO_MS);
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

  cambiarMarcados(accion: AccionPedido): void {
    const pedidos = this.marcados(accion);
    const clave = accion.toUpperCase();

    Swal.fire({
      title:             this.translate.instant(`PEDIDOS.LOTE.${clave}`, { n: pedidos.length }),
      text:              this.translate.instant(`PEDIDOS.LOTE.${clave}_TEXTO`),
      icon:              'question',
      showCancelButton:  true,
      confirmButtonText: this.translate.instant(`PEDIDOS.BTN_${clave}`),
      cancelButtonText:  this.translate.instant('PEDIDOS.LOTE.CANCELAR')
    }).then(({ isConfirmed }) => {
      if (!isConfirmed) return;
      this.ocupado = true;
      // De uno en uno, y el que falla no para a los demás
      from(pedidos).pipe(
        concatMap(p => this.pedidosService.cambiar(p.id, accion).pipe(
          map(() => true),
          catchError(() => of(false))
        )),
        toArray()
      ).subscribe(resultados => {
        const bien = resultados.filter(Boolean).length;
        const mal = resultados.length - bien;
        this.aviso(mal ? 'PEDIDOS.LOTE.CON_FALLOS' : 'PEDIDOS.LOTE.HECHO', { bien, mal }, mal > 0);
        this.seleccion.clear();
        this.cargar();
      });
    });
  }

  private aviso(clave: string, datos: object, esError = false): void {
    this.toastService.showToast(this.translate.instant('SIDEBAR.PEDIDOS'), this.translate.instant(clave, datos), esError);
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
