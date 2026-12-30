const SCRIPT_ID = "AKfycbzzotXNd6ngqpO2qLqisOMUXoXh6L-jFW9I_PNlkOqPJzihuC27qg3i0whj5OKvHnqlNg";
const API_URL = "https" + "://" + ["script", "google", "com"].join(".") + "/macros/s/" + SCRIPT_ID + "/exec";

let tipoActual = "VENTA";
let tabActual = "mov";
let catalogoCompleto = [];
let carrito = [];
let html5QrCode = null;
let escaneando = false;

function cambiarTab(tab) {
  tabActual = tab;
  document.getElementById("tabMov").className = tab === "mov" ? "tab-btn active" : "tab-btn";
  document.getElementById("tabNuevo").className = tab === "nuevo" ? "tab-btn active" : "tab-btn";
  document.getElementById("secMov").style.display = tab === "mov" ? "block" : "none";
  document.getElementById("secNuevo").style.display = tab === "nuevo" ? "block" : "none";
}

async function cargarCatalogo() {
  try {
    const res = await fetch(API_URL);
    catalogoCompleto = await res.json();
    actualizarKPIs(catalogoCompleto);
    renderizarOpciones(catalogoCompleto);
  } catch (e) {
    document.getElementById("producto").innerHTML = "<option value=''>Error al conectar con la nube</option>";
  }
}

function actualizarKPIs(lista) {
  document.getElementById("kpiTotal").textContent = lista.length;
  const alertas = lista.filter(p => Number(p.Existencia) <= Number(p.Stock_Minimo)).length;
  document.getElementById("kpiAlertas").textContent = alertas;
  const valor = lista.reduce((acc, p) => acc + (Number(p.Existencia || 0) * Number(p.Precio_Unitario || 0)), 0);
  document.getElementById("kpiValor").textContent = "$" + valor.toLocaleString("es-MX");
}

function renderizarOpciones(lista) {
  const select = document.getElementById("producto");
  select.innerHTML = "";
  if (lista.length === 0) {
    select.innerHTML = "<option value=''>Sin coincidencias</option>";
    return;
  }
  lista.forEach(p => {
    const opt = document.createElement("option");
    opt.value = p.ID_Producto;
    opt.dataset.nombre = p.Producto;
    opt.dataset.precio = p.Precio_Unitario || 0;
    const alerta = Number(p.Existencia) <= Number(p.Stock_Minimo) ? " ⚠️" : "";
    opt.textContent = p.ID_Producto + " - " + p.Producto + " (Stock: " + p.Existencia + " | $" + p.Precio_Unitario + ")" + alerta;
    select.appendChild(opt);
  });
}

function filtrarProductos() {
  const texto = document.getElementById("buscador").value.toLowerCase().trim();
  const filtrados = catalogoCompleto.filter(p =>
    String(p.Producto).toLowerCase().includes(texto) ||
    String(p.ID_Producto).toLowerCase().includes(texto)
  );
  renderizarOpciones(filtrados);
}

function agregarAlCarrito() {
  const select = document.getElementById("producto");
  const opt = select.options[select.selectedIndex];
  const cantidad = Number(document.getElementById("cantidad").value || 0);
  if (!opt || !opt.value || cantidad <= 0) return;

  const existente = carrito.find(item => item.id_producto === opt.value);
  if (existente) {
    existente.cantidad += cantidad;
  } else {
    carrito.push({
      id_producto: opt.value,
      nombre: opt.dataset.nombre,
      precio: Number(opt.dataset.precio || 0),
      cantidad: cantidad
    });
  }
  document.getElementById("cantidad").value = 1;
  document.getElementById("buscador").value = "";
  renderizarOpciones(catalogoCompleto);
  renderizarCarrito();
}

function quitarDelCarrito(index) {
  carrito.splice(index, 1);
  renderizarCarrito();
}

function renderizarCarrito() {
  const listaDiv = document.getElementById("listaCarrito");
  document.getElementById("conteoCarrito").textContent = carrito.length + " art.";
  if (carrito.length === 0) {
    listaDiv.innerHTML = "<div style='color:#64748b;font-size:0.84rem;'>Escanea o selecciona productos para armar el ticket...</div>";
    calcularTotales();
    return;
  }
  listaDiv.innerHTML = "";
  carrito.forEach((item, idx) => {
    const fila = document.createElement("div");
    fila.className = "cart-item";
    const sub = (item.precio * item.cantidad).toFixed(2);
    fila.innerHTML = "<span><strong>" + item.cantidad + "x</strong> " + item.nombre + "</span>" +
      "<span>$" + sub + "<button type='button' class='del-btn' onclick='quitarDelCarrito(" + idx + ")'>✕</button></span>";
    listaDiv.appendChild(fila);
  });
  calcularTotales();
}

