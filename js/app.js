// ==========================================
// CONFIGURACIÓN DE CONEXIÓN (APPS SCRIPT)
// ==========================================
const API_URL = "https://script.google.com/macros/s/AKfycbzddj6uWybh3P58WhtIYexUrG_MfySPvlwPMzgUNvN4T70LNlsNVvBsRfOGJ4H7BxlR/exec";

let appState = {
  config: {
    nombre_barberia: "Navaja & Estilo",
    max_dias_adelante: 14,
    intervalo_default_min: 30,
    whatsapp_principal: "50495166590",
    moneda: "L."
  },
  servicios: [],
  barberos: [],
  bloqueos: [],
  reservas: []
};

let horaSeleccionada = null;

// ==========================================
// ELEMENTOS DEL DOM
// ==========================================
const serviciosContainer = document.getElementById("servicios");
const barberosContainer = document.getElementById("barberos");
const fechaInput = document.getElementById("fecha");
const nombreInput = document.getElementById("nombre");
const telefonoInput = document.getElementById("telefono");
const slotsGrid = document.getElementById("slots-grid");
const slotsStatus = document.getElementById("slots-status");
const btnConfirmar = document.getElementById("btn-confirmar");

const resServicio = document.getElementById("res-servicio");
const resBarbero = document.getElementById("res-barbero");
const resFecha = document.getElementById("res-fecha");
const resHora = document.getElementById("res-hora");
const resDuracion = document.getElementById("res-duracion");
const resPrecio = document.getElementById("res-precio");

// ==========================================
// UTILIDADES DE FECHA, HORA Y TEXTO
// ==========================================
function limpiarTelefono(tel) {
  return String(tel || "").replace(/\D/g, "");
}

function getOffsetDateISO(diasOffset) {
  const d = new Date();
  d.setDate(d.getDate() + Number(diasOffset || 0));
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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
  const str = String(valor).trim();
  const match = str.match(/(\d{1,2}):(\d{2})/);
  if (!match) return "";
  return `${String(Number(match[1])).padStart(2, "0")}:${match[2]}`;
}

function horaAMinutos(hhmm) {
  const limpia = normalizarHoraHHMM(hhmm);
  if (!limpia) return 0;
  const [h, m] = limpia.split(":").map(Number);
  return h * 60 + m;
}

