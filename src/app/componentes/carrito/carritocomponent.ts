import { Component, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { CarritoService } from '../../services/carrito.service';
import { CarritoItem } from '../../models/CarritoItem';
import { ToastService } from '../../services/toast.service';
import { VentasUserService } from '../../services/ventas-user.service';
import { VentaUsuario } from '../../models/VentaUsuario';
import { PdfGeneratorService } from '../../services/pdf-generator.service';
import Swal from 'sweetalert2';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-carrito',
  standalone: false,
  templateUrl: './carrito.component.html',
  styleUrl: './carrito.component.css'
})
export class CarritoComponent implements OnInit {

  // Controla si se muestra el formulario de identificación del cliente
  mostrarFormulario = false;

  // true mientras el backend registra el ticket
  private procesando = false;

  // Datos del cliente que se rellenan en el formulario antes de pagar
  tipoDocumento: string = "";
  identificacion: string = "";

  // Lista de productos que hay actualmente en el carrito
  carrito: CarritoItem[] = [];

  constructor(
    public carritoService: CarritoService,
    private toastService: ToastService,
    private ventasService: VentasUserService,
    private pdfService: PdfGeneratorService,
    private translate: TranslateService
  ) {}

  ngOnInit() {
    // Nos suscribimos al carrito y filtramos los productos con cantidad mayor a 0
    this.carritoService.obtenerCarrito().subscribe((productos) => {
      this.carrito = productos.filter(producto => producto.cantidadCompra > 0);
    });
  }

  // Reduce en 1 la cantidad de un producto. Si llega a 0 desaparece del carrito
  eliminarDelCarrito(id: number) {
    this.carritoService.reducirCantidad(id);
  }

  // Vacía el carrito y oculta el formulario de pago
  vaciarCarrito() {
    this.mostrarFormulario = false;
    this.carritoService.vaciarCarrito();
  }

  // Muestra u oculta el formulario de identificación del cliente
  toggleFormulario() {
    this.mostrarFormulario = !this.mostrarFormulario;
  }

  // Comprueba que el documento de identidad tenga el formato correcto según su tipo
  validarIdentificacion(tipo: string, valor: string): boolean {
    const tituloError = this.translate.instant('CARRITO.MSG.ERROR_TITULO');

    switch (tipo) {
      case "":
      case "Choose...":
      case "Elige...":
        this.toastService.showToast(tituloError, this.translate.instant('CARRITO.MSG.ESCOJA_DOC'), true, "Error");
        return false;

      case "DNI":
        if (!/^[0-9]{8}[A-Za-z]$/.test(valor.toUpperCase())) {
          this.toastService.showToast(tituloError, this.translate.instant('CARRITO.MSG.ERROR_DNI'), true, "Error");
          return false;
        }
        break;

      case "NIE":
        if (!/^[XYZ][0-9]{7}[A-Za-z]$/.test(valor.toUpperCase())) {
          this.toastService.showToast(tituloError, this.translate.instant('CARRITO.MSG.ERROR_NIE'), true, "Error");
          return false;
        }
        break;

      default:
        const mensaje = this.translate.instant('CARRITO.MSG.TIPO_NO_VALIDO', { tipo: tipo });
        this.toastService.showToast(tituloError, mensaje, true, "Error");
        return false;
    }
    return true;
  }

  // Valida el formulario y lanza el proceso de venta
  completarVenta() {
    if (!this.validarIdentificacion(this.tipoDocumento, this.identificacion)) {
      return;
    }
    this.registrarVenta();
  }

  // Comprueba que ningún producto del carrito supere el stock disponible
  validarItems(carrito: any[]): boolean {
    const tituloError = this.translate.instant('CARRITO.MSG.ERROR_TITULO');

    for (const producto of carrito) {
      if (producto.cantidadCompra > producto.articulo.cantidad) {
        const mensaje = this.translate.instant('CARRITO.MSG.NO_STOCK', {
          nombre: producto.articulo.nombre,
          cantidad: producto.articulo.cantidad
        });
        this.toastService.showToast(tituloError, mensaje, true, 'Error');
        return false;
      }
    }
    return true;
  }

  // Registra el ticket en el backend (venta y stock van juntos) y ofrece imprimirlo
  registrarVenta() {
    // Un doble clic en Pagar no debe vender dos veces
    if (this.procesando || !this.validarItems(this.carrito)) return;
    this.procesando = true;

    const vendido = this.carrito;
    const dnicliente = this.identificacion;

    this.ventasService.registrarTicket({
      dnicliente,
      lineas: vendido.map(producto => ({
        codigo:   producto.articulo.codigo,
        cantidad: producto.cantidadCompra
      }))
    }).subscribe({
      next: (ventas: VentaUsuario[]) => {
        this.procesando = false;
        // La venta ya está cerrada en el servidor: se vacía aquí y no tras el diálogo
        this.vaciarCarrito();
        this.ofrecerTicket(ventas, vendido, dnicliente);
      },
      error: (err: HttpErrorResponse) => {
        this.procesando = false;
        // 409: otro vendedor se ha llevado esas unidades. No se ha guardado nada
        const clave = err.status === 409 ? 'CARRITO.MSG.STOCK_CAMBIADO' : 'CARRITO.MSG.ERROR_REGISTRO';
        this.toastService.showToast(
          this.translate.instant('CARRITO.MSG.ERROR_TITULO'),
          this.translate.instant(clave),
          true, 'Error'
        );
      }
    });
  }

  // Pregunta si se quiere imprimir el ticket de una venta ya registrada
  private ofrecerTicket(ventas: VentaUsuario[], vendido: CarritoItem[], dnicliente: string): void {
    Swal.fire({
      title:             this.translate.instant('CARRITO.MSG.SWAL_TITULO'),
      text:              this.translate.instant('CARRITO.MSG.SWAL_TEXTO'),
      icon:              'success',
      showCancelButton:  true,
      confirmButtonText: this.translate.instant('CARRITO.MSG.SWAL_SI'),
      cancelButtonText:  this.translate.instant('CARRITO.MSG.SWAL_NO'),
      confirmButtonColor: '#3085d6',
      cancelButtonColor:  '#d33'
    }).then((resultado) => {
      if (resultado.isConfirmed) {
        // El servidor devuelve las líneas en el mismo orden, con el importe que ha cobrado
        const lineas = vendido.map((item, i) => ({
          ...item,
          articulo: { ...item.articulo, precio: ventas[i].importe / item.cantidadCompra }
        }));
        this.pdfService.imprimirTicket({ id: ventas[0].id, dnicliente }, lineas);
      }

      this.toastService.showToast(
        this.translate.instant('CARRITO.MSG.EXITO_TITULO'),
        this.translate.instant('CARRITO.MSG.PROCESO_OK'),
        false, 'Success'
      );
    });
  }

  // Suma el importe total de todos los productos del carrito
  calcularTotal(): number {
    return this.carrito.reduce((suma, producto) =>
      suma + (producto.cantidadCompra * producto.articulo.precio), 0
    );
  }
}