function calcularTotales() {
  const total = carrito.reduce((acc, item) => acc + (item.precio * item.cantidad), 0);
  const pago = Number(document.getElementById("pagoCon").value || 0);
  const cambio = pago > 0 ? pago - total : 0;

  document.getElementById("lblTotal").textContent = tipoActual === "VENTA" ? "Total a cobrar:" : "Valor de entrada:";
  document.getElementById("valTotal").textContent = "$" + total.toFixed(2) + " MXN";
  document.getElementById("valCambio").textContent = cambio >= 0 ? "$" + cambio.toFixed(2) + " MXN" : "Falta $" + Math.abs(cambio).toFixed(2);
}
async function toggleScanner() {
  const readerDiv = document.getElementById("reader");
  const btnScan = document.getElementById("btnScan");

  if (!escaneando) {
    if (typeof Html5Qrcode === "undefined") {
      alert("Cargando motor óptico... intenta de nuevo en 2 segundos.");
      return;
    }
    readerDiv.style.display = "block";
    btnScan.textContent = "⏹ Detener Cámara";
    html5QrCode = new Html5Qrcode("reader", {
      formatsToSupport: [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.CODE_128
      ],
      experimentalFeatures: { useBarCodeDetectorIfSupported: true }
    });
    escaneando = true;
    const camara = window.location.hostname === "localhost" ? "user" : "environment";
    try {
      await html5QrCode.start(
        { facingMode: camara },
        { fps: 25, qrbox: { width: 280, height: 110 }, aspectRatio: 1.777778 },
        (codigoLeido) => {
          if (navigator.vibrate) navigator.vibrate(100);
          if (tabActual === "mov") {
            document.getElementById("buscador").value = codigoLeido;
            filtrarProductos();
            const encontrado = catalogoCompleto.find(p => String(p.ID_Producto) === String(codigoLeido));
            if (encontrado) agregarAlCarrito();
          } else {
            document.getElementById("newId").value = codigoLeido;
          }
          toggleScanner();
        }
      );
    } catch (err) {
      alert("No se pudo abrir la cámara. Revisa los permisos.");
      escaneando = false;
      readerDiv.style.display = "none";
      btnScan.textContent = "📷 Escanear Código de Barras";
    }
  } else {
    if (html5QrCode) await html5QrCode.stop();
    readerDiv.style.display = "none";
    btnScan.textContent = "📷 Escanear Código de Barras";
    escaneando = false;
  }
}

function setTipo(tipo) {
  tipoActual = tipo;
  document.getElementById("btnVenta").className = tipo === "VENTA" ? "tipo-btn active-venta" : "tipo-btn";
  document.getElementById("btnEntrada").className = tipo === "ENTRADA" ? "tipo-btn active-entrada" : "tipo-btn";
  document.getElementById("filaPago").style.display = tipo === "VENTA" ? "grid" : "none";
  calcularTotales();
}

async function enviarTicket() {
  const btn = document.getElementById("btnEnviar");
  const estado = document.getElementById("estadoMov");

  if (carrito.length === 0) {
    agregarAlCarrito();
    if (carrito.length === 0) return;
  }

  btn.disabled = true;
  btn.textContent = "Procesando ticket (" + carrito.length + ")...";
  estado.style.display = "none";

  try {
    for (const item of carrito) {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          accion: "movimiento",
          id_producto: item.id_producto,
          movimiento: tipoActual,
          cantidad: item.cantidad
        })
      });
      if (!res.ok) throw new Error("Error en servidor");
    }

    estado.className = "estado ok";
    estado.textContent = "¡Ticket registrado! " + carrito.length + " producto(s) actualizados.";
    estado.style.display = "block";
    carrito = [];
    document.getElementById("pagoCon").value = "";
    renderizarCarrito();
    await cargarCatalogo();
  } catch (e) {
    estado.className = "err estado";
    estado.textContent = "Error al registrar el ticket en la nube.";
    estado.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.textContent = "Registrar Ticket Completo";
  }
}

async function guardarNuevoProducto() {
  const btn = document.getElementById("btnGuardarNuevo");
  const estado = document.getElementById("estadoNuevo");
  const id_producto = document.getElementById("newId").value.trim();
  const producto = document.getElementById("newNombre").value.trim();
  const precio_unitario = Number(document.getElementById("newPrecio").value);
  const existencia = Number(document.getElementById("newStock").value);
  const stock_minimo = Number(document.getElementById("newMin").value);
  const negocio = document.getElementById("newNegocio").value.trim();

  if (!id_producto || !producto || precio_unitario <= 0) {
    alert("Completa código, nombre y precio del producto.");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Guardando en la nube...";
  estado.style.display = "none";

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        accion: "nuevo",
        id_producto: id_producto,
        negocio: negocio,
        producto: producto,
        existencia: existencia,
        stock_minimo: stock_minimo,
        precio_unitario: precio_unitario
      })
    });
    if (!res.ok) throw new Error("Error al guardar");

    estado.className = "estado ok";
    estado.textContent = "¡Producto " + producto + " agregado al catálogo!";
    estado.style.display = "block";
    document.getElementById("newId").value = "";
    document.getElementById("newNombre").value = "";
    document.getElementById("newPrecio").value = "";
    document.getElementById("newStock").value = "";
    await cargarCatalogo();
  } catch (e) {
    estado.className = "estado err";
    estado.textContent = "Error al guardar producto en la nube.";
    estado.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.textContent = "Guardar en Catálogo";
  }
}

renderizarCarrito();
cargarCatalogo();
