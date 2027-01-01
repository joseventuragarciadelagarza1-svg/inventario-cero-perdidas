const MASTER_ID = "AKfycbzzotXNd6ngqpO2qLqisOMUXoXh6L-jFW9I_PNlkOqPJzihuC27qg3i0whj5OKvHnqlNg";
const AUTH_URL = "https" + "://" + ["script", "google", "com"].join(".") + "/macros/s/" + MASTER_ID + "/exec";
let API_URL = "";
let TIENDA_ID = "default";

let tipoActual = "VENTA";
let tabActual = "mov";
let catalogoCompleto = [];
let listaFiados = [];
let carrito = [];
let html5QrCode = null;
let escaneando = false;
let ultimoCodigo = "";
let tiempoUltimoScan = 0;

function obtenerSesionGuardada() {
  const raw = localStorage.getItem("fluu_sesion") || sessionStorage.getItem("fluu_sesion");
  return raw ? JSON.parse(raw) : null;
}

function verificarSesion() {
  const sesion = obtenerSesionGuardada();
  if (sesion && sesion.api_url) {
    API_URL = sesion.api_url;
    TIENDA_ID = btoa(sesion.tienda).slice(0, 10);
    document.getElementById("loginCard").style.display = "none";
    document.getElementById("appCard").style.display = "block";
    document.getElementById("tituloTienda").textContent = sesion.tienda;
    document.getElementById("lblRol").textContent = sesion.rol;
    if (sesion.rol === "EMPLEADO") {
      document.getElementById("kpiPanel").style.display = "none";
      document.getElementById("tabPedir").style.display = "none";
      document.getElementById("tabNuevo").style.display = "none";
    }
    actualizarEstadoRed();
    cargarAtajos();
    cargarDatos();
  }
}
async function cifrarSHA256(texto) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

async function iniciarSesion() {
  const usuario = document.getElementById("userInput").value.trim();
  const password = document.getElementById("passInput").value.trim();
  const recordar = document.getElementById("chkRecordar").checked;
  const btn = document.getElementById("btnLogin");
  const err = document.getElementById("estadoLogin");
  if (!usuario || !password) return;

  btn.disabled = true;
  btn.textContent = "Verificando credenciales...";
  err.style.display = "none";

  try {
    const res = await fetch(AUTH_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ accion: "login", usuario: usuario, password: password, password_hash: await cifrarSHA256(password) })
});
    const data = await res.json();
    if (data.ok && data.api_url) {
      const sesion = { tienda: data.tienda, rol: data.rol, api_url: data.api_url };
      if (recordar) {
        localStorage.setItem("fluu_sesion", JSON.stringify(sesion));
      } else {
        sessionStorage.setItem("fluu_sesion", JSON.stringify(sesion));
      }
      verificarSesion();
    } else {
      err.textContent = data.error || "Usuario o contraseña incorrectos.";
      err.style.display = "block";
    }
  } catch (e) {
    err.textContent = "Error de red al validar acceso.";
    err.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar a mi Tienda";
  }
}

function cerrarSesion() {
  localStorage.removeItem("fluu_sesion");
  sessionStorage.removeItem("fluu_sesion");
  location.reload();
}

function cambiarTab(tab) {
  tabActual = tab;
  const tabs = ["mov", "fiados", "pedir", "nuevo"];
  const btns = ["tabMov", "tabFiados", "tabPedir", "tabNuevo"];
  const secs = ["secMov", "secFiados", "secPedir", "secNuevo"];
  tabs.forEach((t, i) => {
    document.getElementById(btns[i]).className = t === tab ? "tab-btn active" : "tab-btn";
    document.getElementById(secs[i]).style.display = t === tab ? "block" : "none";
  });
}

async function cargarDatos() {
  try {
    const res = await fetch(API_URL);
    const data = await res.json();
    catalogoCompleto = data.productos || [];
    listaFiados = data.fiados || [];
    localStorage.setItem("fluu_cache_" + TIENDA_ID, JSON.stringify(data));
    renderizarTodo();
  } catch (e) {
    const cache = localStorage.getItem("fluu_cache_" + TIENDA_ID);
    if (cache) {
      const data = JSON.parse(cache);
      catalogoCompleto = data.productos || [];
      listaFiados = data.fiados || [];
      renderizarTodo();
    }
  }
}

