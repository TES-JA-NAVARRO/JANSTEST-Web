"use strict";
/* JANSTEST Oposiciones SAS — versión web estática (GitHub Pages).
   Cuentas e historial SOLO en este dispositivo (localStorage), sin servidor. */

const CATEGORIAS = [
  { id: "administrativo", nombre: "Administrativo/a", emoji: "🗂️", temas: 48 },
  { id: "auxiliar-administrativo", nombre: "Auxiliar Administrativo/a", emoji: "🗄️", temas: 29 },
  { id: "celador", nombre: "Celador/a", emoji: "🛏️", temas: 19 },
  { id: "celador-conductor", nombre: "Celador/a-Conductor/a", emoji: "🚑", temas: 29 },
  { id: "enfermeria", nombre: "Enfermería", emoji: "🩺", temas: 79 },
  { id: "tcae", nombre: "TCAE", emoji: "💙", temas: 29 },
];
const APK_URL = "https://github.com/TES-JA-NAVARRO/JANSTEST/releases/latest/download/JANSTEST-Oposiciones-SAS.apk";
const K_USERS = "janstest_users_v1";
const K_SESSION = "janstest_session_v1";
const K_DATA = "janstest_data_v1";
const SESION_MS = 30 * 24 * 60 * 60 * 1000;

const app = document.getElementById("app");
const userBar = document.getElementById("userBar");
let usuario = null;          // usuario en sesión
let categoria = null;        // id de categoría actual
let datos = null;            // datos de la categoría cargada
const cacheDatos = {};
let quiz = null;             // test en curso
let temporizador = null;

