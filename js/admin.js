const API_URL = "https://script.google.com/macros/s/AKfycbzddj6uWybh3P58WhtIYexUrG_MfySPvlwPMzgUNvN4T70LNlsNVvBsRfOGJ4H7BxlR/exec";


function setButtonLoading(btn, isLoading, loadingText = "Guardando...") {
  if (!btn) return;
  if (isLoading) {
    if (!btn.dataset.originalText) {
      btn.dataset.originalText = btn.textContent;
    }
    btn.disabled = true;
    btn.classList.add("is-loading");
    btn.textContent = loadingText;
  } else {
    btn.disabled = false;
    btn.classList.remove("is-loading");
    if (btn.dataset.originalText) {
      btn.textContent = btn.dataset.originalText;
      delete btn.dataset.originalText;
    }
  }
}


let adminState = {
  config: { moneda: "L." },
  barberos: [],
  servicios: [],
  bloqueos: [],
  reservas: []
};

let sesion = null;

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function normalizarFechaISO(valor) {
  if (!valor) return "";
  const str = String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function normalizarHoraHHMM(valor) {
  if (!valor) return "";
  const match = String(valor).trim().match(/(\d{1,2}):(\d{2})/);
  if (!match) return "";
  return `${String(Number(match[1])).padStart(2, "0")}:${match[2]}`;
}

function isTrue(val) {
  return val === true || String(val).trim().toUpperCase() === "TRUE";
}

function limpiarTelefono(tel) {
  return String(tel || "").replace(/\D/g, "");
}

async function apiPost(payload) {
  const resp = await fetch(API_URL, {
    method: "POST",
    body: JSON.stringify(payload)
  });
  const data = await resp.json();
  if (!data.ok) throw new Error(data.error || "Error en la operación");
  return data;
}

// ==========================================
// LOGIN Y CARGA DESDE GOOGLE SHEETS
// ==========================================
const loginSection = document.getElementById("login-section");
const panelSection = document.getElementById("panel-section");
const loginForm = document.getElementById("login-form");
const btnLogout = document.getElementById("btn-logout");

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const u = document.getElementById("login-user").value.trim().toLowerCase();
  const p = document.getElementById("login-pin").value.trim();
  const btn = loginForm.querySelector("button[type='submit']");

  btn.disabled = true;
  btn.textContent = "Verificando...";

  try {
    const data = await apiPost({ action: "login", usuario: u, pin: p });
    sesion = data.sesion;
    await cargarDatosAdmin();
    iniciarPanel();
  } catch (err) {
    alert("Acceso denegado: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
});

btnLogout.addEventListener("click", () => {
  sesion = null;
  panelSection.style.display = "none";
  loginSection.style.display = "block";
  btnLogout.style.display = "none";
  loginForm.reset();
});

async function cargarDatosAdmin() {
  const resp = await fetch(`${API_URL}?action=adminData`);
  const data = await resp.json();
  if (!data.ok) throw new Error(data.error || "No se pudieron cargar los datos");

  adminState.config = { ...adminState.config, ...(data.config || {}) };
  adminState.barberos = data.barberos || [];
  adminState.servicios = data.servicios || [];
  adminState.bloqueos = data.bloqueos || [];
  adminState.reservas = data.reservas || [];
}

function iniciarPanel() {
  loginSection.style.display = "none";
  panelSection.style.display = "block";
  btnLogout.style.display = "inline-block";

  const esAdmin = sesion.rol === "admin";
  document.querySelectorAll(".admin-only").forEach((el) => {
    el.style.display = esAdmin ? "" : "none";
  });

  document.getElementById("panel-title").textContent = esAdmin ? "Panel del Dueño" : `Agenda de ${sesion.nombre}`;
  document.getElementById("panel-subtitle").textContent = esAdmin
    ? "Control total: barberos, servicios, bloqueos y citas"
    : "Solo tus citas asignadas y recordatorios";

  document.getElementById("filtro-fecha").value = hoyISO();
  document.getElementById("blq-fecha").value = hoyISO();

  poblarSelectsBarberos();
  activarTab("citas");
  renderTodo();
}

// ==========================================
// PESTAÑAS
// ==========================================
function activarTab(nombreTab) {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.tab === nombreTab);
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("is-active", panel.id === `tab-${nombreTab}`);
  });
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => activarTab(btn.dataset.tab));
});

