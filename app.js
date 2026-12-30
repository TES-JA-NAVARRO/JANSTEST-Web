"use strict";
/* JANSTEST Oposiciones SAS — versión web estática (GitHub Pages).
   Cuentas reales en Supabase (historial sincronizado); caché local para offline. */

const CATEGORIAS = [
  { id: "administrativo", nombre: "Administrativo/a", emoji: "🗂️", temas: 48 },
  { id: "auxiliar-administrativo", nombre: "Auxiliar Administrativo/a", emoji: "🗄️", temas: 29 },
  { id: "celador", nombre: "Celador/a", emoji: "🛏️", temas: 19 },
  { id: "celador-conductor", nombre: "Celador/a-Conductor/a", emoji: "🚑", temas: 29 },
  { id: "enfermeria", nombre: "Enfermería", emoji: "🩺", temas: 79 },
  { id: "tcae", nombre: "TCAE", emoji: "💙", temas: 29 },
];
const APK_URL = "https://github.com/TES-JA-NAVARRO/JANSTEST/releases/latest/download/JANSTEST-Oposiciones-SAS.apk";
const JANSTEST_WEB_URL = "https://tes-ja-navarro.github.io/JANSTEST-Web/";
const SUPABASE_URL = "https://uzkjrswxjrjfoverzrdw.supabase.co";
const SUPABASE_KEY = "sb_publishable_mCy2i4-HZy4G5jjQ4hB_dw_k1UtPQZn";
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
// La APK oficial se identifica en el user agent (JANSTEST-Android/x.y.z):
// dentro de ella no se ofrece descargar la APK, solo buscar actualizaciones.
const apkMatch = /JANSTEST-Android\/([\d.]+)/.exec(navigator.userAgent || "");
// Detección robusta: APK oficial, cualquier WebView Android (; wv) o PWA instalada
// (standalone): en todos esos casos la app ya está instalada, no se ofrece la APK.
const esApk = !!apkMatch || /;\s*wv\)/i.test(navigator.userAgent || "") ||
  (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
const versionApk = apkMatch ? apkMatch[1] : "";
const VERSION_WEB = "12";
const VERSION_LEGAL = "1.1";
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
let mapaDatos = {}; // categoria -> {historial, errores} del usuario en sesión (nube + caché)
function claveCacheDatos() { return "janstest_cloud_cache_" + (usuario ? usuario.id : "anon"); }
function datosCategoria(catId) {
  if (!mapaDatos[catId]) mapaDatos[catId] = { historial: [], errores: {} };
  return mapaDatos[catId];
}
function guardarCacheLocal() {
  try { guardar(claveCacheDatos(), mapaDatos); } catch (e) {}
}
let sincronizando = null;
function guardarDatosCategoria(catId, dc) {
  mapaDatos[catId] = dc; guardarCacheLocal();
  if (!sesion) return;
  guardar("janstest_pendiente_" + usuario.id, true);
  clearTimeout(sincronizando);
  sincronizando = setTimeout(() => sincronizarCategoria(catId), 800);
}
async function sincronizarCategoria(catId) {
  if (!sesion || !navigator.onLine) return;
  try {
    await sbFetch("/rest/v1/datos_categoria?on_conflict=user_id,categoria", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ user_id: usuario.id, categoria: catId,
        historial: mapaDatos[catId].historial || [], errores: mapaDatos[catId].errores || {},
        actualizado: new Date().toISOString() }) });
    localStorage.removeItem("janstest_pendiente_" + usuario.id);
  } catch (e) { /* queda pendiente; se reintenta al entrar o al volver la conexión */ }
}
async function sincronizarTodo() {
  for (const c of CATEGORIAS) if (mapaDatos[c.id]) await sincronizarCategoria(c.id);
}
window.addEventListener("online", () => { if (sesion) sincronizarTodo(); });