const esAndroid = /Android/i.test(navigator.userAgent || "");
const esIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || "") ||
  (/Macintosh/i.test(navigator.userAgent || "") && navigator.maxTouchPoints > 1);

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function leer(clave, defecto) {
  try { const v = localStorage.getItem(clave); return v ? JSON.parse(v) : defecto; }
  catch (e) { return defecto; }
}
function guardar(clave, valor) { localStorage.setItem(clave, JSON.stringify(valor)); }
function usuarios() { return leer(K_USERS, []); }
function guardarUsuarios(u) { guardar(K_USERS, u); }
function datosUsuario() {
  const todo = leer(K_DATA, {});
  if (!todo[usuario.id]) todo[usuario.id] = {};
  return todo;
}
function datosCategoria(catId) {
  const todo = datosUsuario();
  if (!todo[usuario.id][catId]) todo[usuario.id][catId] = { historial: [], errores: {} };
  return todo[usuario.id][catId];
}
function guardarDatosCategoria(catId, dc) {
  const todo = datosUsuario();
  todo[usuario.id][catId] = dc;
  guardar(K_DATA, todo);
}
function aleatorioSeguro(n) {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function hashContrasena(sal, contrasena) {
  const texto = sal + ":" + contrasena;
  if (crypto.subtle && crypto.subtle.digest) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  // Respaldo solo si el navegador no ofrece SHA-256 (contexto no seguro).
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  return "fb" + (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16);
}
function barajar(arr, rng) {
  const a = arr.slice(); const r = rng || Math.random;
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function rngSemilla(texto) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); }
  let estado = h >>> 0;
  return function () {
    estado = (estado + 0x6D2B79F5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function fechaCorta(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("es-ES") + " " + d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
}
function avisoLocal() {
  return `<div class="aviso">⚠️ <strong>Cuentas locales en este dispositivo, sin servidor:</strong>
    tu cuenta, tu historial y tu banco de errores se guardan solo en este navegador.
    No se sincronizan con otros móviles ni con la app Android, y si borras los datos del
    navegador se pierden. Haz copia desde «Mi cuenta» si quieres guardarlos.</div>`;
}
function botonApk() {
  if (!esAndroid) return "";
  return `<div class="card"><strong>📱 Estás en Android:</strong> también tienes la app oficial,
    con las seis categorías dentro.
    <a class="btn naranja bloque" href="${APK_URL}">⬇️ Descargar la app Android (APK)</a>
    <p class="note">Descarga el archivo .apk, ábrelo y acepta instalar. Si ya la tienes,
    se actualiza encima sin perder tus datos. La cuenta de la app es independiente de esta web.</p></div>`;
}
function guiaSafari() {
  return `<div class="card"><h3>🍎 En iPhone / iPad (Safari)</h3>
    <ol style="margin:8px 0;padding-left:22px;line-height:1.7">
    <li>Abre esta página en <strong>Safari</strong>.</li>
    <li>Toca <strong>Compartir</strong> (el cuadrado con la flecha hacia arriba).</li>
    <li>Elige <strong>«Añadir a pantalla de inicio»</strong>.</li>
    <li>Entra en JANSTEST desde el icono y crea tu cuenta gratuita.</li></ol>
    <p class="note">La primera vez que entres en cada categoría se descargan sus preguntas;
    después quedan guardadas en el dispositivo para estudiar sin conexión.</p></div>`;
}
function pintarBarraUsuario() {
  if (!usuario) { userBar.style.display = "none"; userBar.innerHTML = ""; return; }
  userBar.style.display = "flex";
  userBar.innerHTML = `<span>👤 ${esc(usuario.nombre)}${usuario.admin ? " (admin local)" : ""}</span>
    <button id="btnCategorias">Categorías</button>
    <button id="btnCuenta">Mi cuenta</button>
    ${usuario.admin ? '<button id="btnAdmin">Administración</button>' : ""}
    <button id="btnSalir">Salir</button>`;
  document.getElementById("btnCategorias").onclick = vistaCategorias;
  document.getElementById("btnCuenta").onclick = vistaCuenta;
  document.getElementById("btnSalir").onclick = cerrarSesion;
  const ba = document.getElementById("btnAdmin");
  if (ba) ba.onclick = vistaAdmin;
}
function cerrarSesion() {
  localStorage.removeItem(K_SESSION);
  usuario = null; categoria = null; datos = null; quiz = null;
  pararTemporizador(); pintarBarraUsuario(); vistaAcceso();
}
function sesionValida() {
  const s = leer(K_SESSION, null);
  if (!s || !s.userId || Date.now() > s.expira) return null;
  const u = usuarios().find((x) => x.id === s.userId);
  if (!u || !u.activo) return null;
  return u;
}
function abrirSesion(u) {
  guardar(K_SESSION, { userId: u.id, token: aleatorioSeguro(16), expira: Date.now() + SESION_MS });
  usuario = u; pintarBarraUsuario();
}

/* ---------- Acceso: login / registro local ---------- */
function vistaAcceso(mensaje) {
  pararTemporizador(); quiz = null;
  const hayUsuarios = usuarios().length > 0;
  app.innerHTML = `
    ${avisoLocal()}
    ${botonApk()}
    <div class="card">
      <h2 style="margin-top:0">${hayUsuarios ? "Entrar en JANSTEST" : "Crea tu cuenta gratuita"}</h2>
      <p class="note">Una sola cuenta para las seis categorías. Historial, banco de errores
      y estadísticas van separados por categoría. La sesión se mantiene 30 días en este dispositivo.
      ${hayUsuarios ? "" : "El primer registro de este dispositivo será el administrador local."}</p>
      <div class="chips">
        <button class="chip ${hayUsuarios ? "sel" : ""}" id="tabEntrar">Ya tengo cuenta</button>
        <button class="chip ${hayUsuarios ? "" : "sel"}" id="tabRegistro">Registrarme</button>
      </div>
      <div id="formAcceso"></div>
      ${mensaje ? `<div class="ok">${esc(mensaje)}</div>` : ""}
    </div>
    ${esIOS ? guiaSafari() : ""}
    <div class="card"><h3>Cómo funciona</h3>
      <p>✅ Cuenta gratuita con historial privado por persona en este dispositivo<br>
      ✅ Banco de práctica de 30 preguntas por tema con justificación<br>
      ✅ Exámenes oficiales anteriores con anuladas y reservas<br>
      ✅ Simulacro oficial cronometrado y simulacro diario<br>
      ✅ Banco de errores y preguntas más repetidas con refuerzo</p></div>`;
  const form = document.getElementById("formAcceso");
  function pintarEntrar() {
    document.getElementById("tabEntrar").classList.add("sel");
    document.getElementById("tabRegistro").classList.remove("sel");
    form.innerHTML = `
      <label for="loginUsuario">Usuario</label>
      <input id="loginUsuario" autocomplete="username" autocapitalize="none">
      <label for="loginClave">Contraseña</label>
      <input id="loginClave" type="password" autocomplete="current-password">
      <button class="btn bloque" id="btnEntrar">▶️ Entrar</button>
      <div id="accesoError"></div>
      <p class="note">¿Olvidaste tu contraseña? Como no hay servidor ni correo, solo puede
      restablecerla el administrador local de este dispositivo desde «Administración».</p>`;
    document.getElementById("btnEntrar").onclick = async () => {
      const nombreUsuario = document.getElementById("loginUsuario").value.trim().toLowerCase();
      const clave = document.getElementById("loginClave").value;
      const err = document.getElementById("accesoError");
      const u = usuarios().find((x) => x.usuario === nombreUsuario);
      if (!u || (await hashContrasena(u.sal, clave)) !== u.hash) {
        err.innerHTML = `<div class="error">Usuario o contraseña incorrectos.</div>`; return;
      }
      if (!u.activo) {
        err.innerHTML = `<div class="error">Esta cuenta está desactivada por el administrador local.</div>`; return;
      }
      abrirSesion(u); vistaCategorias();
    };
  }
  function pintarRegistro() {
    document.getElementById("tabRegistro").classList.add("sel");
    document.getElementById("tabEntrar").classList.remove("sel");
    form.innerHTML = `
      <label for="regNombre">Tu nombre</label>
      <input id="regNombre" autocomplete="name">
      <label for="regUsuario">Usuario (para entrar)</label>
      <input id="regUsuario" autocomplete="username" autocapitalize="none">
      <label for="regClave">Contraseña (mínimo 6 caracteres)</label>
      <input id="regClave" type="password" autocomplete="new-password">
      <label for="regClave2">Repite la contraseña</label>
      <input id="regClave2" type="password" autocomplete="new-password">
      <button class="btn naranja bloque" id="btnRegistrar">Crear mi cuenta gratuita</button>
      <div id="accesoError"></div>`;
    document.getElementById("btnRegistrar").onclick = async () => {
      const nombre = document.getElementById("regNombre").value.trim();
      const nombreUsuario = document.getElementById("regUsuario").value.trim().toLowerCase();
      const clave = document.getElementById("regClave").value;
      const clave2 = document.getElementById("regClave2").value;
      const err = document.getElementById("accesoError");
      const lista = usuarios();
      if (!nombre || !nombreUsuario) { err.innerHTML = `<div class="error">Escribe tu nombre y un usuario.</div>`; return; }
      if (clave.length < 6) { err.innerHTML = `<div class="error">La contraseña debe tener al menos 6 caracteres.</div>`; return; }
      if (clave !== clave2) { err.innerHTML = `<div class="error">Las contraseñas no coinciden.</div>`; return; }
      if (lista.some((x) => x.usuario === nombreUsuario)) {
        err.innerHTML = `<div class="error">Ese usuario ya existe en este dispositivo. Elige otro o entra con él.</div>`; return;
      }
      const sal = aleatorioSeguro(16);
      const nuevo = {
        id: "u" + Date.now().toString(36) + aleatorioSeguro(4),
        nombre, usuario: nombreUsuario, sal,
        hash: await hashContrasena(sal, clave),
        admin: lista.length === 0, activo: true, creado: new Date().toISOString(),
      };
      lista.push(nuevo); guardarUsuarios(lista);
      abrirSesion(nuevo); vistaCategorias();
    };
  }
  document.getElementById("tabEntrar").onclick = pintarEntrar;
  document.getElementById("tabRegistro").onclick = pintarRegistro;
  if (hayUsuarios) pintarEntrar(); else pintarRegistro();
  window.scrollTo(0, 0);
}

/* ---------- Selector de categoría ---------- */
function vistaCategorias() {
  pararTemporizador(); quiz = null; categoria = null; datos = null;
  const todo = datosUsuario()[usuario.id] || {};
  app.innerHTML = `
    ${botonApk()}
    <h2>Elige tu categoría</h2>
    <div class="grid">
    ${CATEGORIAS.map((c) => {
      const dc = todo[c.id];
      const errores = dc ? Object.keys(dc.errores || {}).length : 0;
      const tests = dc ? (dc.historial || []).length : 0;
      return `<button class="cat" data-cat="${c.id}">
        <div class="emoji">${c.emoji}</div><h3>${esc(c.nombre)}</h3>
        <p>${c.temas} temas · banco de práctica, exámenes oficiales, simulacros y banco de errores.</p>
        <p style="margin-top:8px">${tests ? `📊 ${tests} test(s) hechos` : "Sin empezar todavía"}${errores ? ` · ❌ ${errores} en tu banco de errores` : ""}</p>
        <span class="etiqueta" style="margin-top:10px">Entrar ▶️</span></button>`;
    }).join("")}
    </div>
    ${esIOS ? guiaSafari() : ""}`;
  app.querySelectorAll("[data-cat]").forEach((b) => { b.onclick = () => abrirCategoria(b.dataset.cat); });
  window.scrollTo(0, 0);
}

async function cargarDatos(catId) {
  if (cacheDatos[catId]) return cacheDatos[catId];
  const r = await fetch("data/" + catId + ".json");
  if (!r.ok) throw new Error("No se pudieron descargar las preguntas (" + r.status + ")");
  const d = await r.json();
  // Índices para resolver preguntas por uid (banco de errores, vigentes).
  d._porUid = new Map();
  for (const q of d.practica) d._porUid.set(q[0], normalizarPractica(q));
  d.conceptos.forEach((c, i) => { c._idx = i; });
  for (const q of d.refuerzo) d._porUid.set(q[0], normalizarRefuerzo(d, q));
  for (const e of d.oficiales) {
    e.preguntas.forEach((p, i) => {
      const q = normalizarOficial(e, p, i);
      d._porUid.set(q.uid, q);
    });
  }
  cacheDatos[catId] = d;
  return d;
}
function normalizarPractica(q) {
  // [id, tema, bloque, escenario, enunciado, opciones, correcta, explicacion]
  return { uid: q[0], tema: q[1], bloque: q[2], escenario: q[3], enunciado: q[4],
    opciones: q[5], correcta: q[6], explicacion: q[7],
    etiqueta: (q[2] === "supuesto" ? "Supuesto práctico" : "Tema " + q[1]) + " · práctica estilo convocatoria, no oficial" };
}
function normalizarRefuerzo(d, q) {
  // [key, conceptoIdx, enunciado, opciones, correcta, explicacion, referencia]
  const concepto = d.conceptos[q[1]] ? d.conceptos[q[1]][0] : "";
  return { uid: q[0], tema: null, bloque: "refuerzo", escenario: "", enunciado: q[2],
    opciones: q[3], correcta: q[4], explicacion: q[5],
    etiqueta: "Más repetidas · refuerzo" + (concepto ? ": " + concepto : "") };
}
function normalizarOficial(e, p, i) {
  // [numero, enunciado, contexto, opciones, correcta, anulada, reserva, parte]
  return { uid: e.id + "#" + i, tema: null, bloque: "oficial", escenario: p[2] || "",
    enunciado: p[1], opciones: p[3], correcta: p[4], explicacion: "",
    anulada: !!p[5], reserva: !!p[6], numero: p[0],
    etiqueta: "Oficial " + e.id + " · pregunta " + p[0] + (p[7] ? " · " + p[7] : "") };
}
function poolVigentes(d) {
  const salida = [];
  for (const ref of d.vigentes) {
    const e = d.oficiales.find((x) => x.id === ref[0]);
    if (!e) continue;
    const i = e.preguntas.findIndex((p) => p[0] === ref[1] && !p[5] && p[4] >= 0);
    if (i < 0) continue;
    const q = Object.assign({}, d._porUid.get(e.id + "#" + i));
    q.tema = ref[2];
    q.etiqueta = "Oficial vigente " + e.id + " · pregunta " + ref[1] + (ref[2] ? " · tema " + ref[2] : "");
    salida.push(q);
  }
  return salida;
}

/* ---------- Inicio de categoría ---------- */
async function abrirCategoria(catId) {
  categoria = catId;
  app.innerHTML = `<div class="cargando">Descargando preguntas de ${esc(CATEGORIAS.find((c) => c.id === catId).nombre)}…<br>
    <span class="note">La primera vez puede tardar unos segundos; después quedan guardadas en el dispositivo.</span></div>`;
  try { datos = await cargarDatos(catId); }
  catch (e) {
    app.innerHTML = `<div class="card"><div class="error">${esc(e.message)}. Comprueba tu conexión y vuelve a intentarlo.</div>
      <button class="btn bloque" onclick="vistaCategorias()">← Volver a categorías</button></div>`;
    return;
  }
  vistaInicio();
}
function estadisticas(dc) {
  const h = dc.historial || [];
  let preguntas = 0, aciertos = 0, mejorNota = null;
  for (const t of h) {
    preguntas += t.aciertos + t.fallos;
    aciertos += t.aciertos;
    if (t.nota != null && (mejorNota == null || t.nota > mejorNota)) mejorNota = t.nota;
  }
  return { tests: h.length, preguntas, aciertos,
    porcentaje: preguntas ? Math.round((aciertos / preguntas) * 100) : null,
    mejorNota, errores: Object.keys(dc.errores || {}).length,
    ultimo: h.length ? h[h.length - 1] : null };
}
function vistaInicio() {
  pararTemporizador(); quiz = null;
  const cat = CATEGORIAS.find((c) => c.id === categoria);
  const dc = datosCategoria(categoria);
  const st = estadisticas(dc);
  const f = datos.formato;
  const hoy = new Date().toISOString().slice(0, 10);
  const diarioHecho = (dc.historial || []).some((t) => t.tipo === "diario" && t.fecha.slice(0, 10) === hoy);
  app.innerHTML = `
    <button class="btn gris" onclick="vistaCategorias()">← Categorías</button>
    <h2>${cat.emoji} ${esc(cat.nombre)}</h2>
    <div class="card">
      <div class="stats">
        <div class="stat"><b>${st.tests}</b><span>tests hechos</span></div>
        <div class="stat"><b>${st.preguntas}</b><span>preguntas respondidas</span></div>
        <div class="stat"><b>${st.porcentaje == null ? "—" : st.porcentaje + "%"}</b><span>de aciertos</span></div>
        <div class="stat"><b>${st.mejorNota == null ? "—" : st.mejorNota.toFixed(3)}</b><span>mejor nota /100</span></div>
      </div>
      ${st.ultimo ? `<p class="note" style="margin-bottom:0">Último: ${esc(st.ultimo.titulo)} · ${st.ultimo.aciertos} aciertos, ${st.ultimo.fallos} fallos${st.ultimo.nota != null ? " · nota " + st.ultimo.nota.toFixed(3) : ""} · ${fechaCorta(st.ultimo.fecha)}</p>` : ""}
    </div>

    <div class="card"><h3>✏️ Practicar</h3>
      <p class="note" style="margin-top:0">Test aleatorio con corrección y justificación al momento.
      Banco de práctica de 30 preguntas por tema (estilo convocatoria, no oficiales),
      preguntas oficiales vigentes o refuerzo de las más repetidas.</p>
      <div class="chips" id="fuenteChips">
        <button class="chip sel" data-fuente="banco">Banco por temas</button>
        <button class="chip" data-fuente="vigentes">Oficiales vigentes</button>
        <button class="chip" data-fuente="refuerzo">Más repetidas</button>
      </div>
      <label for="temaSel">Tema (solo banco por temas)</label>
      <select id="temaSel"><option value="">Todos los temas</option>
      ${datos.temas.map((t) => `<option value="${t[0]}">Tema ${t[0]}. ${esc(t[1])}</option>`).join("")}</select>
      <div class="fila" style="margin-top:14px">
        <button class="btn" data-n="10">10 preguntas</button>
        <button class="btn" data-n="20">20 preguntas</button>
        <button class="btn" data-n="30">30 preguntas</button>
      </div>
    </div>

    <div class="grid">
      <div class="card"><h3>📅 Simulacro diario</h3>
        <p class="note">El mismo para todo el mundo hoy: ${f.total} preguntas (${f.comun} común + ${f.especifico} específico + ${f.supuestos} supuestos) + 3 de reserva, ${f.minutos} minutos.
        ${diarioHecho ? "<strong>Ya lo has hecho hoy</strong> (puedes repetirlo)." : ""}</p>
        <button class="btn verde bloque" id="btnDiario">Hacer el diario de hoy</button></div>
      <div class="card"><h3>⏱️ Simulacro oficial</h3>
        <p class="note">Formato oficial: ${f.total} preguntas (${f.comun} común + ${f.especifico} específico + ${f.supuestos} supuestos) + 3 de reserva, ${f.minutos} minutos, nota (A − E/4) × (100/P).</p>
        <button class="btn naranja bloque" id="btnSimulacro">Empezar simulacro cronometrado</button></div>
      <div class="card"><h3>🏛️ Exámenes oficiales anteriores</h3>
        <p class="note">${datos.oficiales.length} exámenes con sus preguntas, anuladas y reservas según la plantilla definitiva.</p>
        <button class="btn bloque" id="btnOficiales">Ver exámenes por año</button></div>
      <div class="card"><h3>🔁 Preguntas más repetidas</h3>
        <p class="note">${datos.conceptos.length} conceptos que más caen, con 3 preguntas de refuerzo por concepto.</p>
        <button class="btn bloque" id="btnConceptos">Ver conceptos</button></div>
      <div class="card"><h3>❌ Banco de errores</h3>
        <p class="note">${st.errores ? st.errores + " pregunta(s) esperando repaso. Al acertarla en el repaso sale del banco." : "Todavía no tienes errores guardados en esta categoría."}</p>
        <button class="btn bloque" id="btnErrores" ${st.errores ? "" : "disabled"}>Repasar mis errores</button></div>
      <div class="card"><h3>📚 Temario e historial</h3>
        <p class="note">${datos.temas.length} temas del programa y tu historial completo en esta categoría.</p>
        <div class="fila"><button class="btn gris" id="btnTemario">Temario</button>
        <button class="btn gris" id="btnHistorial">Historial</button></div></div>
    </div>`;
  let fuente = "banco";
  app.querySelectorAll("#fuenteChips .chip").forEach((ch) => {
    ch.onclick = () => {
      app.querySelectorAll("#fuenteChips .chip").forEach((x) => x.classList.remove("sel"));
      ch.classList.add("sel"); fuente = ch.dataset.fuente;
    };
  });
  app.querySelectorAll("[data-n]").forEach((b) => {
    b.onclick = () => empezarPractica(fuente, parseInt(b.dataset.n, 10),
      document.getElementById("temaSel").value);
  });
  document.getElementById("btnDiario").onclick = () => empezarSimulacro(true);
  document.getElementById("btnSimulacro").onclick = () => empezarSimulacro(false);
  document.getElementById("btnOficiales").onclick = vistaOficiales;
  document.getElementById("btnConceptos").onclick = vistaConceptos;
  document.getElementById("btnErrores").onclick = empezarErrores;
  document.getElementById("btnTemario").onclick = vistaTemario;
  document.getElementById("btnHistorial").onclick = vistaHistorial;
  window.scrollTo(0, 0);
}

/* ---------- Construcción de tests ---------- */
function sinRepetir(pool, n, rng) {
  const vistos = new Set(); const salida = [];
  for (const q of barajar(pool, rng)) {
    const clave = q.enunciado.trim().toLowerCase();
    if (vistos.has(clave)) continue;
    vistos.add(clave); salida.push(q);
    if (salida.length >= n) break;
  }
  return salida;
}
function empezarPractica(fuente, n, tema) {
  let pool, titulo;
  if (fuente === "vigentes") {
    pool = poolVigentes(datos); titulo = "Práctica · oficiales vigentes";
  } else if (fuente === "refuerzo") {
    pool = datos.refuerzo.map((q) => datos._porUid.get(q[0]));
    titulo = "Práctica · más repetidas (refuerzo)";
  } else {
    pool = datos.practica.map((q) => datos._porUid.get(q[0]));
    if (tema) pool = pool.filter((q) => String(q.tema) === String(tema));
    titulo = "Práctica · banco por temas" + (tema ? " · tema " + tema : "");
  }
  const preguntas = sinRepetir(pool, n);
  if (!preguntas.length) { alert("No hay preguntas disponibles con ese filtro."); return; }
  iniciarQuiz({ tipo: "practica", titulo, preguntas, inmediata: true, minutos: null });
}
function componerSimulacro(rng) {
  const f = datos.formato;
  const banco = datos.practica.map((q) => datos._porUid.get(q[0]));
  const comun = banco.filter((q) => q.bloque !== "supuesto" && q.tema <= 10);
  const especifico = banco.filter((q) => q.bloque !== "supuesto" && q.tema > 10);
  const supuestos = banco.filter((q) => q.bloque === "supuesto");
  const elegidas = [
    ...sinRepetir(comun, f.comun, rng),
    ...sinRepetir(especifico, f.especifico, rng),
    ...sinRepetir(supuestos, f.supuestos, rng),
  ];
  const usadas = new Set(elegidas.map((q) => q.uid));
  const reservas = sinRepetir(banco.filter((q) => !usadas.has(q.uid)), 3, rng)
    .map((q) => Object.assign({}, q, { reserva: true }));
  return elegidas.concat(reservas);
}
function empezarSimulacro(diario) {
  const hoy = new Date().toISOString().slice(0, 10);
  const rng = diario ? rngSemilla("janstest-diario-" + categoria + "-" + hoy) : null;
  iniciarQuiz({
    tipo: diario ? "diario" : "simulacro",
    titulo: diario ? "Simulacro diario · " + hoy : "Simulacro oficial cronometrado",
    preguntas: componerSimulacro(rng), inmediata: false, minutos: datos.formato.minutos,
  });
}
function empezarErrores() {
  const dc = datosCategoria(categoria);
  const preguntas = Object.keys(dc.errores)
    .map((uid) => datos._porUid.get(uid)).filter(Boolean);
  if (!preguntas.length) { alert("Tu banco de errores está vacío en esta categoría."); return; }
  iniciarQuiz({ tipo: "errores", titulo: "Repaso de mi banco de errores",
    preguntas: barajar(preguntas).slice(0, 30), inmediata: true, minutos: null });
}

/* ---------- Motor de test ---------- */
function iniciarQuiz(config) {
  quiz = Object.assign({}, config, {
    idx: 0, respuestas: new Array(config.preguntas.length).fill(null),
    corregidas: new Array(config.preguntas.length).fill(false),
    fin: config.minutos ? Date.now() + config.minutos * 60 * 1000 : null,
    terminado: false,
  });
  pintarQuiz();
  if (quiz.fin) arrancarTemporizador();
  window.scrollTo(0, 0);
}
function pararTemporizador() {
  if (temporizador) { clearInterval(temporizador); temporizador = null; }
}
function arrancarTemporizador() {
  pararTemporizador();
  temporizador = setInterval(() => {
    const el = document.getElementById("crono");
    if (!quiz || !quiz.fin) { pararTemporizador(); return; }
    const resta = quiz.fin - Date.now();
    if (resta <= 0) { pararTemporizador(); terminarQuiz(true); return; }
    if (el) {
      const s = Math.floor(resta / 1000);
      el.textContent = "⏱️ " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      el.classList.toggle("poco", resta < 5 * 60 * 1000);
    }
  }, 500);
}
function pintarQuiz() {
  const q = quiz.preguntas[quiz.idx];
  const total = quiz.preguntas.length;
  const respuesta = quiz.respuestas[quiz.idx];
  const corregida = quiz.inmediata && quiz.corregidas[quiz.idx];
  const letras = ["A", "B", "C", "D", "E"];
  app.innerHTML = `
    <div class="fila" style="justify-content:space-between">
      <button class="btn gris" id="btnAbandonar">← Salir</button>
      ${quiz.fin ? '<span class="crono" id="crono">⏱️</span>' : ""}
    </div>
    <h2>${esc(quiz.titulo)}</h2>
    <p class="note">Pregunta ${quiz.idx + 1} de ${total} · ${quiz.respuestas.filter((r) => r != null).length} respondidas</p>
    <div class="progreso"><div style="width:${Math.round(((quiz.idx + 1) / total) * 100)}%"></div></div>
    <div class="card">
      <span class="etiqueta">${esc(q.etiqueta)}</span>
      ${q.anulada ? '<span class="etiqueta anulada">ANULADA en la plantilla definitiva</span>' : ""}
      ${q.reserva ? '<span class="etiqueta reserva">RESERVA</span>' : ""}
      ${q.escenario ? `<div class="escenario" style="margin-top:12px">${esc(q.escenario)}</div>` : ""}
      <p class="enunciado">${esc(q.enunciado)}</p>
      ${q.opciones.map((op, i) => {
        let clase = "opcion";
        if (corregida) {
          if (i === q.correcta) clase += " bien";
          else if (i === respuesta) clase += " mal";
        } else if (i === respuesta) clase += " sel";
        return `<button class="${clase}" data-op="${i}" ${corregida ? "disabled" : ""}>
          <strong>${letras[i]})</strong> ${esc(op)}</button>`;
      }).join("")}
      ${corregida ? `<div class="justificacion">
        ${q.anulada ? "⚠️ Pregunta anulada: no cuenta para la nota."
          : respuesta === q.correcta ? "✅ <strong>Correcto.</strong>"
          : "❌ <strong>Incorrecto.</strong> La respuesta correcta es la " + letras[q.correcta] + "."}
        ${q.explicacion ? "<br>" + esc(q.explicacion)
          : q.bloque === "oficial" ? "<br><span class='note'>Sin justificación en los datos oficiales: respuesta según la plantilla definitiva del SAS.</span>" : ""}
      </div>` : ""}
      <div class="fila" style="margin-top:16px">
        <button class="btn gris" id="btnAnterior" ${quiz.idx === 0 ? "disabled" : ""}>← Anterior</button>
        ${quiz.idx < total - 1
          ? `<button class="btn" id="btnSiguiente">${corregida || respuesta != null ? "Siguiente →" : "Saltar →"}</button>`
          : `<button class="btn naranja" id="btnTerminar">Terminar y corregir</button>`}
      </div>
      ${quiz.idx < total - 1 && !quiz.inmediata
        ? `<button class="btn naranja bloque" id="btnTerminar">Terminar y corregir</button>` : ""}
    </div>
    ${quiz.inmediata ? "" : `<div class="card"><h3>Ir a la pregunta</h3><div class="rejilla">
      ${quiz.preguntas.map((_, i) => `<button data-ir="${i}" class="${quiz.respuestas[i] != null ? "respondida" : ""} ${i === quiz.idx ? "actual" : ""}">${i + 1}</button>`).join("")}
      </div></div>`}`;
  document.getElementById("btnAbandonar").onclick = () => {
    if (confirm("¿Salir del test? No se guardará el resultado.")) { pararTemporizador(); quiz = null; vistaInicio(); }
  };
  app.querySelectorAll("[data-op]").forEach((b) => {
    b.onclick = () => {
      quiz.respuestas[quiz.idx] = parseInt(b.dataset.op, 10);
      if (quiz.inmediata) quiz.corregidas[quiz.idx] = true;
      pintarQuiz();
    };
  });
  const ant = document.getElementById("btnAnterior");
  if (ant) ant.onclick = () => { quiz.idx--; pintarQuiz(); window.scrollTo(0, 0); };
  const sig = document.getElementById("btnSiguiente");
  if (sig) sig.onclick = () => { quiz.idx++; pintarQuiz(); window.scrollTo(0, 0); };
  const ter = document.getElementById("btnTerminar");
  if (ter) ter.onclick = () => {
    const blancas = quiz.respuestas.filter((r) => r == null).length;
    if (blancas && !confirm("Te quedan " + blancas + " preguntas en blanco. ¿Terminar igualmente?")) return;
    terminarQuiz(false);
  };
  app.querySelectorAll("[data-ir]").forEach((b) => {
    b.onclick = () => { quiz.idx = parseInt(b.dataset.ir, 10); pintarQuiz(); window.scrollTo(0, 0); };
  });
  if (quiz.fin) arrancarTemporizador();
}
function corregirQuiz() {
  let aciertos = 0, fallos = 0, blancas = 0, validas = 0;
  quiz.preguntas.forEach((q, i) => {
    if (q.anulada || q.correcta < 0) return;
    if (q.reserva && (quiz.tipo === "simulacro" || quiz.tipo === "diario")) return;
    validas++;
    const r = quiz.respuestas[i];
    if (r == null) blancas++;
    else if (r === q.correcta) aciertos++;
    else fallos++;
  });
  const conNota = ["simulacro", "diario", "oficial"].includes(quiz.tipo);
  const nota = conNota && validas
    ? Math.round(((aciertos - fallos / 4) * (100 / validas)) * 1000) / 1000 : null;
  return { aciertos, fallos, blancas, validas, nota };
}
function terminarQuiz(porTiempo) {
  if (!quiz || quiz.terminado) return;
  quiz.terminado = true;
  pararTemporizador();
  const res = corregirQuiz();
  // Guardar historial y actualizar banco de errores.
  const dc = datosCategoria(categoria);
  dc.historial = dc.historial || []; dc.errores = dc.errores || {};
  dc.historial.push({ fecha: new Date().toISOString(), tipo: quiz.tipo, titulo: quiz.titulo,
    total: res.validas, aciertos: res.aciertos, fallos: res.fallos, blancas: res.blancas, nota: res.nota });
  quiz.preguntas.forEach((q, i) => {
    if (q.anulada || q.correcta < 0) return;
    const r = quiz.respuestas[i];
    if (r != null && r !== q.correcta) {
      const prev = dc.errores[q.uid] || { fallos: 0 };
      dc.errores[q.uid] = { fallos: prev.fallos + 1, ultimo: new Date().toISOString(), etiqueta: q.etiqueta };
    } else if (r === q.correcta && quiz.tipo === "errores") {
      delete dc.errores[q.uid];
    }
  });
  guardarDatosCategoria(categoria, dc);
  const letras = ["A", "B", "C", "D", "E"];
  app.innerHTML = `
    <h2>${porTiempo ? "⏰ Tiempo agotado · " : ""}Resultado</h2>
    <div class="card">
      <p style="margin-top:0"><strong>${esc(quiz.titulo)}</strong></p>
      <div class="stats">
        <div class="stat"><b>${res.aciertos}</b><span>aciertos</span></div>
        <div class="stat"><b>${res.fallos}</b><span>fallos</span></div>
        <div class="stat"><b>${res.blancas}</b><span>en blanco</span></div>
        <div class="stat"><b>${res.nota != null ? res.nota.toFixed(3) : (res.validas ? Math.round((res.aciertos / res.validas) * 100) + "%" : "—")}</b>
        <span>${res.nota != null ? "nota /100 · (A − E/4) × (100/" + res.validas + ")" : "de aciertos"}</span></div>
      </div>
      <p class="note">Guardado en tu historial de ${esc(datos.nombre)}.
      Los fallos han pasado a tu banco de errores.</p>
      <div class="fila">
        <button class="btn" onclick="vistaInicio()">Volver al inicio</button>
        <button class="btn gris" onclick="vistaHistorial()">Ver historial</button>
      </div>
    </div>
    <h2>Revisión</h2>
    ${quiz.preguntas.map((q, i) => {
      const r = quiz.respuestas[i];
      const estado = q.anulada ? "⚠️ Anulada (no cuenta)"
        : r == null ? "⬜ En blanco"
        : r === q.correcta ? "✅ Correcta" : "❌ Incorrecta";
      return `<div class="card">
        <span class="etiqueta">${i + 1}. ${esc(q.etiqueta)}</span>
        ${q.reserva ? '<span class="etiqueta reserva">RESERVA</span>' : ""}
        <span class="etiqueta">${estado}</span>
        ${q.escenario ? `<div class="escenario" style="margin-top:12px">${esc(q.escenario)}</div>` : ""}
        <p class="enunciado">${esc(q.enunciado)}</p>
        ${q.opciones.map((op, j) => `<div class="opcion ${j === q.correcta ? "bien" : j === r ? "mal" : ""}" style="cursor:default">
          <strong>${letras[j]})</strong> ${esc(op)}${j === r ? " ← tu respuesta" : ""}</div>`).join("")}
        ${q.explicacion ? `<div class="justificacion">${esc(q.explicacion)}</div>`
          : q.bloque === "oficial" && !q.anulada ? `<div class="justificacion"><span class="note">Sin justificación en los datos oficiales: respuesta según la plantilla definitiva del SAS.</span></div>` : ""}
      </div>`;
    }).join("")}
    <button class="btn bloque" onclick="vistaInicio()">Volver al inicio de ${esc(datos.nombre)}</button>`;
  quiz = null;
  window.scrollTo(0, 0);
}

/* ---------- Exámenes oficiales ---------- */
function vistaOficiales() {
  const porAnio = {};
  for (const e of datos.oficiales) (porAnio[e.anio] = porAnio[e.anio] || []).push(e);
  const anios = Object.keys(porAnio).sort((a, b) => b - a);
  app.innerHTML = `
    <button class="btn gris" onclick="vistaInicio()">← ${esc(datos.nombre)}</button>
    <h2>🏛️ Exámenes oficiales anteriores</h2>
    <p class="note">Preguntas transcritas de los cuadernillos oficiales del SAS, con las
    anuladas y reservas de la plantilla definitiva. Al hacer un examen, las anuladas no
    cuentan para la nota y las reservas se incluyen marcadas. Sin justificaciones:
    la respuesta es la de la plantilla definitiva.</p>
    ${anios.map((anio) => `<h2>${anio}</h2><div class="grid">
      ${porAnio[anio].map((e) => {
        const anuladas = e.preguntas.filter((p) => p[5]).length;
        const reservas = e.preguntas.filter((p) => p[6]).length;
        return `<div class="card" style="margin-bottom:0">
          <h3>${esc(e.id)}</h3>
          <p class="note" style="margin:4px 0">${esc(e.fecha)} · ${esc(e.turno)}<br>
          ${e.preguntas.length} preguntas · ${anuladas} anulada(s) · ${reservas} reserva(s)</p>
          <div class="fila">
            <button class="btn" data-examen="${esc(e.id)}">Hacer el examen</button>
            <button class="btn gris" data-ver="${esc(e.id)}">Ver respuestas</button>
          </div>
          <p class="note" style="margin-bottom:0">
          ${e.fuente && e.fuente.cuadernillo ? `<a href="${esc(e.fuente.cuadernillo)}" target="_blank" rel="noopener">Cuadernillo oficial</a>` : ""}
          ${e.fuente && e.fuente.plantillaDefinitiva ? ` · <a href="${esc(e.fuente.plantillaDefinitiva)}" target="_blank" rel="noopener">Plantilla definitiva</a>` : ""}
          </p></div>`;
      }).join("")}</div>`).join("")}`;
  app.querySelectorAll("[data-examen]").forEach((b) => {
    b.onclick = () => {
      const e = datos.oficiales.find((x) => x.id === b.dataset.examen);
      iniciarQuiz({ tipo: "oficial", titulo: "Examen oficial " + e.id,
        preguntas: e.preguntas.map((p, i) => datos._porUid.get(e.id + "#" + i)),
        inmediata: false, minutos: null });
    };
  });
  app.querySelectorAll("[data-ver]").forEach((b) => {
    b.onclick = () => vistaVerExamen(b.dataset.ver);
  });
  window.scrollTo(0, 0);
}
function vistaVerExamen(id) {
  const e = datos.oficiales.find((x) => x.id === id);
  const letras = ["A", "B", "C", "D", "E"];
  app.innerHTML = `
    <button class="btn gris" onclick="vistaOficiales()">← Exámenes oficiales</button>
    <h2>Examen oficial ${esc(e.id)}</h2>
    <p class="note">${esc(e.fecha)} · ${esc(e.turno)} · ${e.preguntas.length} preguntas.
    Respuestas según la plantilla definitiva.</p>
    ${e.preguntas.map((p, i) => {
      const q = datos._porUid.get(e.id + "#" + i);
      return `<div class="card">
        <span class="etiqueta">Pregunta ${q.numero}${p[7] ? " · " + esc(p[7]) : ""}</span>
        ${q.anulada ? '<span class="etiqueta anulada">ANULADA</span>' : ""}
        ${q.reserva ? '<span class="etiqueta reserva">RESERVA</span>' : ""}
        ${q.escenario ? `<div class="escenario" style="margin-top:12px">${esc(q.escenario)}</div>` : ""}
        <p class="enunciado">${esc(q.enunciado)}</p>
        ${q.opciones.map((op, j) => `<div class="opcion ${j === q.correcta ? "bien" : ""}" style="cursor:default">
          <strong>${letras[j]})</strong> ${esc(op)}${j === q.correcta ? " ✅" : ""}</div>`).join("")}
      </div>`;
    }).join("")}
    <button class="btn bloque" onclick="vistaOficiales()">← Volver a exámenes oficiales</button>`;
  window.scrollTo(0, 0);
}

/* ---------- Más repetidas, temario, historial ---------- */
function vistaConceptos() {
  app.innerHTML = `
    <button class="btn gris" onclick="vistaInicio()">← ${esc(datos.nombre)}</button>
    <h2>🔁 Preguntas más repetidas</h2>
    <p class="note">Conceptos ordenados por exámenes distintos en los que han caído.
    Cada concepto tiene 3 preguntas originales de refuerzo (práctica, no oficiales).</p>
    <button class="btn naranja bloque" id="btnRefuerzoTodo">Practicar refuerzo aleatorio (20)</button>
    <div class="card" style="margin-top:12px">
    ${datos.conceptos.map((c, i) => `<div class="lista-item">
      <div><strong>${esc(c[0])}</strong><br>
      <span class="note">En ${c[1]} examen(es) distinto(s)${c[2] ? " · " + c[2] + " preguntas en total" : ""}${c[3] ? " · tema " + c[3] : ""}</span></div>
      <button class="btn verde" data-concepto="${i}">Refuerzo (3)</button></div>`).join("")}
    </div>`;
  document.getElementById("btnRefuerzoTodo").onclick = () => empezarPractica("refuerzo", 20, "");
  app.querySelectorAll("[data-concepto]").forEach((b) => {
    b.onclick = () => {
      const idx = parseInt(b.dataset.concepto, 10);
      const preguntas = datos.refuerzo.filter((q) => q[1] === idx)
        .map((q) => datos._porUid.get(q[0]));
      if (!preguntas.length) { alert("Este concepto no tiene refuerzo cargado."); return; }
      iniciarQuiz({ tipo: "practica", titulo: "Refuerzo · " + datos.conceptos[idx][0],
        preguntas, inmediata: true, minutos: null });
    };
  });
  window.scrollTo(0, 0);
}
function vistaTemario() {
  app.innerHTML = `
    <button class="btn gris" onclick="vistaInicio()">← ${esc(datos.nombre)}</button>
    <h2>📚 Temario · ${datos.temas.length} temas</h2>
    <div class="card">
    ${datos.temas.map((t) => `<div class="lista-item">
      <div><strong>Tema ${t[0]}. ${esc(t[1])}</strong><br><span class="note">${esc(t[2] || "")}</span></div>
      <button class="btn" data-tema="${t[0]}">Test 10</button></div>`).join("")}
    </div>`;
  app.querySelectorAll("[data-tema]").forEach((b) => {
    b.onclick = () => empezarPractica("banco", 10, b.dataset.tema);
  });
  window.scrollTo(0, 0);
}
function vistaHistorial() {
  const dc = datosCategoria(categoria);
  const h = (dc.historial || []).slice().reverse();
  app.innerHTML = `
    <button class="btn gris" onclick="vistaInicio()">← ${esc(datos.nombre)}</button>
    <h2>📊 Mi historial · ${esc(datos.nombre)}</h2>
    ${h.length ? `<div class="card" style="overflow-x:auto"><table>
      <tr><th>Fecha</th><th>Test</th><th>Aciertos</th><th>Fallos</th><th>Blanco</th><th>Nota</th></tr>
      ${h.map((t) => `<tr><td>${fechaCorta(t.fecha)}</td><td>${esc(t.titulo)}</td>
        <td>${t.aciertos}</td><td>${t.fallos}</td><td>${t.blancas}</td>
        <td>${t.nota != null ? t.nota.toFixed(3) : "—"}</td></tr>`).join("")}
      </table></div>
      <button class="btn rojo bloque" id="btnBorrarHistorial">Borrar mi historial de esta categoría</button>`
    : `<div class="card">Todavía no has hecho ningún test en esta categoría.</div>`}`;
  const b = document.getElementById("btnBorrarHistorial");
  if (b) b.onclick = () => {
    if (!confirm("¿Borrar tu historial de " + datos.nombre + "? El banco de errores se mantiene.")) return;
    const dc2 = datosCategoria(categoria); dc2.historial = [];
    guardarDatosCategoria(categoria, dc2); vistaHistorial();
  };
  window.scrollTo(0, 0);
}

/* ---------- Mi cuenta: copia de seguridad local ---------- */
function vistaCuenta() {
  app.innerHTML = `
    <button class="btn gris" onclick="vistaCategorias()">← Categorías</button>
    <h2>👤 Mi cuenta</h2>
    ${avisoLocal()}
    <div class="card">
      <p style="margin-top:0"><strong>${esc(usuario.nombre)}</strong> (@${esc(usuario.usuario)})${usuario.admin ? " · administrador local de este dispositivo" : ""}<br>
      <span class="note">Cuenta creada el ${fechaCorta(usuario.creado)} · sesión de 30 días en este dispositivo.</span></p>
      <label for="nuevaClave">Cambiar mi contraseña</label>
      <input id="nuevaClave" type="password" autocomplete="new-password" placeholder="Nueva contraseña (mínimo 6)">
      <button class="btn bloque" id="btnCambiarClave">Cambiar contraseña</button>
      <div id="cuentaMsg"></div>
    </div>
    <div class="card"><h3>Copia de seguridad</h3>
      <p class="note">Descarga un archivo con las cuentas e historiales guardados en este
      dispositivo, o restaura una copia anterior. Guárdala en un sitio seguro: contiene
      los datos de todas las cuentas locales.</p>
      <div class="fila">
        <button class="btn verde" id="btnExportar">⬇️ Descargar copia</button>
        <label class="btn gris" style="margin:0;text-align:center" for="importarArchivo">⬆️ Restaurar copia</label>
        <input id="importarArchivo" type="file" accept="application/json" class="oculto">
      </div>
      <div id="copiaMsg"></div>
    </div>
    ${botonApk()}
    ${guiaSafari()}`;
  document.getElementById("btnCambiarClave").onclick = async () => {
    const clave = document.getElementById("nuevaClave").value;
    const msg = document.getElementById("cuentaMsg");
    if (clave.length < 6) { msg.innerHTML = `<div class="error">Mínimo 6 caracteres.</div>`; return; }
    const lista = usuarios(); const u = lista.find((x) => x.id === usuario.id);
    u.sal = aleatorioSeguro(16); u.hash = await hashContrasena(u.sal, clave);
    guardarUsuarios(lista); usuario = u;
    msg.innerHTML = `<div class="ok">Contraseña cambiada.</div>`;
  };
  document.getElementById("btnExportar").onclick = () => {
    const copia = { app: "JANSTEST-Web", fecha: new Date().toISOString(),
      usuarios: usuarios(), datos: leer(K_DATA, {}) };
    const blob = new Blob([JSON.stringify(copia)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "janstest-copia-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click(); URL.revokeObjectURL(a.href);
  };
  document.getElementById("importarArchivo").onchange = (ev) => {
    const archivo = ev.target.files[0]; if (!archivo) return;
    const lector = new FileReader();
    lector.onload = () => {
      try {
        const copia = JSON.parse(lector.result);
        if (!copia || !Array.isArray(copia.usuarios) || typeof copia.datos !== "object") throw new Error("formato");
        if (!confirm("Restaurar la copia sustituirá las cuentas e historiales de este dispositivo. ¿Continuar?")) return;
        guardarUsuarios(copia.usuarios); guardar(K_DATA, copia.datos);
        cerrarSesion();
        vistaAcceso("Copia restaurada. Entra con tu usuario de la copia.");
      } catch (e) {
        document.getElementById("copiaMsg").innerHTML =
          `<div class="error">Ese archivo no es una copia válida de JANSTEST.</div>`;
      }
    };
    lector.readAsText(archivo);
  };
  window.scrollTo(0, 0);
}

/* ---------- Administración local ---------- */
function vistaAdmin() {
  if (!usuario || !usuario.admin) { vistaCategorias(); return; }
  const lista = usuarios();
  const todo = leer(K_DATA, {});
  app.innerHTML = `
    <button class="btn gris" onclick="vistaCategorias()">← Categorías</button>
    <h2>🛠️ Administración local</h2>
    ${avisoLocal()}
    <p class="note">Usuarios registrados <strong>en este dispositivo</strong>. Desactivar impide
    entrar; eliminar borra también su historial y su banco de errores de este dispositivo.</p>
    <div class="card">
    ${lista.map((u) => {
      const cats = todo[u.id] || {};
      const tests = Object.values(cats).reduce((s, c) => s + ((c.historial || []).length), 0);
      const yo = u.id === usuario.id;
      return `<div class="lista-item"><div>
        <strong>${esc(u.nombre)}</strong> (@${esc(u.usuario)})${u.admin ? " · admin" : ""}${yo ? " · tú" : ""}
        ${u.activo ? "" : ' · <span style="color:#c62828;font-weight:800">desactivado</span>'}<br>
        <span class="note">Creado el ${fechaCorta(u.creado)} · ${tests} test(s) en este dispositivo</span></div>
        <div class="fila" style="flex-wrap:nowrap">
          <button class="btn gris" data-reset="${u.id}">Reset clave</button>
          ${yo ? "" : `<button class="btn ${u.activo ? "naranja" : "verde"}" data-activo="${u.id}">${u.activo ? "Desactivar" : "Activar"}</button>
          <button class="btn rojo" data-borrar="${u.id}">Eliminar</button>`}
        </div></div>`;
    }).join("")}
    </div>
    <div id="adminMsg"></div>`;
  const msg = document.getElementById("adminMsg");
  app.querySelectorAll("[data-reset]").forEach((b) => {
    b.onclick = async () => {
      const lista2 = usuarios(); const u = lista2.find((x) => x.id === b.dataset.reset);
      const temporal = aleatorioSeguro(4);
      u.sal = aleatorioSeguro(16); u.hash = await hashContrasena(u.sal, temporal);
      guardarUsuarios(lista2);
      msg.innerHTML = `<div class="ok">Contraseña temporal de <strong>${esc(u.nombre)}</strong> (@${esc(u.usuario)}):
        <strong style="font-size:20px">${temporal}</strong><br>
        Dísela en persona y que la cambie desde «Mi cuenta» al entrar.</div>`;
      window.scrollTo(0, document.body.scrollHeight);
    };
  });
  app.querySelectorAll("[data-activo]").forEach((b) => {
    b.onclick = () => {
      const lista2 = usuarios(); const u = lista2.find((x) => x.id === b.dataset.activo);
      u.activo = !u.activo; guardarUsuarios(lista2); vistaAdmin();
    };
  });
  app.querySelectorAll("[data-borrar]").forEach((b) => {
    b.onclick = () => {
      const lista2 = usuarios(); const u = lista2.find((x) => x.id === b.dataset.borrar);
      if (!confirm("¿Eliminar a " + u.nombre + " (@" + u.usuario + ") y todo su historial de este dispositivo? No se puede deshacer.")) return;
      guardarUsuarios(lista2.filter((x) => x.id !== u.id));
      const todo2 = leer(K_DATA, {}); delete todo2[u.id]; guardar(K_DATA, todo2);
      vistaAdmin();
    };
  });
  window.scrollTo(0, 0);
}

/* ---------- Arranque ---------- */
usuario = sesionValida();
pintarBarraUsuario();
if (usuario) vistaCategorias(); else vistaAcceso();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(function () {});
}