function renderizarTodo() {
  actualizarKPIs(catalogoCompleto);
  renderizarOpciones(catalogoCompleto);
  renderizarFiados();
  renderizarFaltantes();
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
    listaDiv.innerHTML = "<div style='color:#64748b;font-size:0.84rem;'>Escanea o agrega productos al ticket...</div>";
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

async function ventaRapida(concepto, monto) {
  const payload = { accion: "venta_rapida", concepto: concepto, monto: Number(monto) };
  await enviarConRespaldoOffline(payload, "Venta rápida (" + concepto + " $" + monto + ") registrada.");
}

function ventaRapidaManual() {
  const concepto = prompt("¿Qué producto suelto / granel vendiste? (ej. Medio kilo tortilla)");
  if (!concepto) return;
  const monto = Number(prompt("¿Cuánto cobraste en pesos ($ MXN)?"));
  if (monto > 0) ventaRapida(concepto, monto);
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
          const ahora = Date.now();
          if (codigoLeido === ultimoCodigo && (ahora - tiempoUltimoScan) < 1800) return;
          ultimoCodigo = codigoLeido;
          tiempoUltimoScan = ahora;

          if (navigator.vibrate) navigator.vibrate(100);
          if (tabActual === "mov") {
            document.getElementById("buscador").value = codigoLeido;
            filtrarProductos();
            const encontrado = catalogoCompleto.find(p => String(p.ID_Producto) === String(codigoLeido));
            if (encontrado) agregarAlCarrito();
          } else {
            document.getElementById("newId").value = codigoLeido;
          }
          if (!document.getElementById("chkRafaga").checked) toggleScanner();
        }
      );
    } catch (err) {
      alert("No se pudo abrir la cámara. Revisa los permisos.");
      escaneando = false;
      readerDiv.style.display = "none";
      btnScan.textContent = "📷 Escanear Código";
    }
  } else {
    if (html5QrCode) await html5QrCode.stop();
    readerDiv.style.display = "none";
    btnScan.textContent = "📷 Escanear Código";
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
  if (carrito.length === 0) {
    agregarAlCarrito();
    if (carrito.length === 0) return;
  }

  btn.disabled = true;
  btn.textContent = "Procesando (" + carrito.length + ")...";

  for (const item of carrito) {
    const payload = {
      accion: "movimiento",
      id_producto: item.id_producto,
      movimiento: tipoActual,
      cantidad: item.cantidad
    };
    await enviarConRespaldoOffline(payload, null);
  }

  mostrarEstado("estadoMov", "ok", "¡Ticket de " + carrito.length + " artículo(s) procesado!");
  carrito = [];
  document.getElementById("pagoCon").value = "";
  renderizarCarrito();
  btn.disabled = false;
  btn.textContent = "Registrar Ticket Completo";
  await cargarDatos();
}

async function registrarFiado() {
  const cliente = document.getElementById("fCliente").value.trim();
  const telefono = document.getElementById("fTel").value.trim();
  const monto = Number(document.getElementById("fMonto").value);
  const concepto = document.getElementById("fConcepto").value.trim();
  if (!cliente || monto <= 0) return alert("Escribe nombre del cliente y monto.");

  const btn = document.getElementById("btnGuardarFiado");
  btn.disabled = true;
  await enviarConRespaldoOffline({ accion: "fiado_nuevo", cliente: cliente, telefono: telefono, concepto: concepto, monto: monto }, null);
  mostrarEstado("estadoFiado", "ok", "Fiado de $" + monto + " anotado a " + cliente);
  document.getElementById("fCliente").value = "";
  document.getElementById("fTel").value = "";
  document.getElementById("fMonto").value = "";
  document.getElementById("fConcepto").value = "";
  btn.disabled = false;
  await cargarDatos();
}

function renderizarFiados() {
  const div = document.getElementById("listaFiados");
  const total = listaFiados.reduce((acc, f) => acc + f.saldo, 0);
  document.getElementById("totalFiados").textContent = "$" + total.toFixed(2);
  if (listaFiados.length === 0) {
    div.innerHTML = "<div style='color:#64748b;font-size:0.84rem;'>Sin cuentas pendientes por cobrar.</div>";
    return;
  }
  div.innerHTML = "";
  listaFiados.forEach(f => {
    const row = document.createElement("div");
    row.className = "cart-item";
    const msg = encodeURIComponent("Hola " + f.cliente + ", te saludo de la tienda para recordarte amablemente tu saldo pendiente de $" + f.saldo + " MXN (" + f.concepto + "). ¡Gracias!");
    const waLink = f.telefono ? "https" + "://wa.me/52" + f.telefono + "?text=" + msg : "";
    row.innerHTML = "<div><strong>" + f.cliente + "</strong> ($" + f.saldo + ")<br><small style='color:#94a3b8;'>" + f.concepto + "</small></div>" +
      "<div>" + (waLink ? "<a href='" + waLink + "' target='_blank' class='wa-mini'>📲 Cobrar</a>" : "") +
      "<button type='button' class='del-btn' onclick='abonarFiado(" + f.fila + "," + f.saldo + ")'>Abono</button></div>";
    div.appendChild(row);
  });
}