/* ---------- Supabase (Auth + PostgREST, sin librerías) ---------- */
let sesion = leer("janstest_sb_session", null); // {access_token, refresh_token, expira}
async function sbFetch(ruta, opciones) {
  opciones = opciones || {};
  const headers = Object.assign({ apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    sesion ? { Authorization: "Bearer " + sesion.access_token } : {}, opciones.headers || {});
  let r = await fetch(SUPABASE_URL + ruta, Object.assign({}, opciones, { headers }));
  if (r.status === 401 && sesion && sesion.refresh_token && !opciones._reintento) {
    if (await refrescarSesion()) return sbFetch(ruta, Object.assign({}, opciones, { _reintento: true }));
  }
  if (!r.ok) {
    let msg = "Error " + r.status;
    try { const j = await r.json(); msg = j.msg || j.message || j.error_description || j.error || msg; } catch (e) {}
    throw new Error(msg);
  }
  const texto = await r.text();
  return texto ? JSON.parse(texto) : null;
}
function guardarSesionSb(datos) {
  sesion = { access_token: datos.access_token, refresh_token: datos.refresh_token,
    expira: Date.now() + (datos.expires_in || 3600) * 1000 };
  guardar("janstest_sb_session", sesion);
}
/* Recuperación automática: equivalente a supabase.auth.resetPasswordForEmail(email,
   { redirectTo: JANSTEST_WEB_URL }). En la API REST el redirect_to va como
   parámetro de la URL de /auth/v1/recover, no en el cuerpo. La URL debe estar
   permitida en Supabase > Authentication > URL Configuration (Site URL /
   Redirect URLs); si no lo está, Supabase usa la Site URL del proyecto. */
async function enviarCorreoRecuperacion(email) {
  await sbFetch("/auth/v1/recover?redirect_to=" + encodeURIComponent(JANSTEST_WEB_URL),
    { method: "POST", body: JSON.stringify({ email }) });
}
function correoValido(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}
/* Pantalla al volver desde el enlace del correo (type=recovery en el hash).
   La sesión temporal ya está guardada; solo falta la nueva contraseña. */
function vistaNuevaContrasena() {
  pararTemporizador(); quiz = null;
  pintarBarraUsuario();
  app.innerHTML = `
    <div class="card">
      <h2 style="margin-top:0">🔐 Elige tu nueva contraseña</h2>
      <p class="note">Has llegado desde el enlace de recuperación de tu correo.
      Escribe la nueva contraseña dos veces y pulsa guardar. Después entrarás
      directamente en JANSTEST con tu misma cuenta e historial.</p>
      <label for="recClave">Nueva contraseña (mínimo 6 caracteres)</label>
      <input id="recClave" type="password" autocomplete="new-password">
      <label for="recClave2">Repite la nueva contraseña</label>
      <input id="recClave2" type="password" autocomplete="new-password">
      <button class="btn naranja bloque" id="btnGuardarClave">Guardar mi nueva contraseña</button>
      <div id="recError"></div>
      <p class="note">Si no pediste este cambio, cierra esta página sin guardar:
      tu contraseña seguirá siendo la de antes.</p>
    </div>`;
  const guardar = async () => {
    const clave = document.getElementById("recClave").value;
    const clave2 = document.getElementById("recClave2").value;
    const err = document.getElementById("recError");
    const btn = document.getElementById("btnGuardarClave");
    if (clave.length < 6) { err.innerHTML = `<div class="error">La contraseña debe tener al menos 6 caracteres.</div>`; return; }
    if (clave !== clave2) { err.innerHTML = `<div class="error">Las dos contraseñas no coinciden. Escríbelas igual.</div>`; return; }
    btn.disabled = true;
    err.innerHTML = `<p class="note">Guardando tu nueva contraseña…</p>`;
    try {
      await sbFetch("/auth/v1/user", { method: "PUT", body: JSON.stringify({ password: clave }) });
      const yo = await sbFetch("/auth/v1/user");
      usuario = { id: yo.id };
      await cargarPerfilYDatos();
      pintarBarraUsuario();
      vistaCategorias();
      alert("Contraseña cambiada ✅ Ya estás dentro con tu cuenta de siempre.");
    } catch (e) {
      btn.disabled = false;
      err.innerHTML = `<div class="error">${esc(traducirErrorAuth(e.message))}
        Si el enlace ha caducado, vuelve a pedir otro desde «¿Olvidaste tu contraseña?».</div>
        <button class="btn bloque" id="btnVolverAcceso">Volver a entrar / pedir otro enlace</button>`;
      document.getElementById("btnVolverAcceso").onclick = () => {
        sesion = null; localStorage.removeItem("janstest_sb_session"); usuario = null;
        pintarBarraUsuario(); vistaAcceso();
      };
    }
  };
  document.getElementById("btnGuardarClave").onclick = guardar;
  document.getElementById("recClave2").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") guardar();
  });
  window.scrollTo(0, 0);
}
async function refrescarSesion() {
  try {
    const r = await fetch(SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: sesion.refresh_token }) });
    if (!r.ok) return false;
    guardarSesionSb(await r.json()); return true;
  } catch (e) { return false; }
}
async function cargarPerfilYDatos() {
  const perfiles = await sbFetch("/rest/v1/profiles?id=eq." + usuario.id + "&select=*");
  if (!perfiles.length) throw new Error("Tu perfil aún no existe. Si acabas de registrarte, confirma tu correo y vuelve a entrar.");
  const pf = perfiles[0];
  usuario = { id: pf.id, nombre: pf.nombre || pf.username, usuario: pf.username,
    email: pf.email, admin: !!pf.admin, activo: !!pf.activo, creado: pf.creado };
  if (!usuario.activo) throw new Error("Esta cuenta está desactivada por el administrador.");
  mapaDatos = leer(claveCacheDatos(), {});
  try {
    const filas = await sbFetch("/rest/v1/datos_categoria?user_id=eq." + usuario.id + "&select=categoria,historial,errores");
    for (const f of filas) mapaDatos[f.categoria] = { historial: f.historial || [], errores: f.errores || {} };
    guardarCacheLocal();
    if (leer("janstest_pendiente_" + usuario.id, false)) sincronizarTodo();
  } catch (e) { /* sin conexión: se usa la caché local */ }
}
function aleatorioSeguro(n) {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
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
  return `<div class="aviso">☁️ <strong>Cuenta en la nube:</strong> tu historial y tu
    banco de errores se guardan en tu cuenta y se sincronizan entre el móvil, el iPhone
    y la app Android. Sin conexión puedes seguir estudiando: se sincroniza al volver la red.</div>`;
}
function botonApk(enCuenta) {
  if (esApk) {
    // Ya está dentro de la app instalada: nada de descargar la APK otra vez.
    // La tarjeta de Actualizaciones vive solo en «Mi cuenta», no en la principal
    // (la comprobación automática al abrir sigue saltando si hay versión nueva).
    if (!enCuenta) return "";
    return `<div class="card"><h3>🔄 Actualizaciones</h3>
      <p class="note" style="margin:4px 0">${versionApk ? `Versión instalada: <strong>v${esc(versionApk)}</strong>.` : "Ya estás dentro de la app instalada."}
      Cada vez que abres la app se comprueba si hay una versión nueva y, si la hay,
      te salta el aviso para descargarla. Se instala encima sin perder tu cuenta ni tu historial.</p>
      <button class="btn bloque" onclick="buscarActualizaciones(this)">Buscar actualizaciones</button>
      <div id="actualizacionMsg"></div></div>`;
  }
  if (!esAndroid) return "";
  return `<div class="card"><strong>📱 Estás en Android:</strong> también tienes la app oficial,
    con las seis categorías dentro.
    <a class="btn naranja bloque" href="${APK_URL}">⬇️ Descargar la app Android (APK)</a>
    <p class="note">Descarga el archivo .apk, ábrelo y acepta instalar. Si ya la tienes,
    se actualiza encima sin perder tus datos. La misma cuenta de esta web sirve en la app: tu historial se sincroniza.</p></div>`;
}
function esVersionNueva(candidata, actual) {
  const a = String(candidata).split(".").map((n) => parseInt(n, 10) || 0);
  const b = String(actual).split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}