// ==========================================
// CITAS Y RECORDATORIOS
// ==========================================
function getCitasVisibles() {
  const fechaFiltro = document.getElementById("filtro-fecha").value;
  const barberoFiltro = document.getElementById("filtro-barbero").value;

  return adminState.reservas.filter((r) => {
    if (fechaFiltro && normalizarFechaISO(r.fecha) !== fechaFiltro) return false;
    if (sesion.rol === "barbero") {
      return String(r.id_barbero) === String(sesion.barberoId);
    }
    if (barberoFiltro && barberoFiltro !== "ALL") {
      return String(r.id_barbero) === String(barberoFiltro);
    }
    return true;
  });
}

function renderCitas() {
  const visibles = getCitasVisibles();
  const tbody = document.getElementById("citas-tbody");
  const statsRow = document.getElementById("stats-row");

  statsRow.innerHTML = `<div class="stat-pill">Citas en vista: <strong>${visibles.length}</strong></div>`;
  tbody.innerHTML = "";

  if (visibles.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6">No hay citas para el filtro seleccionado.</td></tr>`;
    return;
  }

  visibles.forEach((r) => {
    const hora = normalizarHoraHHMM(r.hora_inicio) || r.hora_inicio;
    const msg = encodeURIComponent(
      `Hola ${r.cliente_nombre}, te recordamos tu cita de *${r.nombre_servicio}* a las *${hora}* con *${r.nombre_barbero}* en *${adminState.config.nombre_barberia || "Barbería"}*.`
    );
    const waUrl = `https://wa.me/${limpiarTelefono(r.cliente_telefono)}?text=${msg}`;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${hora}</strong></td>
      <td>${r.cliente_nombre || ""}</td>
      <td>${r.nombre_servicio || ""}</td>
      <td>${r.nombre_barbero || ""}</td>
      <td><span class="badge-status">${r.estado || "Pendiente"}</span></td>
      <td>
        <a class="btn-mini" href="${waUrl}" target="_blank" rel="noopener noreferrer">Recordar WA</a>
        <button type="button" class="btn-mini" onclick="cambiarEstadoCita('${r.id_reserva}', 'Completada')">Completar</button>
        <button type="button" class="btn-mini" onclick="cambiarEstadoCita('${r.id_reserva}', 'No asistió')">No asistió</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

async function cambiarEstadoCita(idReserva, nuevoEstado) {
  try {
    await apiPost({ action: "actualizarEstadoCita", id_reserva: idReserva, estado: nuevoEstado });
    const cita = adminState.reservas.find(x => String(x.id_reserva) === String(idReserva));
    if (cita) cita.estado = nuevoEstado;
    renderCitas();
  } catch (err) {
    alert("Error al actualizar cita: " + err.message);
  }
}

document.getElementById("filtro-fecha").addEventListener("change", renderCitas);
document.getElementById("filtro-barbero").addEventListener("change", renderCitas);

// ==========================================
// BARBEROS, SERVICIOS Y BLOQUEOS (ADMIN)
// ==========================================
function poblarSelectsBarberos() {
  const filtroBarb = document.getElementById("filtro-barbero");
  const blqBarb = document.getElementById("blq-barbero");

  filtroBarb.innerHTML = `<option value="ALL">Todos</option>`;
  blqBarb.innerHTML = `<option value="ALL">Toda la barbería</option>`;

  adminState.barberos.forEach((b) => {
    filtroBarb.innerHTML += `<option value="${b.id_barbero}">${b.nombre}</option>`;
    blqBarb.innerHTML += `<option value="${b.id_barbero}">${b.nombre}</option>`;
  });
}

document.getElementById("form-barbero").addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');

  const payload = {
    action: "guardarBarbero",
    nombre: document.getElementById("barb-nombre").value.trim(),
    especialidad: document.getElementById("barb-esp").value.trim(),
    whatsapp: limpiarTelefono(document.getElementById("barb-wa").value),
    dias_laborales: document.getElementById("barb-dias").value.trim(),
    hora_inicio: document.getElementById("barb-ini").value,
    hora_fin: document.getElementById("barb-fin").value
  };

  setButtonLoading(submitBtn, true, "Guardando...");

  try {
    await apiPost(payload);
    await cargarDatosAdmin();
    e.target.reset();
    document.getElementById("barb-dias").value = "1,2,3,4,5,6";
    document.getElementById("barb-ini").value = "09:00";
    document.getElementById("barb-fin").value = "18:00";
    poblarSelectsBarberos();
    renderBarberos();
  } catch (err) {
    alert("Error al guardar barbero: " + err.message);
  } finally {
    setButtonLoading(submitBtn, false);
  }
});

async function toggleBarbero(idBarbero, estadoActual) {
  try {
    await apiPost({ action: "toggleBarbero", id_barbero: idBarbero, activo: !estadoActual });
    await cargarDatosAdmin();
    renderBarberos();
  } catch (err) {
    alert("Error al cambiar estado del barbero: " + err.message);
  }
}

function renderBarberos() {
  const tbody = document.getElementById("barberos-tbody");
  tbody.innerHTML = "";
  adminState.barberos.forEach((b) => {
    const activo = isTrue(b.activo);
    const ini = normalizarHoraHHMM(b.hora_inicio) || b.hora_inicio;
    const fin = normalizarHoraHHMM(b.hora_fin) || b.hora_fin;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${b.nombre}</strong></td>
      <td>${ini} - ${fin}</td>
      <td>${b.dias_laborales}</td>
      <td>${activo ? "Activo" : "Inactivo"}</td>
      <td>
        <button type="button" class="btn-mini" onclick="toggleBarbero('${b.id_barbero}', ${activo})">
          ${activo ? "Desactivar" : "Activar"}
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

document.getElementById("form-servicio").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    action: "guardarServicio",
    nombre: document.getElementById("srv-nombre").value.trim(),
    duracion_min: Number(document.getElementById("srv-dur").value),
    precio: Number(document.getElementById("srv-precio").value)
  };

  try {
    await apiPost(payload);
    await cargarDatosAdmin();
    e.target.reset();
    renderServicios();
  } catch (err) {
    alert("Error al guardar servicio: " + err.message);
  }
});

async function toggleServicio(idServicio, estadoActual) {
  try {
    await apiPost({ action: "toggleServicio", id_servicio: idServicio, activo: !estadoActual });
    await cargarDatosAdmin();
    renderServicios();
  } catch (err) {
    alert("Error al cambiar estado del servicio: " + err.message);
  }
}

function renderServicios() {
  const tbody = document.getElementById("servicios-tbody");
  tbody.innerHTML = "";
  const moneda = adminState.config.moneda || "L.";

  adminState.servicios.forEach((s) => {
    const activo = isTrue(s.activo);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${s.nombre}</strong></td>
      <td>${s.duracion_min} min</td>
      <td>${moneda} ${s.precio}</td>
      <td>${activo ? "Activo" : "Inactivo"}</td>
      <td>
        <button type="button" class="btn-mini" onclick="toggleServicio('${s.id_servicio}', ${activo})">
          ${activo ? "Ocultar" : "Activar"}
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

document.getElementById("form-bloqueo").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    action: "guardarBloqueo",
    id_barbero: document.getElementById("blq-barbero").value,
    fecha: document.getElementById("blq-fecha").value,
    motivo: document.getElementById("blq-motivo").value.trim()
  };

  try {
    await apiPost(payload);
    await cargarDatosAdmin();
    e.target.reset();
    document.getElementById("blq-fecha").value = hoyISO();
    renderBloqueos();
  } catch (err) {
    alert("Error al guardar bloqueo: " + err.message);
  }
});

async function eliminarBloqueo(idBloqueo) {
  try {
    await apiPost({ action: "eliminarBloqueo", id_bloqueo: idBloqueo });
    await cargarDatosAdmin();
    renderBloqueos();
  } catch (err) {
    alert("Error al quitar bloqueo: " + err.message);
  }
}

function renderBloqueos() {
  const tbody = document.getElementById("bloqueos-tbody");
  tbody.innerHTML = "";
  if (adminState.bloqueos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4">Sin bloqueos registrados.</td></tr>`;
    return;
  }

  adminState.bloqueos.forEach((blq) => {
    const barb = adminState.barberos.find(b => String(b.id_barbero) === String(blq.id_barbero));
    const nombreBarb = blq.id_barbero === "ALL" ? "Toda la barbería" : (barb ? barb.nombre : blq.id_barbero);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${normalizarFechaISO(blq.fecha)}</td>
      <td>${nombreBarb}</td>
      <td>${blq.motivo || ""}</td>
      <td><button type="button" class="btn-mini" onclick="eliminarBloqueo('${blq.id_bloqueo}')">Quitar</button></td>
    `;
    tbody.appendChild(tr);
  });
}

function renderTodo() {
  renderCitas();
  if (sesion.rol === "admin") {
    renderBarberos();
    renderServicios();
    renderBloqueos();
  }
}