function minutosAHora(mins) {
  const h = String(Math.floor(mins / 60)).padStart(2, "0");
  const m = String(mins % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function formato12Horas(hhmm) {
  const limpia = normalizarHoraHHMM(hhmm);
  if (!limpia) return "--";
  const [h, m] = limpia.split(":").map(Number);
  const sufijo = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${sufijo}`;
}

function getDiaSemanaLocal(fechaISO) {
  const [y, m, d] = fechaISO.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

function parsearDiasLaborales(diasRaw) {
  if (Array.isArray(diasRaw)) return diasRaw.map(Number);
  return String(diasRaw || "1,2,3,4,5,6")
    .split(",")
    .map(x => Number(x.trim()))
    .filter(n => !Number.isNaN(n));
}

// ==========================================
// RENDERIZADO DE SERVICIOS Y BARBEROS
// ==========================================
function renderServicios() {
  serviciosContainer.innerHTML = "";
  appState.servicios.forEach((srv, idx) => {
    const id = srv.id_servicio || `SRV-${idx + 1}`;
    const nombre = srv.nombre || "Servicio";
    const duracion = Number(srv.duracion_min || 30);
    const precio = Number(srv.precio || 0);

    const label = document.createElement("label");
    label.className = "option-card";
    label.innerHTML = `
      <input type="radio" name="servicio" value="${nombre}" data-id="${id}" data-duracion="${duracion}" data-precio="${precio}" ${idx === 0 ? "checked" : ""} />
      <div class="option-body">
        <span class="option-title">${nombre}</span>
        <span class="option-meta">${duracion} min • ${appState.config.moneda} ${precio}</span>
      </div>
    `;
    label.querySelector("input").addEventListener("change", renderizarHorarios);
    serviciosContainer.appendChild(label);
  });
}

function renderBarberos() {
  barberosContainer.innerHTML = `
    <label class="barber-card">
      <input type="radio" name="barbero" value="ANY" data-nombre="Cualquiera disponible" checked />
      <div class="barber-avatar">★</div>
      <div class="barber-info">
        <strong>Cualquiera disponible</strong>
        <span>Primera hora libre</span>
      </div>
    </label>
  `;
  barberosContainer.querySelector("input").addEventListener("change", renderizarHorarios);

  appState.barberos.forEach((barb) => {
    const id = barb.id_barbero;
    const nombre = barb.nombre || "Barbero";
    const ini = formato12Horas(barb.hora_inicio);
    const fin = formato12Horas(barb.hora_fin);
    const inicial = nombre.charAt(0).toUpperCase() || "B";

    const label = document.createElement("label");
    label.className = "barber-card";
    label.innerHTML = `
      <input type="radio" name="barbero" value="${id}" data-nombre="${nombre}" />
      <div class="barber-avatar">${inicial}</div>
      <div class="barber-info">
        <strong>${nombre}</strong>
        <span>${ini} – ${fin}</span>
      </div>
    `;
    label.querySelector("input").addEventListener("change", renderizarHorarios);
    barberosContainer.appendChild(label);
  });
}

// ==========================================
// OBTENER SELECCIÓN ACTUAL
// ==========================================
function getServicioSeleccionado() {
  const checked = document.querySelector('input[name="servicio"]:checked');
  if (!checked) return { id: "", nombre: "--", duracion: 30, precio: 0 };
  return {
    id: checked.dataset.id || "",
    nombre: checked.value,
    duracion: Number(checked.dataset.duracion || 30),
    precio: Number(checked.dataset.precio || 0)
  };
}

function getBarberoSeleccionado() {
  const checked = document.querySelector('input[name="barbero"]:checked');
  if (!checked) return { id: "ANY", nombre: "Cualquiera disponible" };
  return {
    id: checked.value,
    nombre: checked.dataset.nombre
  };
}

// ==========================================
// CÁLCULO DE DISPONIBILIDAD
// ==========================================
function hayChoqueEnTramo(inicioSlot, finSlot, inicioOcupado, finOcupado) {
  return inicioSlot < finOcupado && finSlot > inicioOcupado;
}

function generarSlotsBarbero(barbero, fechaISO, duracionServicio) {
  const diasLaborales = parsearDiasLaborales(barbero.dias_laborales);
  const diaSemana = getDiaSemanaLocal(fechaISO);
  if (!diasLaborales.includes(diaSemana)) return [];

  const inicioMin = horaAMinutos(barbero.hora_inicio || "08:00");
  const finMin = horaAMinutos(barbero.hora_fin || "18:00");
  const intervalo = Number(appState.config.intervalo_default_min || 30);

  // Rangos bloqueados en pestaña Bloqueos
  const bloqueosDia = appState.bloqueos
    .filter(blq => {
      const mismaFecha = normalizarFechaISO(blq.fecha) === fechaISO;
      const aplicaBarbero = String(blq.id_barbero).toUpperCase() === "ALL" || String(blq.id_barbero) === String(barbero.id_barbero);
      return mismaFecha && aplicaBarbero;
    })
    .map(blq => {
      const bIni = blq.hora_inicio ? horaAMinutos(blq.hora_inicio) : 0;
      const bFin = blq.hora_fin ? horaAMinutos(blq.hora_fin) : 24 * 60;
      return { ini: bIni, fin: bFin };
    });

  // Rangos ocupados en pestaña Reservas
  const ocupadasDia = appState.reservas
    .filter(res => normalizarFechaISO(res.fecha) === fechaISO && String(res.id_barbero) === String(barbero.id_barbero))
    .map(res => {
      const rIni = horaAMinutos(res.hora_inicio);
      const rFin = res.hora_fin ? horaAMinutos(res.hora_fin) : (rIni + Number(res.duracion_min || intervalo));
      return { ini: rIni, fin: rFin };
    });

  const slots = [];
  for (let t = inicioMin; t + duracionServicio <= finMin; t += intervalo) {
    const finSlot = t + duracionServicio;
    const chocaBloqueo = bloqueosDia.some(b => hayChoqueEnTramo(t, finSlot, b.ini, b.fin));
    const chocaReserva = ocupadasDia.some(r => hayChoqueEnTramo(t, finSlot, r.ini, r.fin));

    if (!chocaBloqueo && !chocaReserva) {
      slots.push(minutosAHora(t));
    }
  }
  return slots;
}

function renderizarHorarios() {
  const servicio = getServicioSeleccionado();
  const barberoSel = getBarberoSeleccionado();
  const fechaISO = fechaInput.value;

  slotsGrid.innerHTML = "";
  horaSeleccionada = null;
  actualizarResumen();

  if (!fechaISO) {
    slotsStatus.textContent = "Selecciona una fecha para ver horarios.";
    return;
  }

  let horasDisponibles = [];
  if (barberoSel.id === "ANY") {
    const setHoras = new Set();
    appState.barberos.forEach((b) => {
      generarSlotsBarbero(b, fechaISO, servicio.duracion).forEach((h) => setHoras.add(h));
    });
    horasDisponibles = Array.from(setHoras).sort();
  } else {
    const barbero = appState.barberos.find(b => String(b.id_barbero) === String(barberoSel.id));
    horasDisponibles = barbero ? generarSlotsBarbero(barbero, fechaISO, servicio.duracion) : [];
  }

  if (horasDisponibles.length === 0) {
    slotsStatus.textContent = "No hay horarios disponibles para esta selección.";
    return;
  }

  slotsStatus.textContent = `Horarios disponibles (${horasDisponibles.length})`;

  horasDisponibles.forEach((hhmm) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "slot-btn";
    btn.textContent = formato12Horas(hhmm);
    btn.dataset.hora = hhmm;

    btn.addEventListener("click", () => {
      document.querySelectorAll(".slot-btn").forEach((el) => el.classList.remove("is-selected"));
      btn.classList.add("is-selected");
      horaSeleccionada = hhmm;
      actualizarResumen();
    });

    slotsGrid.appendChild(btn);
  });
}

// ==========================================
// RESUMEN Y GUARDADO + WHATSAPP
// ==========================================
function actualizarResumen() {
  const servicio = getServicioSeleccionado();
  const barbero = getBarberoSeleccionado();
  const moneda = appState.config.moneda || "L.";

  resServicio.textContent = servicio.nombre;
  resBarbero.textContent = barbero.nombre;
  resFecha.textContent = fechaInput.value || "--";
  resHora.textContent = horaSeleccionada ? formato12Horas(horaSeleccionada) : "--";
  resDuracion.textContent = `${servicio.duracion} min`;
  resPrecio.textContent = `${moneda} ${servicio.precio}`;
}

function resolverBarberoAsignado(barberoSel, fechaISO, duracionServicio) {
  if (barberoSel.id !== "ANY") {
    const b = appState.barberos.find(x => String(x.id_barbero) === String(barberoSel.id));
    return {
      id: b ? b.id_barbero : barberoSel.id,
      nombre: b ? b.nombre : barberoSel.nombre,
      whatsapp: limpiarTelefono(b && b.whatsapp) || limpiarTelefono(appState.config.whatsapp_principal)
    };
  }

  // Si eligió "Cualquiera disponible", asigna el primer barbero con ese horario libre
  for (const b of appState.barberos) {
    const libres = generarSlotsBarbero(b, fechaISO, duracionServicio);
    if (libres.includes(horaSeleccionada)) {
      return {
        id: b.id_barbero,
        nombre: b.nombre,
        whatsapp: limpiarTelefono(b.whatsapp) || limpiarTelefono(appState.config.whatsapp_principal)
      };
    }
  }

  return {
    id: "ANY",
    nombre: "Por asignar",
    whatsapp: limpiarTelefono(appState.config.whatsapp_principal)
  };
}

async function confirmarCita() {
  const servicio = getServicioSeleccionado();
  const barberoSel = getBarberoSeleccionado();
  const fecha = fechaInput.value;
  const nombre = nombreInput.value.trim();
  const telefono = telefonoInput.value.trim();

  if (!fecha || !horaSeleccionada) {
    alert("Por favor selecciona una fecha y un horario disponible.");
    return;
  }
  if (!nombre || !telefono) {
    alert("Por favor ingresa tu nombre y número de WhatsApp.");
    return;
  }

  const asignado = resolverBarberoAsignado(barberoSel, fecha, servicio.duracion);
  const inicioMin = horaAMinutos(horaSeleccionada);
  const horaFin = minutosAHora(inicioMin + servicio.duracion);
  const moneda = appState.config.moneda || "L.";

  btnConfirmar.disabled = true;
  btnConfirmar.textContent = "Guardando cita...";

  try {
    const payload = {
      action: "crearReserva",
      fecha,
      hora_inicio: horaSeleccionada,
      hora_fin: horaFin,
      id_barbero: asignado.id,
      nombre_barbero: asignado.nombre,
      id_servicio: servicio.id,
      nombre_servicio: servicio.nombre,
      duracion_min: servicio.duracion,
      precio: servicio.precio,
      cliente_nombre: nombre,
      cliente_telefono: telefono
    };

    const resp = await fetch(API_URL, {
      method: "POST",
      body: JSON.stringify(payload)
    });
    const data = await resp.json();

    if (!data.ok) {
      throw new Error(data.error || "No se pudo guardar la reserva.");
    }

    // Agrega localmente para bloquear el hueco al instante y refresca
    appState.reservas.push({
      fecha,
      hora_inicio: horaSeleccionada,
      hora_fin: horaFin,
      id_barbero: asignado.id,
      duracion_min: servicio.duracion,
      estado: "Pendiente"
    });
    renderizarHorarios();

    const nombreBarberia = appState.config.nombre_barberia || "Barbería";
    const mensaje = [
      `Hola, quiero agendar una cita en *${nombreBarberia}* (Código: *${data.id_reserva}*):`,
      `• *Cliente:* ${nombre}`,
      `• *WhatsApp:* ${telefono}`,
      `• *Servicio:* ${servicio.nombre} (${servicio.duracion} min)`,
      `• *Barbero:* ${asignado.nombre}`,
      `• *Fecha:* ${fecha}`,
      `• *Hora:* ${formato12Horas(horaSeleccionada)}`,
      `• *Total estimado:* ${moneda} ${servicio.precio}`
    ].join("\n");

    const urlWa = `https://wa.me/${asignado.whatsapp}?text=${encodeURIComponent(mensaje)}`;
    window.open(urlWa, "_blank", "noopener,noreferrer");
  } catch (err) {
    alert("Error al registrar la cita: " + err.message);
  } finally {
    btnConfirmar.disabled = false;
    btnConfirmar.textContent = "Confirmar por WhatsApp";
  }
}

// ==========================================
// CARGA INICIAL DESDE GOOGLE SHEETS
// ==========================================
async function cargarDatosIniciales() {
  slotsStatus.textContent = "Cargando servicios y horarios...";
  try {
    const resp = await fetch(`${API_URL}?action=bootstrap`);
    const data = await resp.json();
    if (!data.ok) throw new Error(data.error || "Error al cargar datos");

    appState.config = { ...appState.config, ...(data.config || {}) };
    appState.servicios = data.servicios || [];
    appState.barberos = data.barberos || [];
    appState.bloqueos = data.bloqueos || [];
    appState.reservas = data.reservas || [];

    const maxDias = Number(appState.config.max_dias_adelante || 14);
    const hoy = getOffsetDateISO(0);
    fechaInput.min = hoy;
    fechaInput.max = getOffsetDateISO(maxDias);
    if (!fechaInput.value) fechaInput.value = hoy;

    renderServicios();
    renderBarberos();
    renderizarHorarios();
  } catch (err) {
    slotsStatus.textContent = "No se pudieron cargar los datos del servidor.";
    console.error(err);
  }
}

fechaInput.addEventListener("change", renderizarHorarios);
btnConfirmar.addEventListener("click", confirmarCita);

cargarDatosIniciales();