function avisoActualizacion(version) {
  if (document.getElementById("avisoActualizacion")) return;
  const div = document.createElement("div");
  div.id = "avisoActualizacion";
  div.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;" +
    "background:#0b3d91;color:#fff;border-radius:16px;padding:16px;" +
    "box-shadow:0 8px 30px rgba(0,0,0,.35);line-height:1.5";
  div.innerHTML = `<strong>🔄 Nueva versión de JANSTEST (v${esc(version)})</strong><br>
    Se instala encima de la v${esc(versionApk)} sin perder tu cuenta ni tu historial.
    <a class="btn naranja bloque" href="${APK_URL}">⬇️ Descargar la actualización</a>
    <button class="btn gris bloque" onclick="document.getElementById('avisoActualizacion').remove()">Ahora no</button>`;
  document.body.appendChild(div);
}
async function buscarActualizaciones(btn) {
  const msg = document.getElementById("actualizacionMsg");
  if (btn) { btn.disabled = true; btn.textContent = "Buscando…"; }
  try {
    const r = await fetch("https://api.github.com/repos/TES-JA-NAVARRO/JANSTEST/releases/latest",
      { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const ultima = String((await r.json()).tag_name || "").replace(/^v/, "");
    if (ultima && esVersionNueva(ultima, versionApk)) {
      avisoActualizacion(ultima);
      if (msg) msg.innerHTML = `<div class="ok">Hay una versión nueva (v${esc(ultima)}):
        descárgala desde el aviso de abajo.</div>`;
    } else if (msg) {
      msg.innerHTML = `<div class="ok">Ya tienes la última versión (v${esc(versionApk)}). ✅</div>`;
    }
  } catch (e) {
    if (msg) msg.innerHTML = `<div class="error">No se pudo comprobar ahora mismo.
      Revisa tu conexión y vuelve a intentarlo.</div>`;
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Buscar actualizaciones"; }
  }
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
  userBar.innerHTML = `<span>👤 ${esc(usuario.nombre)}${usuario.admin ? " (administrador)" : ""}</span>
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
async function cerrarSesion() {
  try { await sbFetch("/auth/v1/logout", { method: "POST" }); } catch (e) {}
  sesion = null; localStorage.removeItem("janstest_sb_session");
  usuario = null; categoria = null; datos = null; quiz = null; mapaDatos = {};
  pararTemporizador(); pintarBarraUsuario(); vistaAcceso();
}

/* ---------- Aviso legal / descargo ---------- */
function avisoLegalCorto() {
  return `<div class="aviso"><strong>⚖️ Herramienta privada y no oficial:</strong>
    JANSTEST no pertenece ni está avalada por el SAS o la Junta de Andalucía.
    Es material de práctica: puede contener errores y no garantiza aprobar ni obtener plaza.
    Verifica siempre convocatoria, temario, plazos y resultados en el BOJA y en los canales oficiales.
    <button class="enlaceLegal" type="button" data-legal>Leer aviso legal, condiciones y privacidad</button></div>`;
}
async function vistaLegal() {
  pararTemporizador(); quiz = null;
  app.innerHTML = `<div class="cargando">Cargando aviso legal…</div>`;
  try {
    const r = await fetch("legal.html", { cache: "no-store" });
    if (!r.ok) throw new Error("No se pudo cargar el aviso legal.");
    const doc = new DOMParser().parseFromString(await r.text(), "text/html");
    const legal = doc.getElementById("legal");
    app.innerHTML = `<button class="btn gris" id="btnVolverLegal">← Volver</button>
      <div class="card legalTexto">${legal ? legal.innerHTML : "Aviso legal no disponible."}</div>`;
    const volver = document.getElementById("btnVolverLegal");
    volver.onclick = () => usuario ? vistaCategorias() : vistaAcceso();
    app.querySelectorAll('a[href="./"]').forEach((a) => {
      a.onclick = (ev) => { ev.preventDefault(); volver.onclick(); };
    });
  } catch (e) {
    app.innerHTML = `<div class="card"><div class="error">${esc(e.message)}</div>
      <p><a href="legal.html" target="_blank" rel="noopener">Abrir aviso legal</a></p></div>`;
  }
  window.scrollTo(0, 0);
}
document.addEventListener("click", (ev) => {
  if (ev.target.closest("[data-legal]")) vistaLegal();
});

/* ---------- Acceso: login / registro en Supabase ---------- */
function vistaAcceso(mensaje, esError) {
  pararTemporizador(); quiz = null;
  app.innerHTML = `
    ${avisoLocal()}
    ${botonApk()}
    ${avisoLegalCorto()}
    <div class="card">
      <h2 style="margin-top:0">Entrar en JANSTEST</h2>
      <p class="note">Una sola cuenta para las seis categorías, con historial y banco de
      errores sincronizados entre dispositivos. La sesión se mantiene abierta en este dispositivo.</p>
      <div class="chips">
        <button class="chip sel" id="tabEntrar">Ya tengo cuenta</button>
        <button class="chip" id="tabRegistro">Registrarme</button>
      </div>
      <div id="formAcceso"></div>
      ${mensaje ? `<div class="${esError ? "error" : "ok"}">${esc(mensaje)}</div>` : ""}
    </div>
    ${esIOS ? guiaSafari() : ""}
    <div class="card"><h3>Cómo funciona</h3>
      <p>✅ Cuenta gratuita con historial privado y sincronizado<br>
      ✅ Banco de práctica de 30 preguntas por tema con justificación<br>
      ✅ Exámenes oficiales anteriores con anuladas y reservas<br>
      ✅ Simulacro oficial cronometrado y simulacro diario<br>
      ✅ Banco de errores y preguntas más repetidas con refuerzo</p></div>`;
  const form = document.getElementById("formAcceso");
  function pintarEntrar() {
    document.getElementById("tabEntrar").classList.add("sel");
    document.getElementById("tabRegistro").classList.remove("sel");
    form.innerHTML = `
      <label for="loginEmail">Correo electrónico</label>
      <input id="loginEmail" type="email" autocomplete="email" autocapitalize="none">
      <label for="loginClave">Contraseña</label>
      <input id="loginClave" type="password" autocomplete="current-password">
      <button class="btn bloque" id="btnEntrar">▶️ Entrar</button>
      <div id="accesoError"></div>
      <p class="note">¿Olvidaste tu contraseña?
      <a href="#" id="linkRecuperar">Te enviamos un correo para restablecerla</a>.</p>`;
    document.getElementById("linkRecuperar").onclick = async (ev) => {
      ev.preventDefault();
      const email = document.getElementById("loginEmail").value.trim().toLowerCase();
      const err = document.getElementById("accesoError");
      const enlace = document.getElementById("linkRecuperar");
      if (!email) { err.innerHTML = `<div class="error">Escribe primero tu correo arriba y luego pulsa el enlace.</div>`; return; }
      if (!correoValido(email)) { err.innerHTML = `<div class="error">Ese correo no parece válido. Revísalo y vuelve a intentarlo.</div>`; return; }
      enlace.style.pointerEvents = "none";
      err.innerHTML = `<p class="note">Enviando el correo de recuperación…</p>`;
      try {
        await enviarCorreoRecuperacion(email);
        err.innerHTML = `<div class="ok">📧 Si <strong>${esc(email)}</strong> tiene cuenta en JANSTEST,
          te llegará un correo con un enlace para elegir una contraseña nueva.
          Ábrelo y sigue los pasos. Si no lo ves, mira en correo no deseado / spam.</div>`;
      } catch (e) {
        err.innerHTML = `<div class="error">${esc(traducirErrorAuth(e.message))}</div>`;
      } finally {
        enlace.style.pointerEvents = "";
      }
    };
    document.getElementById("btnEntrar").onclick = async () => {
      const email = document.getElementById("loginEmail").value.trim().toLowerCase();
      const clave = document.getElementById("loginClave").value;
      const err = document.getElementById("accesoError");
      err.innerHTML = `<p class="note">Entrando…</p>`;
      try {
        const d = await sbFetch("/auth/v1/token?grant_type=password", { method: "POST",
          body: JSON.stringify({ email, password: clave }) });
        guardarSesionSb(d);
        usuario = { id: d.user.id };
        await cargarPerfilYDatos();
        pintarBarraUsuario(); vistaCategorias();
      } catch (e) {
        err.innerHTML = `<div class="error">${esc(traducirErrorAuth(e.message))}</div>`;
      }
    };
  }
  function pintarRegistro() {
    document.getElementById("tabRegistro").classList.add("sel");
    document.getElementById("tabEntrar").classList.remove("sel");
    form.innerHTML = `
      <label for="regNombre">Tu nombre</label>
      <input id="regNombre" autocomplete="name">
      <label for="regUsuario">Usuario</label>
      <input id="regUsuario" autocomplete="username" autocapitalize="none">
      <label for="regEmail">Correo electrónico</label>
      <input id="regEmail" type="email" autocomplete="email" autocapitalize="none">
      <label for="regEmail2">Repite tu correo electrónico</label>
      <input id="regEmail2" type="email" autocomplete="email" autocapitalize="none"
        placeholder="Escríbelo otra vez para confirmar que está bien">
      <p class="note">Escríbelo dos veces: es el correo con el que entrarás y
      al que te llegará el enlace si un día olvidas tu contraseña.</p>
      <label for="regClave">Contraseña (mínimo 6 caracteres)</label>
      <input id="regClave" type="password" autocomplete="new-password">
      <label for="regClave2">Repite la contraseña</label>
      <input id="regClave2" type="password" autocomplete="new-password">
      <label class="aceptacionLegal" for="regAceptaLegal">
        <input id="regAceptaLegal" type="checkbox">
        <span>He leído y acepto el <a href="legal.html" target="_blank" rel="noopener">aviso legal, el descargo de responsabilidad, las condiciones de uso y la privacidad</a>.
        Entiendo que JANSTEST es privado y no oficial, que puede contener errores y que no garantiza aprobar ni obtener plaza.
        Declaro que tengo al menos 14 años o autorización de mi representante legal.</span>
      </label>
      <button class="btn naranja bloque" id="btnRegistrar">Crear mi cuenta gratuita</button>
      <div id="accesoError"></div>`;
    document.getElementById("btnRegistrar").onclick = async () => {
      const nombre = document.getElementById("regNombre").value.trim();
      const nombreUsuario = document.getElementById("regUsuario").value.trim().toLowerCase();
      const email = document.getElementById("regEmail").value.trim().toLowerCase();
      const email2 = document.getElementById("regEmail2").value.trim().toLowerCase();
      const clave = document.getElementById("regClave").value;
      const clave2 = document.getElementById("regClave2").value;
      const err = document.getElementById("accesoError");
      if (!nombre || !nombreUsuario || !email || !email2) { err.innerHTML = `<div class="error">Escribe tu nombre, un usuario y tu correo dos veces.</div>`; return; }
      if (!correoValido(email)) { err.innerHTML = `<div class="error">Ese correo no parece válido. Revísalo.</div>`; return; }
      if (email !== email2) { err.innerHTML = `<div class="error">Los dos correos no coinciden. Escríbelos igual para confirmar que tu correo está bien.</div>`; return; }
      if (clave.length < 6) { err.innerHTML = `<div class="error">La contraseña debe tener al menos 6 caracteres.</div>`; return; }
      if (clave !== clave2) { err.innerHTML = `<div class="error">Las contraseñas no coinciden.</div>`; return; }
      if (!document.getElementById("regAceptaLegal").checked) { err.innerHTML = `<div class="error">Para crear la cuenta debes leer y aceptar el aviso legal, las condiciones de uso y la privacidad.</div>`; return; }
      err.innerHTML = `<p class="note">Creando tu cuenta…</p>`;
      try {
        const libre = await sbFetch("/rest/v1/rpc/usuario_disponible", { method: "POST",
          body: JSON.stringify({ u: nombreUsuario }) });
        if (!libre) { err.innerHTML = `<div class="error">Ese usuario ya existe. Elige otro.</div>`; return; }
        const d = await sbFetch("/auth/v1/signup", { method: "POST",
          body: JSON.stringify({ email, password: clave,
            data: { nombre, username: nombreUsuario, legal_aceptado_version: VERSION_LEGAL, legal_aceptado_fecha: new Date().toISOString() } }) });
        if (d.access_token) {
          guardarSesionSb(d);
          usuario = { id: d.user.id };
          await cargarPerfilYDatos();
          pintarBarraUsuario();
          vistaCategorias();
          alert("Registro completado ✅");
        } else {
          vistaAcceso("Registro completado ✅ Confirma tu cuenta desde el correo que te hemos enviado y después entra.");
        }
      } catch (e) {
        err.innerHTML = `<div class="error">${esc(traducirErrorAuth(e.message))}</div>`;
      }
    };
  }
  document.getElementById("tabEntrar").onclick = pintarEntrar;
  document.getElementById("tabRegistro").onclick = pintarRegistro;
  pintarEntrar();
  window.scrollTo(0, 0);
}
function traducirErrorAuth(msg) {
  const m = String(msg || "");
  if (/Invalid login credentials/i.test(m)) return "Correo o contraseña incorrectos.";
  if (/Email not confirmed/i.test(m)) return "Confirma tu cuenta desde el correo que te enviamos y vuelve a entrar.";
  if (/already registered|already exists/i.test(m)) return "Ese correo ya tiene cuenta. Entra con él o recupera la contraseña.";
  if (/permission denied/i.test(m)) return "Tu cuenta existe, pero faltan permisos en la base de datos para cargar tu perfil. El administrador debe ejecutar supabase-permisos.sql en Supabase y después entra con tu correo y contraseña (no te registres otra vez).";
  if (/schema cache|relation .* does not exist|table .* not found/i.test(m)) return "La base de datos aún no está creada. El administrador debe ejecutar el SQL de Supabase (supabase.sql).";
  if (/rate limit|too many|over_email_send_rate_limit/i.test(m)) return "Se han pedido demasiados correos en poco tiempo. Espera unos minutos y vuelve a intentarlo.";
  if (/same.*password|different from the old/i.test(m)) return "La nueva contraseña debe ser distinta de la anterior.";
  if (/weak|at least 6|password.*short/i.test(m)) return "Esa contraseña es demasiado corta o débil. Usa al menos 6 caracteres.";
  if (/expired|invalid.*token|otp_expired|access_denied/i.test(m)) return "Ese enlace de recuperación ha caducado o ya se ha usado.";
  if (/invalid.*email|email.*invalid|unable to validate email/i.test(m)) return "Ese correo no parece válido. Revísalo.";
  return m;
}
/* ---------- Selector de categoría ---------- */
function vistaCategorias() {
  pararTemporizador(); quiz = null; categoria = null; datos = null;
  const todo = mapaDatos || {};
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
    ${avisoLegalCorto()}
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

/* ---------- Mi cuenta ---------- */
function datosLocalesAntiguos() {
  // Cuentas/historial de la versión local anterior guardados en este dispositivo.
  const lista = leer(K_USERS, []); const todo = leer(K_DATA, {});
  return lista.map((u) => ({ id: u.id, nombre: u.nombre, usuario: u.usuario,
    datos: todo[u.id] || {} })).filter((u) =>
    Object.values(u.datos).some((c) => (c.historial || []).length || Object.keys(c.errores || {}).length));
}
function vistaCuenta() {
  const locales = datosLocalesAntiguos();
  app.innerHTML = `
    <button class="btn gris" onclick="vistaCategorias()">← Categorías</button>
    <h2>👤 Mi cuenta</h2>
    ${avisoLocal()}
    <div class="card">
      <p style="margin-top:0"><strong>${esc(usuario.nombre)}</strong> (@${esc(usuario.usuario)})${usuario.admin ? " · administrador" : ""}<br>
      <span class="note">${esc(usuario.email || "")} · cuenta creada el ${fechaCorta(usuario.creado)} ·
      historial sincronizado entre dispositivos.</span></p>
      <label for="nuevaClave">Cambiar mi contraseña</label>
      <input id="nuevaClave" type="password" autocomplete="new-password" placeholder="Nueva contraseña (mínimo 6)">
      <button class="btn bloque" id="btnCambiarClave">Cambiar contraseña</button>
      <div id="cuentaMsg"></div>
    </div>
    ${locales.length ? `<div class="card"><h3>⬆️ Importar historial local de este dispositivo</h3>
      <p class="note">En este dispositivo hay historial de la versión anterior sin nube.
      Puedes subirlo a tu cuenta (se fusiona con lo que ya tengas, sin duplicar tests).</p>
      <label for="localSel">Historial local de</label>
      <select id="localSel">${locales.map((u) =>
        `<option value="${esc(u.id)}">${esc(u.nombre)} (@${esc(u.usuario)})</option>`).join("")}</select>
      <button class="btn verde bloque" id="btnImportarLocal">Subir a mi cuenta</button>
      <div id="importarMsg"></div></div>` : ""}
    <div class="card"><h3>Copia de seguridad</h3>
      <p class="note">Descarga un archivo con tu historial y banco de errores de todas
      las categorías, por si quieres guardarlo aparte.</p>
      <button class="btn verde bloque" id="btnExportar">⬇️ Descargar mi copia</button>
    </div>
    <div class="card"><h3>⚖️ Aviso legal y privacidad</h3>
      <p class="note">JANSTEST es una herramienta privada y no oficial. Consulta el descargo de responsabilidad,
      las condiciones de uso, la propiedad intelectual y cómo se tratan tus datos en Supabase. Para ejercer tus derechos de protección de datos o pedir la rectificación de tus datos, escribe a <a href="mailto:pkbuscador@gmail.com">pkbuscador@gmail.com</a>.</p>
      <button class="btn gris bloque" type="button" data-legal>Leer aviso legal, condiciones y privacidad</button>
    </div>
    ${botonApk(true)}
    ${esApk ? "" : guiaSafari()}`;
  document.getElementById("btnCambiarClave").onclick = async () => {
    const clave = document.getElementById("nuevaClave").value;
    const msg = document.getElementById("cuentaMsg");
    if (clave.length < 6) { msg.innerHTML = `<div class="error">Mínimo 6 caracteres.</div>`; return; }
    try {
      await sbFetch("/auth/v1/user", { method: "PUT", body: JSON.stringify({ password: clave }) });
      msg.innerHTML = `<div class="ok">Contraseña cambiada.</div>`;
    } catch (e) { msg.innerHTML = `<div class="error">${esc(traducirErrorAuth(e.message))}</div>`; }
  };
  const bi = document.getElementById("btnImportarLocal");
  if (bi) bi.onclick = async () => {
    const elegido = locales.find((u) => u.id === document.getElementById("localSel").value);
    const msg = document.getElementById("importarMsg");
    msg.innerHTML = `<p class="note">Subiendo…</p>`;
    try {
      for (const c of CATEGORIAS) {
        const viejo = elegido.datos[c.id]; if (!viejo) continue;
        const dc = datosCategoria(c.id);
        const claves = new Set((dc.historial || []).map((t) => t.fecha + "|" + t.titulo));
        for (const t of viejo.historial || [])
          if (!claves.has(t.fecha + "|" + t.titulo)) dc.historial.push(t);
        dc.historial.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
        for (const [uid, e] of Object.entries(viejo.errores || {})) {
          const prev = dc.errores[uid];
          if (!prev || (e.fallos || 0) > (prev.fallos || 0)) dc.errores[uid] = e;
        }
        mapaDatos[c.id] = dc;
      }
      guardarCacheLocal();
      await sincronizarTodo();
      msg.innerHTML = `<div class="ok">Historial local subido a tu cuenta y sincronizado ✅</div>`;
    } catch (e) { msg.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
  };
  document.getElementById("btnExportar").onclick = () => {
    const copia = { app: "JANSTEST-Web", fecha: new Date().toISOString(),
      usuario: usuario.usuario, datos: mapaDatos };
    const blob = new Blob([JSON.stringify(copia)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "janstest-mi-copia-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click(); URL.revokeObjectURL(a.href);
  };
  window.scrollTo(0, 0);
}

/* ---------- Administración (solo administrador) ---------- */
async function vistaAdmin() {
  if (!usuario || !usuario.admin) { vistaCategorias(); return; }
  app.innerHTML = `<div class="cargando">Cargando usuarios…</div>`;
  let lista = [], conteos = {};
  try {
    lista = await sbFetch("/rest/v1/profiles?select=*&order=creado.asc");
    const filas = await sbFetch("/rest/v1/datos_categoria?select=user_id,historial");
    for (const f of filas) conteos[f.user_id] = (conteos[f.user_id] || 0) + (f.historial || []).length;
  } catch (e) {
    app.innerHTML = `<div class="card"><div class="error">${esc(traducirErrorAuth(e.message))}</div>
      <button class="btn bloque" onclick="vistaCategorias()">← Categorías</button></div>`;
    return;
  }
  app.innerHTML = `
    <button class="btn gris" onclick="vistaCategorias()">← Categorías</button>
    <h2>🛠️ Administración de usuarios</h2>
    <p class="note">${lista.length} cuenta(s) registradas en JANSTEST. Desactivar impide
    entrar y sincronizar; eliminar borra el perfil, su historial y su banco de errores.
    El restablecimiento de contraseña llega al correo del usuario.</p>
    <div class="card">
    ${lista.map((u) => {
      const yo = u.id === usuario.id;
      return `<div class="lista-item"><div>
        <strong>${esc(u.nombre || u.username)}</strong> (@${esc(u.username)})${u.admin ? " · admin" : ""}${yo ? " · tú" : ""}
        ${u.activo ? "" : ' · <span style="color:#c62828;font-weight:800">desactivado</span>'}<br>
        <span class="note">${esc(u.email || "")} · creado el ${fechaCorta(u.creado)} · ${conteos[u.id] || 0} test(s)</span></div>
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
      const u = lista.find((x) => x.id === b.dataset.reset);
      try {
        await enviarCorreoRecuperacion(u.email);
        msg.innerHTML = `<div class="ok">Correo de restablecimiento enviado a <strong>${esc(u.email)}</strong>.</div>`;
      } catch (e) { msg.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
    };
  });
  app.querySelectorAll("[data-activo]").forEach((b) => {
    b.onclick = async () => {
      const u = lista.find((x) => x.id === b.dataset.activo);
      try {
        await sbFetch("/rest/v1/profiles?id=eq." + u.id, { method: "PATCH",
          body: JSON.stringify({ activo: !u.activo }) });
        vistaAdmin();
      } catch (e) { msg.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
    };
  });
  app.querySelectorAll("[data-borrar]").forEach((b) => {
    b.onclick = async () => {
      const u = lista.find((x) => x.id === b.dataset.borrar);
      if (!confirm("¿Eliminar a " + (u.nombre || u.username) + " (@" + u.username + ") y todo su historial? No se puede deshacer.")) return;
      try {
        await sbFetch("/rest/v1/profiles?id=eq." + u.id, { method: "DELETE" });
        vistaAdmin();
      } catch (e) { msg.innerHTML = `<div class="error">${esc(e.message)}</div>`; }
    };
  });
  window.scrollTo(0, 0);
}

/* ---------- Arranque ---------- */
(async function arrancar() {
  const pie = document.querySelector("footer");
  if (pie && !document.getElementById("versionWeb")) {
    const p = document.createElement("p"); p.id = "versionWeb";
    p.textContent = "JANSTEST Web v" + VERSION_WEB + (esApk ? " · dentro de la app" : "");
    pie.appendChild(p);
  }
  if ("serviceWorker" in navigator) {
    let recargando = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (recargando || sessionStorage.getItem("janstest_sw_reload_v12")) return;
      recargando = true; sessionStorage.setItem("janstest_sw_reload_v12", "1");
      location.reload();
    });
    navigator.serviceWorker.register("sw.js?v=12", { updateViaCache: "none" })
      .then(function (reg) { return reg.update(); }).catch(function () {});
  }
  // Dentro de la APK: comprobación automática de actualización al abrir;
  // si hay versión nueva salta el aviso con la descarga.
  if (esApk) buscarActualizaciones(null);
  // Enlace de recuperación/confirmación: Supabase vuelve con tokens en el hash,
  // o con error=... si el enlace caducó o ya se usó.
  if (location.hash.includes("access_token=") || location.hash.includes("error=")) {
    const params = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, "", location.pathname + location.search);
    if (params.get("error")) {
      sesion = null; localStorage.removeItem("janstest_sb_session"); usuario = null;
      pintarBarraUsuario();
      vistaAcceso("Ese enlace ha caducado o ya se ha usado. Escribe tu correo y pulsa " +
        "«Te enviamos un correo para restablecerla» para pedir uno nuevo.", true);
      return;
    }
    guardarSesionSb({ access_token: params.get("access_token"),
      refresh_token: params.get("refresh_token"),
      expires_in: parseInt(params.get("expires_in") || "3600", 10) });
    if (params.get("type") === "recovery") {
      usuario = null;
      vistaNuevaContrasena();
      return;
    }
  }
  if (sesion && sesion.access_token) {
    try {
      if (Date.now() > sesion.expira - 60000) await refrescarSesion();
      const yo = await sbFetch("/auth/v1/user");
      usuario = { id: yo.id };
      await cargarPerfilYDatos();
      pintarBarraUsuario(); vistaCategorias();
      return;
    } catch (e) {
      sesion = null; localStorage.removeItem("janstest_sb_session"); usuario = null;
    }
  }
  pintarBarraUsuario(); vistaAcceso();
})();