async function abonarFiado(fila, saldoActual) {
  const abono = Number(prompt("Saldo actual: $" + saldoActual + ". ¿Cuánto abona el cliente?"));
  if (!abono || abono <= 0) return;
  await enviarConRespaldoOffline({ accion: "fiado_abono", fila: fila, abono: abono }, null);
  await cargarDatos();
}

function renderizarFaltantes() {
  const faltantes = catalogoCompleto.filter(p => Number(p.Existencia) <= Number(p.Stock_Minimo));
  document.getElementById("cntFaltantes").textContent = faltantes.length + " prod.";
  const div = document.getElementById("listaFaltantes");
  if (faltantes.length === 0) {
    div.innerHTML = "<div style='color:#64748b;font-size:0.84rem;'>Todo tu inventario está bien surtido.</div>";
    return;
  }
  div.innerHTML = faltantes.map(p => "<div class='cart-item'><span>⚠️ " + p.Producto + "</span><span>Quedan: <strong>" + p.Existencia + "</strong></span></div>").join("");
}

function enviarPedidoWhatsApp() {
  const faltantes = catalogoCompleto.filter(p => Number(p.Existencia) <= Number(p.Stock_Minimo));
  if (faltantes.length === 0) return alert("No tienes productos en stock bajo.");
  const lineas = faltantes.map(p => "- " + p.Producto + " (tengo " + p.Existencia + " pzas)").join("\n");
  const texto = encodeURIComponent("Hola, buen día. Te paso mi pedido de resurtido para la tienda:\n\n" + lineas + "\n\n¡Muchas gracias!");
  const tel = document.getElementById("telProveedor").value.trim();
  const baseWa = "https" + "://wa.me/";
  window.open(tel ? baseWa + "52" + tel + "?text=" + texto : baseWa + "?text=" + texto, "_blank");
}

async function guardarNuevoProducto() {
  const id_producto = document.getElementById("newId").value.trim();
  const producto = document.getElementById("newNombre").value.trim();
  const precio_unitario = Number(document.getElementById("newPrecio").value);
  const costo_compra = Number(document.getElementById("newCosto").value);
  const existencia = Number(document.getElementById("newStock").value);
  const stock_minimo = Number(document.getElementById("newMin").value);
  const negocio = document.getElementById("newNegocio").value.trim();

  if (!id_producto || !producto || precio_unitario <= 0) return alert("Completa código, nombre y precio.");

  const btn = document.getElementById("btnGuardarNuevo");
  btn.disabled = true;
  await enviarConRespaldoOffline({
    accion: "nuevo", id_producto: id_producto, negocio: negocio, producto: producto,
    existencia: existencia, stock_minimo: stock_minimo, precio_unitario: precio_unitario, costo_compra: costo_compra
  }, null);
  mostrarEstado("estadoNuevo", "ok", "¡Producto " + producto + " guardado!");
  document.getElementById("newId").value = "";
  document.getElementById("newNombre").value = "";
  document.getElementById("newPrecio").value = "";
  document.getElementById("newCosto").value = "";
  document.getElementById("newStock").value = "";
  btn.disabled = false;
  await cargarDatos();
}

async function enviarConRespaldoOffline(payload, mensajeOk) {
  try {
    await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    if (mensajeOk) mostrarEstado("estadoMov", "ok", mensajeOk);
  } catch (e) {
    const cola = JSON.parse(localStorage.getItem("fluu_cola_" + TIENDA_ID) || "[]");
    cola.push(payload);
    localStorage.setItem("fluu_cola_" + TIENDA_ID, JSON.stringify(cola));
    actualizarBotonOffline();
    if (mensajeOk) mostrarEstado("estadoMov", "ok", "Guardado sin internet (se subirá al volver la red).");
  }
}

function actualizarBotonOffline() {
  const cola = JSON.parse(localStorage.getItem("fluu_cola_" + TIENDA_ID) || "[]");
  const btn = document.getElementById("btnSync");
  document.getElementById("cntOffline").textContent = cola.length;
  btn.style.display = cola.length > 0 ? "block" : "none";
}

async function sincronizarOffline() {
  const cola = JSON.parse(localStorage.getItem("fluu_cola_" + TIENDA_ID) || "[]");
  if (cola.length === 0) return;
  for (const item of cola) {
    await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(item)
    });
  }
  localStorage.removeItem("fluu_cola_" + TIENDA_ID);
  actualizarBotonOffline();
  mostrarEstado("estadoMov", "ok", "¡Ventas offline sincronizadas con la nube!");
  await cargarDatos();
}

function mostrarEstado(id, tipo, texto) {
  const el = document.getElementById(id);
  el.className = "estado " + tipo;
  el.textContent = texto;
  el.style.display = "block";
}

function actualizarEstadoRed() {
  const badge = document.getElementById("badgeRed");
  if (navigator.onLine) {
    badge.className = "badge";
    badge.textContent = "FLUU • EN LÍNEA V4.0";
    sincronizarOffline();
  } else {
    badge.className = "badge offline";
    badge.textContent = "FLUU • MODO OFFLINE";
  }
  actualizarBotonOffline();
}

window.addEventListener("online", actualizarEstadoRed);
window.addEventListener("offline", actualizarEstadoRed);
async function editarProductoSeleccionado() {
  const select = document.getElementById("producto");
  const id = select.value;
  const prod = catalogoCompleto.find(p => String(p.ID_Producto) === String(id));
  if (!prod) return;

  const nuevoPrecio = prompt("Precio de VENTA para " + prod.Producto + " ($ MXN):", prod.Precio_Unitario);
  if (nuevoPrecio === null) return;
  const nuevoCosto = prompt("Costo de COMPRA (lo que te costó a ti) ($ MXN):", prod.Costo_Compra || 0);
  if (nuevoCosto === null) return;
  const nuevoStock = prompt("Existencia física real en anaquel para " + prod.Producto + ":", prod.Existencia);
  if (nuevoStock === null) return;

  await enviarConRespaldoOffline({
    accion: "editar_producto",
    id_producto: id,
    precio_unitario: Number(nuevoPrecio),
    costo_compra: Number(nuevoCosto),
    existencia: Number(nuevoStock)
  }, null);
  mostrarEstado("estadoMov", "ok", "Precio, costo y stock actualizados.");
  await cargarDatos();
}

async function pedirConsejoIA() {
  const btn = document.getElementById("btnIA");
  const caja = document.getElementById("cajaIA");
  btn.disabled = true;
  btn.textContent = "🧠 Analizando tus números...";
  caja.style.display = "none";

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ accion: "analizar_ia" })
    });
    const data = await res.json();
    caja.textContent = data.ok ? data.consejo : (data.error || "No se pudo generar el análisis.");
    caja.style.display = "block";
  } catch (e) {
    caja.textContent = "Error al conectar con el analista de IA.";
    caja.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.textContent = "🧠 Analizar Negocio con IA";
  }
}
function cargarAtajos() {
  const guardados = JSON.parse(localStorage.getItem("fluu_atajos_" + TIENDA_ID) || "null");
  const atajos = guardados || [
    { nombre: "Tortillas 1kg", monto: 22 },
    { nombre: "Pan / Bolillo", monto: 5 },
    { nombre: "Bolsa Hielo", monto: 25 }
  ];
  const grid = document.getElementById("gridAtajos");
  if (!grid) return;
  grid.innerHTML = atajos.map(a =>
    "<button type='button' class='quick-btn' onclick=\"ventaRapida('" + a.nombre + "', " + a.monto + ")\">⚡ " + a.nombre + " $" + a.monto + "</button>"
  ).join("") + "<button type='button' class='quick-btn' onclick='ventaRapidaManual()'>⚖️ Granel $</button>";
}

function configurarAtajos() {
  const nuevos = [];
  for (let i = 1; i <= 3; i++) {
    const nombre = prompt("Nombre del Atajo #" + i + " (ej. Copia B/N, Corte, Tortillas):");
    if (!nombre) return;
    const monto = Number(prompt("Precio en pesos ($ MXN) para " + nombre + ":"));
    if (monto <= 0) return;
    nuevos.push({ nombre: nombre.trim(), monto: monto });
  }
  localStorage.setItem("fluu_atajos_" + TIENDA_ID, JSON.stringify(nuevos));
  cargarAtajos();
}

async function verCorteDiario() {
  const btn = document.getElementById("btnCorte");
  const caja = document.getElementById("cajaCorte");
  btn.disabled = true;
  btn.textContent = "📊 Calculando corte de hoy...";
  caja.style.display = "none";

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ accion: "corte_diario" })
    });
    const data = await res.json();
    if (data.ok) {
      caja.innerHTML =
        "<strong>📅 Resumen Financiero de Hoy:</strong><br>" +
        "💵 Ventas en caja: <strong style='color:#38bdf8;'>$" + data.ventas_hoy.toFixed(2) + " MXN</strong> (" + data.movimientos_hoy + " mov.)<br>" +
        "📈 Ganancia neta libre: <strong style='color:#34d399;'>$" + data.ganancia_hoy.toFixed(2) + " MXN</strong><br>" +
        "📋 Fiado otorgado hoy: <strong style='color:#fb7185;'>$" + data.fiados_hoy.toFixed(2) + " MXN</strong>";
    } else {
      caja.textContent = "No se pudo obtener el corte diario.";
    }
    caja.style.display = "block";
  } catch (e) {
    caja.textContent = "Error al conectar para el corte diario.";
    caja.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.textContent = "📊 Ver Corte de Caja de Hoy";
  }
}

renderizarCarrito();
verificarSesion();
