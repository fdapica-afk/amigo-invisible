/**
 * AMIGO INVISIBLE · Conexión con Google
 * --------------------------------------
 * Pega este código en script.google.com estando dentro del Gmail del sorteo.
 * Guarda los datos en Google Drive, envía todos los correos desde ese Gmail,
 * atiende el cuestionario y la página "rasca y descubre", y hace las tareas
 * automáticas (recordatorios, sorteos programados, el correo de después del reparto...).
 *
 * Para actualizar basta con pulsar "Actualizar Google" en la app: coge este archivo de GitHub.
 * Solo si hay que pegarlo a mano:
 *  1) Cambia la CLAVE de abajo por tu contraseña (la misma de la app).
 *  2) Guarda 💾, elige la función darPermisos y pulsa ▶ Ejecutar (acepta los permisos nuevos).
 *  3) Implementar → Gestionar implementaciones → ✏️ → Versión: Nueva versión → Implementar.
 *  4) En la app: ⚙️ Ajustes → Tareas automáticas → Activar.
 */
const CLAVE = 'cambia-esta-clave';

const VERSION = '3.15';
const ARCHIVO = 'amigo-invisible-datos.json';
const MAX_PREGUNTAS = 15;          // por persona y año

/* ============================================================
   ENTRADA
   ============================================================ */
function doGet(e) {
  const c = codigoInstalado(); if (c) return c.doGet(e);
  const p = (e && e.parameter) || {};
  if (p.t) return paginaAntigua(p.t);   // enlaces antiguos del cuestionario
  return responder(atender(p));
}
function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents); } catch (err) { return responder({ ok: false, error: 'Petición no válida' }); }
  if (p.accion === 'actualizarCodigo' && !CARGADO()) return responder(actualizarCodigo(p));   // siempre lo hace el código pegado: si una versión sale mal, se arregla con otra
  const c = codigoInstalado(); if (c) return c.doPost(e);
  return responder(atender(p));
}
function responder(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ============================================================
   ACTUALIZARSE DESDE LA APP
   El código pegado en Google coge de GitHub la versión nueva, la prueba y la guarda en el Drive del sorteo.
   Desde entonces atiende la nueva. Si no se pudiera cargar, sigue atendiendo la pegada.
   ============================================================ */
const URL_CODIGO = 'https://fdapica-afk.github.io/amigo-invisible/Codigo-Google.gs';
const ARCHIVO_CODIGO = 'amigo-invisible-codigo.txt';
const LINEA_CLAVE = "const CLAVE = 'cambia-esta-" + "clave';";
const CARGADO = () => typeof CLAVE_PEGADA !== 'undefined';   // esta copia es la descargada, no la pegada
function masNueva(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
/* Prepara el código descargado con la clave de aquí (en GitHub, que es público, no está la clave) */
function cargarCodigo(txt) {
  const f = eval('(function (CLAVE_PEGADA) {\n' + txt.replace(LINEA_CLAVE, () => 'const CLAVE = CLAVE_PEGADA;') +
    '\nreturn { version: VERSION, doGet: doGet, doPost: doPost, tareas: tareas, atender: atender };\n})');
  return f(CLAVE);
}
function codigoInstalado() {
  if (CARGADO()) return null;
  try {
    const v = PROPS().getProperty('codigo_version');
    if (!v || !masNueva(v, VERSION)) return null;
    const clave = 'codigo_' + PROPS().getProperty('codigo_f');
    let txt = null; try { txt = CacheService.getScriptCache().get(clave); } catch (e) {}
    if (!txt) {
      txt = DriveApp.getFilesByName(ARCHIVO_CODIGO).next().getBlob().getDataAsString();
      try { CacheService.getScriptCache().put(clave, txt, 21600); } catch (e) {}
    }
    const c = cargarCodigo(txt);
    return c.version === v ? c : null;
  } catch (e) { return null; }
}
function actualizarCodigo(p) {
  if (CLAVE === 'cambia-esta-clave') return { ok: false, error: 'Falta poner tu clave en el código de Google' };
  if (p.clave !== CLAVE) return { ok: false, error: 'Clave incorrecta' };
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    const r = UrlFetchApp.fetch(URL_CODIGO + '?t=' + Date.now(), { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('GitHub no responde ahora. Inténtalo dentro de unos minutos');
    const txt = r.getContentText('UTF-8'), v = (txt.match(/^const VERSION = '([\d.]+)';/m) || [])[1];
    if (!v || txt.split(LINEA_CLAVE).length !== 2) throw new Error('El código de GitHub no es válido');
    if (p.version && v !== p.version) throw new Error('GitHub todavía no tiene la versión nueva. Inténtalo dentro de unos minutos');
    const puesta = PROPS().getProperty('codigo_version');
    if (masNueva(VERSION, v) || (puesta && masNueva(puesta, v))) throw new Error('El código de GitHub es más antiguo que el tuyo');
    // Antes de guardarlo se comprueba que arranca y que lee los datos
    const c = cargarCodigo(txt), e = c.atender({ accion: 'estado', clave: CLAVE }), l = c.atender({ accion: 'leer', clave: CLAVE });
    if (c.version !== v || !e.ok || e.version !== v || !l.ok) throw new Error('El código nuevo no ha pasado la prueba. Sigue funcionando el de antes');
    ponerArchivo(ARCHIVO_CODIGO, txt);
    PROPS().setProperty('codigo_f', String(Date.now())); PROPS().setProperty('codigo_version', v);
    return { ok: true, instalada: v };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  } finally { lock.releaseLock(); }
}

/* Acciones públicas: las usan los familiares con su enlace secreto (sin clave) */
const PUBLICAS = {
  cuestionario: p => datosCuestionario(p.t),
  responder:    p => { guardarRespuestas(p.t, p.raw || {}, p.lista || [], p.ideas); return { ok: true }; },
  amigo:        p => datosAmigo(p.k),
  revelar:      p => { marcarLeido(p.k); return { ok: true }; },
  preguntar:    p => preguntar(p.k, p.texto),
  pregunta:     p => verPregunta(p.k, p.q),
  contestar:    p => contestar(p.k, p.q, p.texto),
  recibido:     p => guardarRecibido(p.k, p.que, p.gusto),
  asistencia:   p => guardarAsistencia(p.k, p.r),
  juego:        p => datosJuego(p.k),
  adivinar:     p => adivinar(p.k, p.quien),
  votacion:     p => datosVotacion(p.t),
  votar:        p => { guardarVoto(p.t, p.voto || {}); return datosVotacion(p.t); },
};

function atender(p) {
  try {
    if (PUBLICAS[p.accion]) return PUBLICAS[p.accion](p);
    if (CLAVE === 'cambia-esta-clave') return { ok: false, error: 'Falta poner tu clave en el código de Google' };
    if (p.clave !== CLAVE) return { ok: false, error: 'Clave incorrecta' };
    switch (p.accion) {
      case 'leer':              return { ok: true, datos: leer() };
      case 'guardar':           return guardar(p.datos, p.base);
      case 'enviarAjuste':      return enviarAjuste(p.sid, p.anio);
      case 'enviar':            correo(p.to, p.subject, p.message, p.html); return { ok: true };
      case 'enviarResultado':   return enviarResultado(p.sid, p.anio, p.pid);
      case 'enviarCuestionario':return enviarCuestionario(p.sid, p.pid, false);
      case 'enviarSorteo':      return enviarSorteo(p.sid, p.anio);
      case 'enviarCuestionarios': return enviarCuestionarios(p.sid, p.pids || []);
      case 'prueba':            return correoPrueba(p.to, p.sid);
      case 'activarPreguntas':  return activarPreguntas(p.sid);
      case 'encuestaRegalo':    return enviarTrasReparto(p.sid, ['regalo']);     // apps sin actualizar
      case 'enviarAdivinar':    return enviarTrasReparto(p.sid, ['adivinar']);   // apps sin actualizar
      case 'enviarTrasReparto': return enviarTrasReparto(p.sid);
      case 'preguntarAsistencia': return preguntarAsistencia(p.sid);
      case 'enviarVotacion':    return enviarVotacion(p.sid);
      case 'plantillas':        return { ok: true, efectivos: cuestionarios(leer()), defecto: CUESTIONARIOS };
      case 'estadisticas':      return estadisticas(p.sid);
      case 'estado':            return estado();
      case 'instalarTareas':    instalarTareas(); return estado();
      case 'limpiar':           return { ok: true, borrados: limpiarEnviados(true) };
      case 'cuota':             return { ok: true, restantes: MailApp.getRemainingDailyQuota() };
      default:                  return { ok: true, hola: 'Conexión correcta 🎄', version: VERSION };
    }
  } catch (err) {
    return { ok: false, error: sinCupo(err) ? 'Google no deja enviar más correos hoy. Inténtalo mañana.' : String(err && err.message || err) };
  }
}

/* ============================================================
   DATOS EN DRIVE
   ============================================================ */
function archivo() {
  const it = DriveApp.getFilesByName(ARCHIVO);
  return it.hasNext() ? it.next() : null;
}
function leer() {
  const f = archivo();
  if (!f) return restaurarCopia(null);
  try { return JSON.parse(f.getBlob().getDataAsString()); } catch (e) {}
  Utilities.sleep(1500);   // por si justo se estaba guardando
  const txt = archivo().getBlob().getDataAsString();
  try { return JSON.parse(txt); } catch (e) { return restaurarCopia(txt); }
}

/* ---------- Copia automática en el mismo Drive: una por día de la semana ---------- */
const nombreCopia = n => 'amigo-invisible-copia-' + n + '.json';
const hoyTexto = () => { const f = new Date(); return f.getFullYear() + '-' + (f.getMonth() + 1) + '-' + f.getDate(); };
function ponerArchivo(nombre, txt) {
  const it = DriveApp.getFilesByName(nombre);
  if (it.hasNext()) it.next().setContent(txt); else DriveApp.createFile(nombre, txt, 'application/json');
}
function hacerCopia(d) {
  try {
    if (!d || !(d.sorteos || []).some(s => (s.personas || []).length)) return;   // nunca se pisa una copia buena con datos vacíos
    ponerArchivo(nombreCopia(new Date().getDay() + 1), JSON.stringify(Object.assign({}, d, { copiaDe: Date.now() })));
    PROPS().setProperty('copia_dia', hoyTexto()); PROPS().setProperty('copia_f', ahoraISO()); PROPS().deleteProperty('copia_pendiente');
  } catch (e) {}   // si falla la copia, la app sigue igual
}
/* Los datos no se pueden leer: se recupera la copia más reciente. Lo dañado se guarda aparte */
function restaurarCopia(danado) {
  let mejor = null;
  for (let n = 1; n <= 7; n++) try {
    const it = DriveApp.getFilesByName(nombreCopia(n)); if (!it.hasNext()) continue;
    const c = JSON.parse(it.next().getBlob().getDataAsString());
    if (c.sorteos && (!mejor || c.copiaDe > mejor.copiaDe)) mejor = c;
  } catch (e) {}
  if (!mejor) { if (danado === null) return null; throw new Error('El archivo de datos está dañado y no hay copia'); }
  if (danado) ponerArchivo('amigo-invisible-danado.json', danado);
  mejor.restauradoDe = mejor.revApp || 0; mejor.restaurado = ahoraISO(); mejor.revApp = Date.now(); delete mejor.copiaDe;
  escribir(mejor);
  return mejor;
}
function escribir(datos) {
  const txt = JSON.stringify(datos);
  const f = archivo();
  if (f) f.setContent(txt); else DriveApp.createFile(ARCHIVO, txt, 'application/json');
}
/* Lee, cambia y guarda con candado (para que dos cambios a la vez no se pisen) */
function conDatos(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const d = leer();
    const r = fn(d);
    d.rev = Date.now();
    escribir(d);
    return r;
  } finally { lock.releaseLock(); }
}

/* Guarda lo que manda la app sin perder lo que haya cambiado Google mientras tanto
   (respuestas del cuestionario, correos enviados, leídos, regalos, tareas hechas). */
function guardar(datos, base) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const actual = leer(), rv = (actual && actual.revApp) || 0;
    // Otro móvil ha guardado desde que este leyó los datos: se le devuelven para que junte los cambios
    if (actual && base !== undefined && base !== rv) return { ok: true, conflicto: true, datos: actual };
    if (actual && actual.sorteos && datos && datos.sorteos) mezclar(actual, datos);
    datos.revApp = Math.max(Date.now(), rv + 1);
    escribir(datos);
    if (PROPS().getProperty('copia_dia') !== hoyTexto()) hacerCopia(datos);
    return { ok: true, revApp: datos.revApp };
  } finally { lock.releaseLock(); }
}
function mezclar(actual, nuevo) {
  const pAct = {}, sAct = {};
  actual.sorteos.forEach(s => { sAct[s.id] = s; (s.personas || []).forEach(p => { pAct[p.id] = p; }); });
  nuevo.sorteos.forEach(s => {
    (s.personas || []).forEach(p => {
      const a = pAct[p.id]; if (!a) return;
      if (a.respondido && (!p.respondido || a.respondido > p.respondido)) { p.respuestas = a.respuestas; p.respondido = a.respondido; }
      if ((a.ideasAt || '') > (p.ideasAt || '')) { p.ideas = a.ideas; p.ideasAt = a.ideasAt; }
      if (a.regalos) p.regalos = a.regalos;
      if (a.cuestEnviado && (!p.cuestEnviado || a.cuestEnviado > p.cuestEnviado)) p.cuestEnviado = a.cuestEnviado;
      if (a.asistencia && (!p.asistencia || (a.asistencia.f || '') > (p.asistencia.f || ''))) p.asistencia = a.asistencia;
    });
    const sa = sAct[s.id]; if (!sa) return;
    (s.recordatorios || []).forEach(r => { const ra = (sa.recordatorios || []).find(x => x.fecha === r.fecha); if (ra && ra.hecho) { r.hecho = ra.hecho; r.enviados = ra.enviados; } });
    const pedido = (sa.encuestaRegalo || {}).hecho;   // cuándo salió "¿qué te regalaron?": lo apunta Google
    if (pedido && pedido > ((s.encuestaRegalo || {}).hecho || '')) s.encuestaRegalo = Object.assign({}, s.encuestaRegalo || {}, { hecho: pedido });
    if (s.vispera && sa.vispera && sa.vispera.hecho && s.vispera.cuando === sa.vispera.cuando) s.vispera.hecho = sa.vispera.hecho;
    if (sa.asistenciaPreguntada && !s.asistenciaPreguntada) s.asistenciaPreguntada = sa.asistenciaPreguntada;
    if (sa.votacion && s.votacion && sa.votacion.id === s.votacion.id) {   // los votos los escribe Google
      s.votacion.votos = Object.assign({}, s.votacion.votos || {}, sa.votacion.votos || {});
      if (sa.votacion.enviada && !s.votacion.enviada) s.votacion.enviada = sa.votacion.enviada;
    }
    (s.historial || []).forEach(h => {
      const ha = (sa.historial || []).find(x => (h.id && x.id === h.id) || (!h.id && x.anio === h.anio && x.enc === h.enc));
      if (!ha) return;
      if (h.estado === 'programado' && ha.estado !== 'programado') { Object.keys(h).forEach(k => { delete h[k]; }); Object.assign(h, ha); return; }   // ya ha empezado a enviarse
      if (ha.adivina) h.adivina = ha.adivina;   // cuándo empezó el juego de adivinar: lo apunta Google
      if (ha.enc !== h.enc) return;   // la app ha reajustado el sorteo (altas/bajas): manda lo de la app
      h.enviados = Object.assign({}, h.enviados || {}, ha.enviados || {});
      h.leidos = Object.assign({}, h.leidos || {}, ha.leidos || {});
      if (ha.estado) h.estado = ha.estado;   // el estado del envío lo lleva Google
      ['intentos', 'enviandoDesde', 'porAvisar', 'avisarDesde'].forEach(k => { if (ha[k] === undefined) delete h[k]; else h[k] = ha[k]; });
      if (ha.preguntasEnviadas) h.preguntasEnviadas = ha.preguntasEnviadas;
    });
  });
}

/* ============================================================
   UTILIDADES
   ============================================================ */
const PROPS = () => PropertiesService.getScriptProperties();
const ahoraISO = () => new Date().toISOString();
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enlazar = t => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#2c7fb8">$1</a>');
const emailValido = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || ''));
const listaIdeas = t => String(t || '').split(/\n|;|•/).map(x => x.replace(/^\s*[-*·]\s*/, '').trim()).filter(Boolean);
/* La temporada va de julio a junio: lo respondido en diciembre sigue valiendo en enero (Reyes) */
const anioTemporada = () => { const f = new Date(); return f.getMonth() >= 6 ? f.getFullYear() : f.getFullYear() - 1; };
const respondidoEsteAnio = p => String(p.respondido || '') >= anioTemporada() + '-07-01';
const repartoPasado = s => { const f = s.evento && s.evento.fecha; return !!f && Date.parse(f + 'T23:59:59') < Date.now(); };
const sinCupo = e => /too many times|limit exceeded|quota/i.test(String(e && e.message || e));

function correo(to, subject, texto, html) {
  MailApp.sendEmail({ to: to, subject: subject, body: texto, htmlBody: html, name: 'Amigo invisible' });
}

/* Resultados codificados (igual que en la app) */
function keyBytes(salt) { const out = []; let h = 2166136261; for (let i = 0; i < 256; i++) { h ^= salt.charCodeAt(i % salt.length) + i; h = Math.imul(h, 16777619) >>> 0; out.push(h & 255); } return out; }
function dec(str, salt) {
  try {
    const k = keyBytes(salt), raw = Utilities.base64Decode(str);
    const out = raw.map((b, i) => { const v = (b & 255) ^ k[i % k.length]; return v > 127 ? v - 256 : v; });
    return JSON.parse(Utilities.newBlob(out).getDataAsString('UTF-8'));
  } catch (e) { return {}; }
}

function buscarSorteo(d, sid) { return (d.sorteos || []).find(s => s.id === sid); }
function opciones(s) { const o = s.opciones || {}; return { tema: (o.tema === 'cumple' ? 'invierno' : o.tema) || 'navidad', rasca: o.rasca !== false, preguntas: o.preguntas !== false }; }
/* Dos sorteos del mismo año (Reyes en enero y Navidad en diciembre) se guardan como 2027 y 2027.1; se enseña solo el año */
const soloAnio = a => Math.floor(+a || 0);
const deTemporada = h => h.creado ? h.creado >= anioTemporada() + '-07-01' : h.anio >= anioTemporada();
/* El sorteo ya enviado más reciente de esta temporada (no cuenta uno programado que aún no se ha mandado, ni los de otros años) */
function registroActual(s) {
  return (s.historial || []).filter(h => h.estado !== 'programado' && deTemporada(h)).sort((a, b) => b.anio - a.anio)[0] || null;
}
function fechaTexto(ev) {
  if (!ev || !ev.fecha) return 'por decidir';
  const d = new Date(ev.fecha + 'T12:00:00');
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  let t = dias[d.getDay()] + ', ' + d.getDate() + ' de ' + meses[d.getMonth()] + ' de ' + d.getFullYear();
  if (ev.hora) t += ' a las ' + ev.hora;
  return t;
}
/* Presupuesto: mínimo y/o máximo. Solo mínimo → "mínimo 25 €"; los dos → "entre 25 y 50 €" */
function presupuestoTexto(ev){
  ev = ev || {};
  const n = v => String(v == null ? '' : v).trim().replace(/\s*€$/, '');
  const e = v => /\d$/.test(v) ? v + ' €' : v;
  const mn = n(ev.presMin), mx = n(ev.presMax);
  if (mn && mx) return 'entre ' + mn + ' y ' + e(mx);
  if (mn) return 'mínimo ' + e(mn);
  if (mx) return 'máximo ' + e(mx);
  const p = n(ev.presupuesto); return p ? e(p) : 'sin límite';
}
function enlacePagina(d, pagina, params) {
  const base = String(d.appUrl || '').replace(/[^/]*$/, '');
  const q = Object.keys(params).map(k => k + '=' + encodeURIComponent(params[k])).join('&');
  return base + pagina + '?' + q + '&u=' + encodeURIComponent(d.scriptUrl || ScriptApp.getService().getUrl());
}

/* ---------- Enlaces secretos (se guardan aparte, la app no los ve) ---------- */
function secretoDe(sid, pid) {
  const props = PROPS();
  let k = props.getProperty('pid_' + pid);
  if (!k) {
    k = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('pid_' + pid, k);
    props.setProperty('sec_' + k, JSON.stringify({ s: sid, p: pid }));
  }
  return k;
}
function porSecreto(d, k) {
  if (!k) return null;
  const v = PROPS().getProperty('sec_' + k);
  if (!v) return null;
  const o = JSON.parse(v);
  // Se busca a la persona en todos los sorteos (por si se ha cambiado de sorteo)
  const orden = [buscarSorteo(d, o.s)].concat(d.sorteos || []).filter(Boolean);
  for (const s of orden) { const p = (s.personas || []).find(x => x.id === o.p); if (p) return { s: s, p: p }; }
  return null;
}

/* ============================================================
   TEMAS Y CORREOS
   ============================================================ */
const TEMAS = {
  navidad: { emoji: '✨', titulo: 'Amigo invisible', fondo: '#14213d', cab: '#1d2d50', cabTexto: '#e5c07b', acento: '#e5c07b', claro: '#c9d3e6', papel: '#fbf8f1', tinta: '#1d2d50', nombre: '#b08a3e', fiesta: '¡Feliz Navidad!' },   // Noche dorada
  reyes:   { emoji: '👑', titulo: 'Amigo invisible de Reyes', fondo: '#211a44', cab: '#6b3fa0', acento: '#e9b44c', claro: '#ffd666', papel: '#fbf6ff', tinta: '#2a1840', fiesta: '¡Felices Reyes!' },
  invierno:{ emoji: '❄️', titulo: 'Amigo invisible de invierno', fondo: '#0b1530', cab: '#132147', cabTexto: '#8fe8cf', acento: '#5fd3b0', claro: '#e6f6ff', papel: '#eef4ff', tinta: '#0b1530', nombre: '#2f8f7a', fiesta: '¡Feliz invierno!' },   // Aurora boreal
  papanoel:{ emoji: '🎅', titulo: 'Amigo invisible', fondo: '#6d1220', cab: '#a3202f', acento: '#f4c95d', claro: '#fff0d0', papel: '#fff8f3', tinta: '#4a0f18', nombre: '#a3202f', fiesta: '¡Feliz Navidad!' },
  bosque:  { emoji: '🎄', titulo: 'Amigo invisible', fondo: '#0f3324', cab: '#1f6b3f', acento: '#e8b84b', claro: '#f6e7b0', papel: '#f7faf2', tinta: '#12301f', nombre: '#1f6b3f', fiesta: '¡Feliz Navidad!' },
  muneco:  { emoji: '⛄', titulo: 'Amigo invisible', fondo: '#1d5077', cab: '#1d5f8f', acento: '#ffb066', claro: '#e4f2fc', papel: '#f6fbff', tinta: '#123a57', nombre: '#1d5f8f', fiesta: '¡Feliz Navidad!' },
  dulces:  { emoji: '🍬', titulo: 'Amigo invisible', fondo: '#5c1f45', cab: '#b02e66', acento: '#ff9fc4', claro: '#ffe3ef', papel: '#fff6fa', tinta: '#4a1836', nombre: '#b02e66', fiesta: '¡Dulce Navidad!' },
  chimenea:{ emoji: '🧦', titulo: 'Amigo invisible', fondo: '#2b1d18', cab: '#a5421a', acento: '#f59a3c', claro: '#ffd9a0', papel: '#fff7ec', tinta: '#3a241a', nombre: '#a5421a', fiesta: '¡Feliz Navidad!' },
  belen:   { emoji: '🌟', titulo: 'Amigo invisible', fondo: '#0d3b45', cab: '#14606e', acento: '#f0cf7a', claro: '#fff0bf', papel: '#fdf8ec', tinta: '#0e3640', nombre: '#8d5a1b', fiesta: '¡Feliz Navidad!' },
};
const tema = s => TEMAS[opciones(s).tema] || TEMAS.navidad;

function marco(t, titulo, sub, cuerpo) {
  return '<div style="background:' + t.fondo + ';padding:24px 12px;font-family:Georgia,\'Times New Roman\',serif">' +
    '<div style="max-width:480px;margin:0 auto;background:' + t.papel + ';border-radius:18px;overflow:hidden;border:3px solid ' + t.acento + '">' +
    '<div style="background:' + t.cab + ';color:' + (t.cabTexto || '#fff') + ';text-align:center;padding:18px 12px;font-size:24px;letter-spacing:1px;border-bottom:2px solid ' + t.acento + '">' + titulo +
    '<div style="font-size:15px;color:' + t.claro + ';margin-top:4px">' + sub + '</div></div>' +
    '<div style="padding:22px 20px;color:' + t.tinta + ';font-size:17px;line-height:1.6;text-align:center">' + cuerpo + '</div>' +
    '<div style="background:' + t.acento + ';height:8px"></div></div>' +
    '<p style="text-align:center;color:#9fb8c2;font-size:12px;font-family:Arial,sans-serif">Este mensaje es solo para ti.</p></div>';
}
function boton(t, url, texto, color) {
  return '<a href="' + esc(url) + '" style="display:inline-block;background:' + (color || t.cab) + ';color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 22px;border-radius:12px;font-family:Arial,sans-serif;font-size:17px;margin:4px">' + texto + '</a>';
}

/* Gustos de una persona: ideas + cuestionario + edad + regalos de otros años (los de este año no se enseñan a nadie).
   A quien le hizo uno de esos regalos no se le dice si gustó */
function pistas(p, anio, s, gid) {
  const loHizo = r => { const h = (s.historial || []).find(x => x.anio === r.anio); return !!h && dec(h.enc, s.salt)[gid] === p.id; };
  const opinion = r => { const o = GUSTOS.find(x => x.k === r.gusto); return o && !loHizo(r) ? ' (' + o.otro + ')' : ''; };
  const ideas = listaIdeas(p.ideas);
  const resumen = ((p.respuestas && p.respuestas.lista) || []).filter(r => r && r.a);
  const extra = [];
  if (p.edad) extra.push({ q: 'Edad', a: p.edad + ' años' });
  const previos = (p.regalos || []).filter(r => r.anio < anio && r.que).sort((a, b) => b.anio - a.anio);
  if (previos.length) extra.push({ q: 'Regalos de otros años (para no repetir)', a: previos.map(r => soloAnio(r.anio) + ': ' + r.que + opinion(r)).join('\n') });
  return { ideas: ideas, resumen: extra.concat(resumen) };
}
function pistasHTML(t, pk) {
  let h = '';
  if (pk.ideas.length) h += '<div style="text-align:left;background:#ffffff;border:2px dashed ' + t.acento + ';border-radius:12px;padding:10px 14px;margin:8px 0;font-size:16px;line-height:1.5">' + pk.ideas.map(x => '🎁 ' + enlazar(x)).join('<br>') + '</div>';
  if (pk.resumen.length) h += '<div style="text-align:left;background:#ffffff;border:2px solid ' + t.acento + ';border-radius:12px;padding:10px 14px;margin:8px 0;font-size:15px;line-height:1.45"><div style="font-weight:bold;color:' + t.cab + ';margin-bottom:4px">📋 Lo que ha contado</div>' +
    pk.resumen.map(r => '<div style="padding:5px 0;border-top:1px dashed #e4d3b4"><span style="color:#7a6a5a;font-size:13px">' + esc(r.q) + '</span><br><b>' + enlazar(r.a).replace(/\n/g, '<br>') + '</b></div>').join('') + '</div>';
  return h || '<i>Esta vez no hay pistas: ¡sorpréndele!</i>';
}
function pistasTexto(pk) {
  const L = pk.ideas.map(x => '• ' + x).concat(pk.resumen.map(r => '• ' + r.q + ': ' + r.a));
  return L.length ? L.join('\n') : 'Esta vez no hay pistas: ¡sorpréndele!';
}
function rellenar(tpl, v) { return String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)); }

/* ---------- Correo del resultado ---------- */
function enviarResultado(sid, anio, pid) {
  const d = leer(), s = buscarSorteo(d, sid);
  if (!s) throw new Error('Sorteo no encontrado');
  const h = (s.historial || []).find(x => x.anio == anio);
  if (!h) throw new Error('No hay sorteo de ' + soloAnio(anio));
  correoResultado(d, s, h, pid);
  conDatos(dd => { const hh = (buscarSorteo(dd, sid).historial || []).find(x => x.anio == anio); if (hh) { hh.enviados = hh.enviados || {}; hh.enviados[pid] = true; hh.porAvisar = (hh.porAvisar || []).filter(x => x !== pid); } });
  limpiarEnviados(false);
  return { ok: true };
}
/* ---------- Envío de todo el sorteo de una vez (lo hace Google: se puede cerrar la app) ---------- */
function barajar(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
const MAX_INTENTOS = 4;
const enviando = (clave) => Date.now() - (+PROPS().getProperty(clave) || 0) < 2 * 60 * 1000;   // otra ejecución está enviando ahora mismo
function enviarSorteo(sid, anio) {
  const clave = 'envio_' + sid + '_' + anio;
  if (enviando(clave)) return { ok: true, enCurso: true };
  PROPS().setProperty(clave, String(Date.now()));
  try {
    const registro = dd => (buscarSorteo(dd, sid).historial || []).find(x => x.anio == anio);
    const d = leer(), s = buscarSorteo(d, sid);
    if (!s) throw new Error('Sorteo no encontrado');
    const h = registro(d);
    if (!h) throw new Error('No hay sorteo de ' + soloAnio(anio));
    const res = {}, ya = h.enviados || {}, intentos = h.intentos || {}, todos = Object.keys(dec(h.enc, s.salt));
    let cupo = true;
    barajar(todos.slice()).forEach(pid => {
      if (ya[pid] === true) { res[pid] = true; return; }   // no se repite a quien ya lo tiene
      res[pid] = false;
      if (!cupo) return;
      try { correoResultado(d, s, h, pid); res[pid] = true; }
      catch (e) { if (sinCupo(e)) { cupo = false; return; } intentos[pid] = (intentos[pid] || 0) + 1; }
      PROPS().setProperty(clave, String(Date.now()));
      conDatos(dd => { const hh = registro(dd); if (hh && hh.enc === h.enc) { hh.enviados = hh.enviados || {}; hh.enviados[pid] = res[pid]; hh.intentos = intentos; } });
    });
    // Lo que falte (por ejemplo, si se acaba el cupo de correos del día) lo sigue intentando la tarea automática
    const pendientes = todos.filter(pid => !res[pid] && (intentos[pid] || 0) < MAX_INTENTOS).length;
    conDatos(dd => { const hh = registro(dd); if (hh && hh.enc === h.enc) { hh.estado = pendientes ? 'enviando' : 'enviado'; hh.enviandoDesde = ahoraISO(); } });
    limpiarEnviados(false);
    hacerCopia(leer());
    return { ok: true, enviados: res, pendientes: pendientes };
  } finally { PROPS().deleteProperty(clave); }
}
/* Correos de una alta o baja: solo a quien cambia. No se apunta en el Historial quién es, para que no se pueda deducir */
function enviarAjuste(sid, anio) {
  const clave = 'ajuste_' + sid + '_' + anio;
  if (enviando(clave)) return { ok: true, enviados: 0, pendientes: 1 };
  PROPS().setProperty(clave, String(Date.now()));
  try {
    const registro = dd => (buscarSorteo(dd, sid).historial || []).find(x => x.anio == anio);
    const d = leer(), s = buscarSorteo(d, sid), h = s && registro(d);
    if (!h) throw new Error('No hay sorteo de ' + soloAnio(anio));
    let n = 0, faltan = 0;
    (h.porAvisar || []).filter(pid => s.personas.some(p => p.id === pid)).forEach(pid => {
      try { correoResultado(d, s, h, pid); } catch (e) { faltan++; return; }
      n++; PROPS().setProperty(clave, String(Date.now()));
      conDatos(dd => { const hh = registro(dd); if (hh && hh.enc === h.enc) { hh.porAvisar = (hh.porAvisar || []).filter(x => x !== pid); hh.enviados = hh.enviados || {}; hh.enviados[pid] = true; } });
    });
    limpiarEnviados(false);
    hacerCopia(leer());
    return { ok: true, enviados: n, pendientes: faltan };
  } finally { PROPS().deleteProperty(clave); }
}

/* ---------- Envíos a mucha gente: se apunta a quién ha llegado ya ----------
   Si se corta o se acaba el cupo del día, se sigue más tarde por donde iba, sin repetir a nadie.
   Un correo que falla por otra causa (dirección mal escrita) no para a los demás. */
let AUTOMATICO = false;   // true mientras trabaja la tarea automática
function masivo(tipo, sid, extra, personas, enviarA) {
  const props = PROPS(), clave = 'masivo_' + tipo + '_' + sid;
  let r = null; try { r = JSON.parse(props.getProperty(clave) || 'null'); } catch (e) {}
  if (r && r.activo && Date.now() - r.f < 2 * 60 * 1000) throw new Error('Google todavía está enviando estos correos');
  // Pedido otra vez a mano al cabo de unos días: es un envío nuevo. La tarea automática nunca empieza de cero
  if (!r || (!AUTOMATICO && Date.now() - r.f > 3 * 24 * 3600 * 1000)) r = { tipo: tipo, sid: sid, hechos: [] };
  r.extra = extra;
  const apuntar = activo => { r.activo = activo; r.f = Date.now(); props.setProperty(clave, JSON.stringify(r)); };
  apuntar(true);
  let n = 0, pendientes = 0; const fallos = [];
  personas.forEach(p => {
    if (r.hechos.indexOf(p.id) >= 0) return;
    if (pendientes) { pendientes++; return; }
    try { enviarA(p); n++; r.hechos.push(p.id); apuntar(true); }
    catch (e) { if (sinCupo(e)) pendientes++; else fallos.push(p.nombre); }
  });
  if (pendientes) apuntar(false); else props.deleteProperty(clave);
  props.setProperty('copia_pendiente', '1');   // la próxima tarea guarda copia con estos envíos ya apuntados
  limpiarEnviados(false);
  return { ok: true, enviados: n, fallos: fallos, pendientes: pendientes };
}
const REANUDAR = {
  cuestionarios: r => enviarCuestionarios(r.sid, r.extra), preguntas: r => activarPreguntas(r.sid),
  asistencia: r => preguntarAsistencia(r.sid), votacion: r => enviarVotacion(r.sid),
  reparto: r => enviarTrasReparto(r.sid), regalo: r => enviarTrasReparto(r.sid, ['regalo']), adivinar: r => enviarTrasReparto(r.sid, ['adivinar']),
};
function reanudarMasivos() {
  const props = PROPS(), todo = props.getProperties();
  Object.keys(todo).filter(k => k.indexOf('masivo_') === 0).forEach(k => {
    let r = null; try { r = JSON.parse(todo[k]); } catch (e) {}
    if (r && !REANUDAR[r.tipo]) return;                         // recordatorio y víspera se reanudan en su propia tarea
    if (r && Date.now() - r.f < 10 * 60 * 1000) return;
    if (r && Date.now() - r.f > 15 * 24 * 3600 * 1000) { props.deleteProperty(k); return; }   // demasiado viejo: ya no viene a cuento
    try { REANUDAR[r.tipo](r); } catch (e) { props.deleteProperty(k); }
  });
}
const participantes = (s, h) => Object.keys(dec(h.enc, s.salt)).map(id => s.personas.find(p => p.id === id)).filter(p => p && emailValido(p.email));

function enviarCuestionarios(sid, pids) {
  const s = buscarSorteo(leer(), sid); if (!s) throw new Error('Sorteo no encontrado');
  return masivo('cuestionarios', sid, pids, s.personas.filter(p => pids.indexOf(p.id) >= 0), p => enviarCuestionario(sid, p.id, false));
}
function correoResultado(d, s, h, pid) {
  const pares = dec(h.enc, s.salt), p = s.personas.find(x => x.id === pid), a = s.personas.find(x => x.id === pares[pid]);
  if (!p || !a) throw new Error('Persona no encontrada');
  if (!emailValido(p.email)) throw new Error('Correo no válido de ' + p.nombre);
  const t = tema(s), op = opciones(s), ev = s.evento || {};
  const k = secretoDe(s.id, p.id);
  const urlVer = enlacePagina(d, 'amigo.html', { k: k });
  const pk = pistas(a, h.anio, s, p.id);
  const v = { nombre: p.nombre, sorteo: s.nombre, fecha: fechaTexto(ev), lugar: ev.lugar || 'por decidir', presupuesto: presupuestoTexto(ev) };
  let tpl = String(ev.mensaje || '');
  const cambio = h.repetido ? 'El sorteo se ha repetido. Este correo sustituye al anterior: el amigo invisible que tenías ya no vale.'
    : (h.cambiados && h.cambiados[pid]) ? 'Ha habido un cambio en el sorteo y ahora te toca otra persona. Este correo sustituye al anterior.' : '';
  const avisoHTML = cambio ? '<div style="background:#fff3d6;border-radius:10px;padding:10px;margin-bottom:14px;font-size:16px;color:#3a2404">🔄 <b>' + cambio + '</b></div>' : '';
  let html, texto;
  if (op.rasca) {
    // El nombre no va en el correo: se descubre rascando en la página
    tpl = tpl.replace(/\n?[^\n]*\{ideas\}[^\n]*/g, '');
    const cuerpo = esc(rellenar(tpl, Object.assign({}, v, { amigo: '\u0000' }))).replace(/\n/g, '<br>')
      .replace('\u0000', '<span style="display:inline-block;background:#ccc;color:#ccc;border-radius:8px;padding:2px 18px;font-size:22px">★ ★ ★</span>');
    html = marco(t, t.emoji + ' ' + t.titulo + ' ' + t.emoji, esc(s.nombre), avisoHTML + cuerpo +
      '<br><br><b>¿Quién será? Pulsa el botón y rasca para descubrirlo 👇</b><br><br>' + boton(t, urlVer, '🎁 Descubrir a mi amigo invisible') +
      '<br><span style="font-size:13px;color:#7a6a5a">Allí verás también sus gustos' + (op.preguntas ? ' y podrás hacerle preguntas sin que sepa que eres tú' : '') + '.</span>');
    texto = rellenar(tpl, Object.assign({}, v, { amigo: '★ ★ ★' })) + '\n\nDescubre a tu amigo invisible aquí: ' + urlVer;
  } else {
    if (!tpl.includes('{ideas}') && (pk.ideas.length || pk.resumen.length)) tpl += '\n\n💡 Pistas sobre sus gustos:\n{ideas}';
    const cuerpo = esc(tpl).replace(/\{(\w+)\}/g, (m, key) => {
      if (key === 'ideas') return '\u0001';
      if (key === 'amigo') return '<span style="display:inline-block;font-size:28px;font-weight:bold;color:' + (t.nombre || t.cab) + ';padding:4px 0">' + esc(a.nombre) + '</span>';
      return key in v ? '<b>' + esc(v[key]) + '</b>' : m;
    }).replace(/\n/g, '<br>').replace('\u0001', pistasHTML(t, pk));
    html = marco(t, t.emoji + ' ' + t.titulo + ' ' + t.emoji, esc(s.nombre), avisoHTML + cuerpo + '<br><br>' +
      boton(t, enlacePagina(d, 'amigo.html', { k: k, m: 'ok' }), '✅ Lo he recibido', '#2e8b57') +
      (op.preguntas ? boton(t, enlacePagina(d, 'amigo.html', { k: k, m: 'preguntar' }), '💬 Preguntarle algo (anónimo)') : ''));
    texto = rellenar(tpl, Object.assign({}, v, { amigo: a.nombre, ideas: pistasTexto(pk) }));
  }
  correo(p.email, (cambio ? '🔄 Ha cambiado · ' : '') + rellenar(ev.asunto || 'Tu amigo invisible · {sorteo}', v), (cambio ? cambio + '\n\n' : '') + texto, html);
}

function correoPrueba(to, sid) {
  const d = leer() || {};
  const s0 = (sid && buscarSorteo(d, sid)) || (d.sorteos || [])[0] || {};
  const t = tema(s0);
  const pk = { ideas: ['Galletas de jengibre', 'Un gorro nuevo'], resumen: [{ q: 'Talla de camisetas', a: 'XL' }, { q: '¿Dorado o plateado?', a: 'Dorado' }] };
  const html = marco(t, t.emoji + ' ' + t.titulo + ' ' + t.emoji, 'Prueba', '¡Hola! Este es un correo de prueba.<br><br>Te ha tocado regalar a…<br><span style="font-size:28px;font-weight:bold;color:' + (t.nombre || t.cab) + '">Papá Noel</span><br><br>💡 Pistas:' + pistasHTML(t, pk));
  correo(to, 'Correo de prueba · Amigo invisible', 'Correo de prueba del amigo invisible.', html);
  limpiarEnviados(false);
  return { ok: true };
}

/* ---------- Cuestionario: correo con el enlace ---------- */
function enviarCuestionario(sid, pid, recordatorio) {
  const d = leer(), s = buscarSorteo(d, sid), p = s && s.personas.find(x => x.id === pid);
  if (!p) throw new Error('Persona no encontrada');
  if (!emailValido(p.email)) throw new Error('Correo no válido de ' + p.nombre);
  const t = tema(s), url = enlacePagina(d, 'cuestionario.html', { t: p.token });
  const ninos = p.cuestionario === 'ninos';
  const cuerpo = (recordatorio ? '¡Hola <b>' + esc(p.nombre) + '</b>! 🔔<br><br>Todavía no nos has contado qué te gusta. ¡Que no se le escape a tu amigo invisible!' :
    '¡Hola <b>' + esc(p.nombre) + '</b>! ' + t.emoji + '<br><br>Se acerca el amigo invisible <b>(' + esc(s.nombre) + ')</b>. Para que quien te regale acierte, cuéntanos qué te gusta.') +
    (ninos ? '<br><br>Si lo necesitas, rellénalo con ayuda de un adulto.' : '') +
    '<br><br>Son un par de minutos y no hace falta instalar nada.<br><br>' + boton(t, url, '🎁 Rellenar mis gustos') +
    '<br><br><span style="font-size:13px;color:#7a6a5a">Puedes volver a abrir el enlace para cambiar tus respuestas cuando quieras.</span>';
  correo(p.email, (recordatorio ? '🔔 Recuerda: ' : '') + 'Ayuda a tu amigo invisible a acertar · ' + s.nombre,
    'Hola ' + p.nombre + ', rellena tus gustos aquí (no hace falta instalar nada): ' + url,
    marco(t, '🎁 ¿Qué te gustaría?', esc(s.nombre), cuerpo));
  conDatos(dd => { const pp = buscarSorteo(dd, sid).personas.find(x => x.id === pid); if (pp) pp.cuestEnviado = ahoraISO(); });
  limpiarEnviados(false);
  return { ok: true };
}

/* ============================================================
   CUESTIONARIOS (se pueden editar desde la app)
   ============================================================ */
const OTROS = (n, t) => ({ id: 'otros' + n, q: 'Otros (' + t + ')', tipo: 'largo', ph: 'Escribe aquí cualquier otra cosa que se te ocurra…' });
const FINAL = (deseos) => ({ t: '✨ Para acertar seguro', p: [
  { id: 'ideas', q: deseos, tipo: 'ideas', ph: 'Una idea por línea' },
  { id: 'lista', q: 'Enlace a tu lista de deseos (Amazon, una tienda…), si tienes', tipo: 'enlace', ph: 'https://…' },
  { id: 'tengo', q: 'Cosas que ya tienes o que no quieres', tipo: 'largo', ph: 'Para que no te lo repitan' },
] });
const CUESTIONARIOS = {
  completo: { nombre: 'Mujer (completo)', secciones: [
    { t: '🎁 Lo que más te gusta', p: [
      { id: 'ilusion', q: '¿Qué te haría más ilusión recibir?', tipo: 'multi', o: ['Ropa', 'Bisutería y accesorios', 'Bolsos', 'Maquillaje', 'Cuidado de la cara y el cuerpo', 'Perfume', 'Pijamas y ropa de casa', 'Decoración y hogar', 'Libros', 'Deporte', 'Tecnología', 'Manualidades', 'Cocina y repostería', 'Comida y dulces', 'LEGO', 'Juegos de mesa', 'Experiencias (spa, cena, entradas)'] },
      OTROS(0, 'Lo que más te gusta')] },
    { t: '👗 Ropa', p: [
      { id: 'talla', q: 'Talla de camisetas, jerséis y sudaderas', tipo: 'uno', o: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
      { id: 'pantalon', q: 'Talla de pantalón', tipo: 'texto', ph: '38' },
      { id: 'pie', q: 'Número de calzado', tipo: 'texto', ph: '38' },
      { id: 'estilo', q: '¿Cómo es tu estilo?', tipo: 'multi', o: ['Casual', 'Cómodo', 'Deportivo', 'Elegante', 'Clásico', 'Moderno', 'Bohemio'] },
      { id: 'colores', q: 'Colores que más te gustan', tipo: 'multi', o: ['Negro', 'Blanco', 'Beige y camel', 'Gris', 'Marrón', 'Azul marino', 'Azul claro', 'Verde', 'Rojo', 'Burdeos', 'Rosa', 'Lila', 'Tonos pastel', 'Estampados'] },
      { id: 'nocolores', q: 'Colores que no te pondrías', tipo: 'texto', ph: 'Amarillo, naranja…' },
      OTROS(1, 'Ropa')] },
    { t: '💍 Accesorios', p: [
      { id: 'metal', q: '¿Eres más de dorado o de plateado?', tipo: 'uno', o: ['Dorado', 'Plateado', 'Oro rosa', 'Me gustan todos'] },
      { id: 'accesorios', q: '¿Qué accesorios sueles llevar?', tipo: 'multi', o: ['Pendientes', 'Collares', 'Pulseras', 'Anillos', 'Reloj', 'Bolsos', 'Bufandas y pañuelos', 'Gorros y guantes', 'Pinzas y coleteros', 'Gafas de sol'] },
      { id: 'orejas', q: '¿Tienes agujeros en las orejas?', tipo: 'uno', o: ['Sí', 'No'] },
      { id: 'joyas', q: '¿Cómo te gusta la bisutería?', tipo: 'uno', o: ['Discreta y fina', 'Llamativa', 'Depende del día'] },
      OTROS(2, 'Accesorios')] },
    { t: '💄 Belleza y cuidado', p: [
      { id: 'piel', q: 'Tipo de piel', tipo: 'uno', o: ['Seca', 'Grasa', 'Mixta', 'Normal', 'Sensible'] },
      { id: 'maquillaje', q: '¿Usas maquillaje?', tipo: 'uno', o: ['A diario', 'A veces', 'Casi nunca'] },
      { id: 'tonos', q: 'Tonos de maquillaje que prefieres', tipo: 'multi', o: ['Naturales', 'Nude', 'Rosados', 'Rojos', 'Ahumados', 'Brillos'] },
      { id: 'aromas', q: 'Aromas que te gustan (perfumes, velas, cremas)', tipo: 'multi', o: ['Florales', 'Frutales', 'Dulces y vainilla', 'Frescos y cítricos', 'Amaderados', 'Sin perfume, por favor'] },
      { id: 'marcas', q: 'Marcas o productos que te encantan', tipo: 'texto', ph: 'Rituals, Sephora, The Ordinary…' },
      OTROS(3, 'Belleza y cuidado')] },
    { t: '🏡 Aficiones', p: [
      { id: 'aficiones', q: '¿Qué te gusta hacer en tu tiempo libre?', tipo: 'multi', o: ['Leer', 'Series y cine', 'Música', 'Cocinar', 'Repostería', 'Deporte', 'Pádel', 'Yoga y pilates', 'Viajar', 'Manualidades', 'Plantas', 'Mascotas', 'Fotografía', 'Juegos de mesa', 'Café y té', 'Vino'] },
      { id: 'favoritos', q: 'Libros, series, autores o grupos favoritos', tipo: 'texto', ph: '' },
      OTROS(4, 'Aficiones')] },
    FINAL('Ideas de regalo: cosas concretas que te encantaría recibir'),
  ] },
  sencillo: { nombre: 'Hombre (rápido)', secciones: [
    { t: '🎁 Lo que más te gusta', p: [
      { id: 'ilusion', q: '¿Qué te haría más ilusión recibir?', tipo: 'multi', o: ['Ropa', 'Deporte', 'Tecnología', 'Juegos de mesa', 'Videojuegos', 'LEGO y maquetas', 'Herramientas y bricolaje', 'Café', 'Cerveza o vino', 'Comida', 'Libros y cómics', 'Colonia y cuidado personal', 'Cosas de mi equipo', 'Experiencias'] },
      OTROS(0, 'Lo que más te gusta')] },
    { t: '👕 Ropa', p: [
      { id: 'talla', q: 'Talla de camisetas y sudaderas', tipo: 'uno', o: ['S', 'M', 'L', 'XL', 'XXL'] },
      { id: 'pie', q: 'Número de calzado', tipo: 'texto', ph: '43' },
      { id: 'colores', q: 'Colores que te gustan', tipo: 'multi', o: ['Negro', 'Gris', 'Azul marino', 'Azul', 'Verde', 'Beige', 'Blanco', 'Burdeos'] },
      OTROS(1, 'Ropa')] },
    { t: '⚽ Aficiones', p: [
      { id: 'equipo', q: 'Equipo o deporte favorito', tipo: 'texto', ph: 'Real Madrid, pádel…' },
      { id: 'aficiones', q: 'Otras aficiones', tipo: 'texto', ph: 'Carpintería, running, series…' },
      OTROS(2, 'Aficiones')] },
    FINAL('Ideas de regalo: cosas concretas que te gustaría recibir'),
  ] },
  ninos: { nombre: 'Niño/a (menor de 16)', secciones: [
    { t: '🎁 Lo que más te gusta', p: [
      { id: 'ilusion', q: '¿Qué te haría más ilusión recibir?', tipo: 'multi', o: ['Juguetes', 'LEGO', 'Juegos de mesa', 'Manualidades', 'Libros y cómics', 'Peluches', 'Muñecas y figuras', 'Coches y construcciones', 'Videojuegos', 'Deporte', 'Música', 'Ropa y complementos', 'Maquillaje y uñas', 'Material escolar bonito', 'Experiencias (cine, parque, actividad)'] },
      OTROS(0, 'Lo que más te gusta')] },
    { t: '🌟 Tus favoritos', p: [
      { id: 'personajes', q: 'Personajes, series o películas favoritas', tipo: 'texto', ph: '' },
      { id: 'idolos', q: 'Cantantes, youtubers o equipos favoritos', tipo: 'texto', ph: '' },
      { id: 'colores', q: 'Colores favoritos', tipo: 'multi', o: ['Rosa', 'Lila', 'Azul', 'Verde', 'Rojo', 'Amarillo', 'Negro', 'Blanco', 'Todos los colores'] },
      OTROS(1, 'Tus favoritos')] },
    { t: '👕 Ropa', p: [
      { id: 'talla', q: 'Talla de ropa', tipo: 'uno', o: ['8', '10', '12', '14', '16', 'XS', 'S', 'M'] },
      { id: 'pie', q: 'Número de calzado', tipo: 'texto', ph: '36' },
      OTROS(2, 'Ropa')] },
    FINAL('Ideas de regalo: cosas que te encantaría recibir'),
  ] },
};
function cuestionarios(d, s) {
  const c = (s && s.cuestionarios) || (d && d.cuestionarios) || {};   // cada sorteo tiene las suyas
  return { completo: c.completo || CUESTIONARIOS.completo, sencillo: c.sencillo || CUESTIONARIOS.sencillo, ninos: c.ninos || CUESTIONARIOS.ninos };
}

function buscarPorToken(d, token) {
  if (!d || !d.sorteos || !token) return null;
  for (const s of d.sorteos) for (const p of (s.personas || [])) if (p.token && p.token === token) return { s: s, p: p };
  return null;
}

function datosCuestionario(token) {
  const d = leer(), r = buscarPorToken(d, token);
  if (!r) return { ok: false, error: 'Enlace no válido' };
  const p = r.p, raw = (p.respuestas && p.respuestas.raw) || {};
  // Ideas: las de la ficha + las que se escribieron antes en "cosas concretas"
  const ideas = listaIdeas(p.ideas);
  listaIdeas(raw.deseos).forEach(x => { if (ideas.indexOf(x) < 0) ideas.push(x); });
  const anterior = p.respondido && !respondidoEsteAnio(p) ? +String(p.respondido).slice(0, 4) : null;
  return { ok: true, nombre: p.nombre, tipo: p.cuestionario || '', edad: p.edad || null, raw: raw, ideas: ideas.join('\n'),
    anterior: anterior, tema: opciones(r.s).tema, cuestionarios: cuestionarios(d, r.s) };
}

/* La llama la página del cuestionario al pulsar Guardar */
function guardarRespuestas(token, raw, lista, ideas) {
  const res = conDatos(d => {
    const r = buscarPorToken(d, token);
    if (!r) throw new Error('Enlace no válido');
    const p = r.p, ahora = ahoraISO(), correoP = String(p.email || '').trim().toLowerCase();
    lista = (lista || []).filter(x => x && x.q && x.a);
    d.sorteos.forEach(s => (s.personas || []).forEach(x => {
      if (x === p || (correoP && String(x.email || '').trim().toLowerCase() === correoP && x.nombre === p.nombre)) {
        x.respuestas = { raw: raw, lista: lista }; x.respondido = ahora;
        if (typeof ideas === 'string') { x.ideas = ideas.trim(); x.ideasAt = ahora; }
      }
    }));
    return { sid: r.s.id, pid: p.id };
  });
  try { avisarCambios(res.sid, res.pid); } catch (e) {}   // los gustos ya están guardados
}

/* Aviso a quien regala cuando su amigo invisible cambia sus gustos (después del sorteo) */
function avisarCambios(sid, pid) {
  const props = PROPS(), clave = 'aviso_' + pid, ultimo = +props.getProperty(clave) || 0;
  if (Date.now() - ultimo < 30 * 60 * 1000) return;              // como mucho uno cada media hora
  const d = leer(), s = buscarSorteo(d, sid), h = s && registroActual(s);
  if (!h || repartoPasado(s)) return;
  const pares = dec(h.enc, s.salt), gid = Object.keys(pares).find(g => pares[g] === pid);
  const g = gid && s.personas.find(x => x.id === gid), a = s.personas.find(x => x.id === pid);
  if (!g || !a || !emailValido(g.email)) return;
  const t = tema(s), url = enlacePagina(d, 'amigo.html', { k: secretoDe(s.id, g.id), m: 'ver' });
  const rasca = opciones(s).rasca;   // con rasca y descubre, ni el nombre ni los gustos van en el correo
  correo(g.email, '📝 Tu amigo invisible ha actualizado sus gustos · ' + s.nombre,
    'Hola ' + g.nombre + ', ' + (rasca ? 'tu amigo invisible ha actualizado sus gustos. Míralos aquí: ' + url : a.nombre + ' ha actualizado sus gustos:\n\n' + pistasTexto(pistas(a, h.anio, s, g.id))),
    marco(t, '📝 ¡Novedades!', esc(s.nombre), '¡Hola <b>' + esc(g.nombre) + '</b>!<br><br>' +
      (rasca ? 'Tu amigo invisible ha actualizado sus gustos. Rasca y míralos en tu página.<br><br>' : '<b>' + esc(a.nombre) + '</b>, tu amigo invisible, ha actualizado sus gustos. Así quedan ahora:' + pistasHTML(t, pistas(a, h.anio, s, g.id)) + '<br>') + boton(t, url, '🎁 Ver su página')));
  props.setProperty(clave, String(Date.now()));
  limpiarEnviados(false);
}

/* ============================================================
   PÁGINA DEL AMIGO INVISIBLE (rasca, preguntas, qué te regalaron)
   ============================================================ */
function datosAmigo(k) {
  const d = leer(), r = porSecreto(d, k);
  if (!r) return { ok: false, error: 'Enlace no válido' };
  const s = r.s, p = r.p, h = registroActual(s);
  const base = { ok: true, nombre: p.nombre, sorteo: s.nombre, tema: opciones(s).tema };
  // Con un sorteo nuevo programado no se enseña el del año pasado como si fuera el actual
  if (!h || (s.historial || []).some(x => x.estado === 'programado' && x.anio > h.anio)) return Object.assign(base, { sinSorteo: true });
  const pares = dec(h.enc, s.salt), a = s.personas.find(x => x.id === pares[p.id]);
  const ev = s.evento || {}, op = opciones(s);
  const preguntas = idsPreguntas('qg_' + p.id + '_' + h.anio).map(id => leerPregunta(id)).filter(q => q && a && q.r === a.id)
    .map(q => ({ texto: q.texto, respuesta: q.resp || '', fecha: q.f }));
  const recibidas = idsPreguntas('qr_' + p.id + '_' + h.anio).map(id => Object.assign({ id: id }, leerPregunta(id) || {})).filter(q => q.texto)
    .map(q => ({ id: q.id, texto: q.texto, respuesta: q.resp || '' }));
  const recibido = (p.regalos || []).find(x => x.anio === h.anio && x.mio) || {};
  return Object.assign(base, {
    anio: soloAnio(h.anio), amigo: a ? a.nombre : null, revelado: !!(h.leidos && h.leidos[p.id]),
    evento: { fecha: fechaTexto(ev), lugar: ev.lugar || 'por decidir', presupuesto: presupuestoTexto(ev) },
    pistas: a ? pistas(a, h.anio, s, p.id) : { ideas: [], resumen: [] },
    rasca: op.rasca, preguntasActivas: op.preguntas, preguntas: preguntas, recibidas: recibidas, maxPreguntas: MAX_PREGUNTAS,
    recibido: { abierto: recibidoAbierto(s, h), que: recibido.que || '', gusto: recibido.gusto || '', opciones: GUSTOS.map(o => ({ k: o.k, t: o.t })) },
    juego: juegoAbierto(s, h) && juegoEmpezado(h), jugado: !!leerJugada(s, h, p.id),
    asistencia: asisteEsteAnio(p, h.anio), amigoAsiste: a ? asisteEsteAnio(a, h.anio) : '',
  });
}
function marcarLeido(k) {
  conDatos(d => {
    const r = porSecreto(d, k); if (!r) throw new Error('Enlace no válido');
    const h = registroActual(r.s); if (!h) return;
    h.leidos = h.leidos || {}; if (!h.leidos[r.p.id]) h.leidos[r.p.id] = ahoraISO();
  });
}

/* ---------- Preguntas anónimas (se guardan aparte, fuera de los datos de la app) ---------- */
function idsPreguntas(clave) { try { return JSON.parse(PROPS().getProperty(clave) || '[]'); } catch (e) { return []; } }
function leerPregunta(id) { try { return JSON.parse(PROPS().getProperty('q_' + id) || 'null'); } catch (e) { return null; } }
function preguntar(k, texto) {
  texto = String(texto || '').trim().slice(0, 600);
  if (!texto) throw new Error('Escribe tu pregunta');
  const d = leer(), r = porSecreto(d, k); if (!r) throw new Error('Enlace no válido');
  const s = r.s, g = r.p, h = registroActual(s); if (!h) throw new Error('Todavía no hay sorteo');
  if (!opciones(s).preguntas) throw new Error('Las preguntas anónimas están desactivadas');
  const pares = dec(h.enc, s.salt), a = s.personas.find(x => x.id === pares[g.id]);
  if (!a || !emailValido(a.email)) throw new Error('No se puede enviar la pregunta');
  const lg = 'qg_' + g.id + '_' + h.anio, lr = 'qr_' + a.id + '_' + h.anio, ids = idsPreguntas(lg);
  if (ids.length >= MAX_PREGUNTAS) throw new Error('Ya has hecho ' + MAX_PREGUNTAS + ' preguntas este año');
  const id = Utilities.getUuid().replace(/-/g, '').slice(0, 16), props = PROPS();
  props.setProperty('q_' + id, JSON.stringify({ s: s.id, anio: h.anio, g: g.id, r: a.id, texto: texto, f: ahoraISO() }));
  props.setProperty(lg, JSON.stringify(ids.concat([id])));
  props.setProperty(lr, JSON.stringify(idsPreguntas(lr).concat([id])));
  const t = tema(s), url = enlacePagina(d, 'amigo.html', { k: secretoDe(s.id, a.id), m: 'responder', q: id });
  try { correo(a.email, '🤫 Tu amigo invisible te pregunta algo · ' + s.nombre,
    'Hola ' + a.nombre + ', tu amigo invisible te pregunta: "' + texto + '". Responde aquí: ' + url,
    marco(t, '🤫 Pregunta secreta', esc(s.nombre), '¡Hola <b>' + esc(a.nombre) + '</b>!<br><br>Tu amigo invisible te pregunta:<br><div style="background:#fff;border:2px dashed ' + t.acento + ';border-radius:12px;padding:12px;margin:12px 0;font-style:italic;font-size:18px">“' + esc(texto).replace(/\n/g, '<br>') + '”</div>' + boton(t, url, '✍️ Responder') + '<br><span style="font-size:13px;color:#7a6a5a">Nadie sabrá quién ha preguntado. Tampoco quien organiza.</span>'));
  } catch (e) {   // no ha salido: no cuenta como pregunta hecha
    props.deleteProperty('q_' + id); props.setProperty(lg, JSON.stringify(ids)); props.setProperty(lr, JSON.stringify(idsPreguntas(lr).filter(x => x !== id)));
    throw e;
  }
  limpiarEnviados(false);
  return { ok: true };
}
function verPregunta(k, qid) {
  const d = leer(), r = porSecreto(d, k), q = leerPregunta(qid);
  if (!r || !q || q.r !== r.p.id) return { ok: false, error: 'Enlace no válido' };
  return { ok: true, nombre: r.p.nombre, sorteo: r.s.nombre, tema: opciones(r.s).tema, texto: q.texto, respuesta: q.resp || '' };
}
function contestar(k, qid, texto) {
  texto = String(texto || '').trim().slice(0, 600);
  if (!texto) throw new Error('Escribe tu respuesta');
  const d = leer(), r = porSecreto(d, k), q = leerPregunta(qid);
  if (!r || !q || q.r !== r.p.id) throw new Error('Enlace no válido');
  q.resp = texto; q.fr = ahoraISO();
  PROPS().setProperty('q_' + qid, JSON.stringify(q));
  const s = r.s, h = registroActual(s), g = s.personas.find(x => x.id === q.g);
  if (g && emailValido(g.email) && h && dec(h.enc, s.salt)[g.id] === r.p.id) try {   // si ya no le regala, no se le avisa
    const t = tema(s), url = enlacePagina(d, 'amigo.html', { k: secretoDe(s.id, g.id), m: 'preguntar' });
    correo(g.email, '💌 ' + r.p.nombre + ' ha respondido a tu pregunta · ' + s.nombre,
      'Preguntaste: "' + q.texto + '"\n' + r.p.nombre + ' responde: "' + texto + '"',
      marco(t, '💌 ¡Respuesta!', esc(s.nombre), 'Le preguntaste a <b>' + esc(r.p.nombre) + '</b>:<br><i>“' + esc(q.texto) + '”</i><br><br>Y te responde:<div style="background:#fff;border:2px solid ' + t.acento + ';border-radius:12px;padding:12px;margin:12px 0;font-size:18px">“' + esc(texto).replace(/\n/g, '<br>') + '”</div>' + boton(t, url, '💬 Preguntar otra cosa')));
    limpiarEnviados(false);
  } catch (e) {}   // la respuesta ya está guardada y se ve en su página
  return { ok: true };
}
/* Enviar a todos el enlace de preguntas (para un sorteo que ya se hizo) */
function activarPreguntas(sid) {
  const d = leer(), s = buscarSorteo(d, sid), h = s && registroActual(s);
  if (!h) throw new Error('Todavía no hay sorteo');
  const t = tema(s);
  const res = masivo('preguntas', sid, null, participantes(s, h), g => {
    const url = enlacePagina(d, 'amigo.html', { k: secretoDe(s.id, g.id), m: 'preguntar' });
    correo(g.email, '💬 Ahora puedes preguntar a tu amigo invisible · ' + s.nombre,
      'Hola ' + g.nombre + ', ya puedes hacer preguntas a tu amigo invisible sin que sepa que eres tú: ' + url,
      marco(t, '💬 ¡Novedad!', esc(s.nombre), '¡Hola <b>' + esc(g.nombre) + '</b>!<br><br>¿Dudas con la talla o el color? Ahora puedes <b>preguntar a tu amigo invisible</b> sin que sepa que eres tú. La respuesta te llegará por correo.<br><br>En la misma página verás también sus gustos.<br><br>' + boton(t, url, '💬 Hacer una pregunta')));
  });
  if (!res.pendientes) conDatos(dd => { const hh = registroActual(buscarSorteo(dd, sid)); if (hh) hh.preguntasEnviadas = ahoraISO(); });
  return res;
}

/* ---------- ¿Vienes al reparto? ---------- */
function asisteEsteAnio(p, anio) { return (p.asistencia && p.asistencia.anio === anio) ? p.asistencia.resp : ''; }
function guardarAsistencia(k, resp) {
  if (['si', 'no', 'nose'].indexOf(resp) < 0) throw new Error('Respuesta no válida');
  conDatos(d => {
    const r = porSecreto(d, k); if (!r) throw new Error('Enlace no válido');
    const h = registroActual(r.s); if (!h) throw new Error('Todavía no hay sorteo');
    r.p.asistencia = { anio: h.anio, resp: resp, f: ahoraISO() };
  });
  return { ok: true };
}
function preguntarAsistencia(sid) {
  const d = leer(), s = buscarSorteo(d, sid), h = s && registroActual(s);
  if (!h) throw new Error('Todavía no hay sorteo');
  const t = tema(s), ev = s.evento || {};
  const res = masivo('asistencia', sid, null, participantes(s, h), p => {
    const k = secretoDe(s.id, p.id), u = r => enlacePagina(d, 'amigo.html', { k: k, m: 'vienes', r: r });
    correo(p.email, '🙋 ¿Vienes al reparto? · ' + s.nombre,
      'Hola ' + p.nombre + ', ¿vienes al reparto del amigo invisible (' + fechaTexto(ev) + ', ' + (ev.lugar || 'lugar por decidir') + ')? Responde aquí: ' + u('si'),
      marco(t, '🙋 ¿Vienes al reparto?', esc(s.nombre), '¡Hola <b>' + esc(p.nombre) + '</b>!<br><br>📅 <b>' + esc(fechaTexto(ev)) + '</b><br>📍 <b>' + esc(ev.lugar || 'por decidir') + '</b><br><br>¿Vas a poder venir?<br><br>' +
        boton(t, u('si'), '🙋 Sí, voy', '#2e8b57') + boton(t, u('no'), '😔 No puedo', '#a33a3a') + boton(t, u('nose'), '🤔 Aún no lo sé', '#6b6455') +
        '<br><br><span style="font-size:13px;color:#7a6a5a">Si no puedes ir, quien te regala lo sabrá (sin que tú sepas quién es) para organizarse.</span>'));
  });
  if (!res.pendientes) conDatos(dd => { buscarSorteo(dd, sid).asistenciaPreguntada = ahoraISO(); });
  return res;
}
/* ---------- 🗳️ Votación de fecha y lugar ---------- */
function totalesVotacion(v) {
  const t = { fechas: {}, lugares: {}, votantes: Object.keys(v.votos || {}).length };
  (v.fechas || []).forEach(f => { t.fechas[f.id] = { si: 0, quiza: 0, no: 0 }; });
  (v.lugares || []).forEach(l => { t.lugares[l.id] = 0; });
  Object.values(v.votos || {}).forEach(vo => {
    Object.keys(vo.fechas || {}).forEach(id => { if (t.fechas[id] && t.fechas[id][vo.fechas[id]] !== undefined) t.fechas[id][vo.fechas[id]]++; });
    if (vo.lugar && t.lugares[vo.lugar] !== undefined) t.lugares[vo.lugar]++;
  });
  return t;
}
function datosVotacion(token) {
  const d = leer(), r = buscarPorToken(d, token);
  if (!r) return { ok: false, error: 'Enlace no válido' };
  const s = r.s, v = s.votacion, base = { ok: true, nombre: r.p.nombre, sorteo: s.nombre, tema: opciones(s).tema };
  if (!v || !v.abierta) return Object.assign(base, { cerrada: true, fecha: s.evento && s.evento.fecha ? fechaTexto(s.evento) : '', lugar: (s.evento && s.evento.lugar) || '' });
  return Object.assign(base, {
    fechas: (v.fechas || []).map(f => ({ id: f.id, texto: fechaTexto(f) })),
    lugares: (v.lugares || []).map(l => ({ id: l.id, nombre: l.nombre })),
    miVoto: (v.votos || {})[r.p.id] || null, totales: totalesVotacion(v), nota: v.nota || '',
  });
}
function guardarVoto(token, voto) {
  conDatos(d => {
    const r = buscarPorToken(d, token); if (!r) throw new Error('Enlace no válido');
    const v = r.s.votacion; if (!v || !v.abierta) throw new Error('La votación ya está cerrada');
    const fechas = {}; (v.fechas || []).forEach(f => { const x = (voto.fechas || {})[f.id]; if (['si', 'quiza', 'no'].indexOf(x) >= 0) fechas[f.id] = x; });
    const lugar = (v.lugares || []).some(l => l.id === voto.lugar) ? voto.lugar : '';
    v.votos = v.votos || {};
    v.votos[r.p.id] = { fechas: fechas, lugar: lugar, comentario: String(voto.comentario || '').trim().slice(0, 300), f: ahoraISO() };
  });
}
function enviarVotacion(sid) {
  const d = leer(), s = buscarSorteo(d, sid), v = s && s.votacion;
  if (!v || !v.abierta || !(v.fechas || []).length) throw new Error('Crea primero la votación con alguna fecha');
  const t = tema(s);
  const res = masivo('votacion', sid, null, (s.personas || []).filter(p => p.activo !== false && emailValido(p.email) && p.token), p => {
    const url = enlacePagina(d, 'votar.html', { t: p.token });
    correo(p.email, '🗳️ ¿Qué día os viene mejor? · ' + s.nombre,
      'Hola ' + p.nombre + ', vota qué días puedes para el reparto del amigo invisible: ' + url,
      marco(t, '🗳️ ¿Qué día te viene mejor?', esc(s.nombre), '¡Hola <b>' + esc(p.nombre) + '</b>! ' + t.emoji + '<br><br>Estamos buscando el día en que podamos juntarnos más para el reparto del amigo invisible.<br><br>Marca qué días puedes' + ((v.lugares || []).length ? ' y qué sitio prefieres' : '') + '. Es un momento.<br><br>' +
        boton(t, url, '🗳️ Votar') + '<br><br><span style="font-size:13px;color:#7a6a5a">Puedes cambiar tu voto cuando quieras con el mismo enlace.</span>'));
  });
  if (!res.pendientes) conDatos(dd => { const vv = buscarSorteo(dd, sid).votacion; if (vv) vv.enviada = ahoraISO(); });
  return res;
}

/* ---------- Recordatorio la víspera del reparto ---------- */
function recordatorioVispera(d, s) {
  const h = registroActual(s); if (!h) return { enviados: 0, pendientes: 0 };
  const pares = dec(h.enc, s.salt), t = tema(s), ev = s.evento || {};
  return masivo('vispera', s.id, null, participantes(s, h), g => {
    const a = s.personas.find(x => x.id === pares[g.id]); if (!a) return;
    const url = enlacePagina(d, 'amigo.html', { k: secretoDe(s.id, g.id), m: 'ver' });
    const noViene = asisteEsteAnio(a, h.anio) === 'no';
    correo(g.email, '📅 ¡Mañana es el reparto! · ' + s.nombre,
      'Hola ' + g.nombre + ', mañana es el reparto del amigo invisible: ' + fechaTexto(ev) + ', ' + (ev.lugar || 'lugar por decidir') + '. ¡No olvides el regalo! ' + url,
      marco(t, '📅 ¡Mañana es el reparto!', esc(s.nombre), '¡Hola <b>' + esc(g.nombre) + '</b>! ' + t.emoji + '<br><br>📅 <b>' + esc(fechaTexto(ev)) + '</b><br>📍 <b>' + esc(ev.lugar || 'por decidir') + '</b><br>💶 Presupuesto: <b>' + esc(presupuestoTexto(ev)) + '</b><br><br>🎁 <b>¡No olvides el regalo!</b>' +
        (noViene ? '<br><br><div style="background:#fff3d6;border-radius:10px;padding:10px;font-size:15px">ℹ️ Tu amigo invisible ha dicho que <b>no podrá ir</b>. Organízate para hacerle llegar el regalo.</div>' : '') +
        '<br><br>' + boton(t, url, '🎁 Ver a quién le regalo')));
  });
}

/* ---------- "¿Qué te regalaron?" ----------
   Cada uno apunta lo que recibió y si le gustó. Se guarda en su ficha y solo lo ve quien le regale otro año.
   t: lo que elige en la página · otro: cómo lo lee quien le regale después */
const GUSTOS = [
  { k: 'encanto',  t: '😍 ¡Me encantó!',                  otro: '😍 le encantó' },
  { k: 'gusto',    t: '😊 Me gustó',                      otro: '😊 le gustó' },
  { k: 'otra',     t: '🙂 Bien, pero prefería otra cosa', otro: '🙂 bien, pero prefería otra cosa' },
  { k: 'repetido', t: '🔁 Ya lo tenía o tuve que cambiarlo', otro: '🔁 ya lo tenía o tuvo que cambiarlo' },
  { k: 'no',       t: '😅 No era para mí',                otro: '😅 no era de su estilo' },
  { k: 'nunca',    t: '🚫 Prefiero que no me regalen esto', otro: '🚫 prefiere que no le regalen esto' },
];
/* Se abre después del reparto (o si el correo se ha enviado a mano antes) */
function recibidoAbierto(s, h) { return repartoHecho(s, h) || regaloPedido(s, h) || !!PROPS().getProperty('masivo_regalo_' + s.id); }
function guardarRecibido(k, que, gusto) {
  que = String(que || '').trim().slice(0, 1000);
  if (!que) throw new Error('Escribe qué te regalaron');
  conDatos(d => {
    const r = porSecreto(d, k); if (!r) throw new Error('Enlace no válido');
    const h = registroActual(r.s); if (!h) throw new Error('Todavía no hay sorteo');
    if (!recibidoAbierto(r.s, h)) throw new Error('Podrás apuntarlo cuando haya pasado el reparto');
    const nuevo = { anio: h.anio, que: que, mio: true };   // mio: lo ha escrito quien lo recibió
    if (GUSTOS.some(o => o.k === gusto)) nuevo.gusto = gusto;
    r.p.regalos = (r.p.regalos || []).filter(x => x.anio !== h.anio).concat([nuevo]);
  });
  return { ok: true };
}
/* Ya se ha enviado en este sorteo (lo enviado en uno anterior no cuenta) */
function regaloPedido(s, h) { const f = (s.encuestaRegalo || {}).hecho; return !!f && f >= (h.creado || ''); }
const haContado = (p, h) => (p.regalos || []).some(x => x.anio === h.anio && x.mio);

/* ---------- 🕵️ "¿Quién te ha regalado?" ----------
   Solo se puede jugar cuando el reparto ya ha pasado, y con un único intento (con más se sacaría por descarte).
   Lo que elige cada uno se guarda aparte, fuera de los datos de la app. A la app solo le llegan números, y los
   aciertos no se dicen hasta que el juego acaba: viéndolos subir uno a uno se sabría quién ha acertado. */
const DIAS_JUEGO = 7;
const claveJuego = (s, h, pid) => 'adv_' + (h.id || s.id + '_' + h.anio) + '_' + pid;
const leerJugada = (s, h, pid) => { try { return JSON.parse(PROPS().getProperty(claveJuego(s, h, pid)) || 'null'); } catch (e) { return null; } };
const juegoEmpezado = h => !!(h.adivina && h.adivina.f);
const finJuego = h => Date.parse(h.adivina.f) + DIAS_JUEGO * 24 * 3600 * 1000;
/* El reparto ha pasado, y es el de este sorteo (no una fecha antigua que se quedó puesta al sortear de nuevo) */
function repartoHecho(s, h) { return repartoPasado(s) && !(h.creado && Date.parse(s.evento.fecha + 'T23:59:59') < Date.parse(h.creado)); }
function juegoAbierto(s, h) { return !!(s.adivinar && s.adivinar.activo) && repartoHecho(s, h); }
function recuentoJuego(s, h) {
  const todos = participantes(s, h), jugadas = todos.map(p => leerJugada(s, h, p.id)).filter(Boolean);
  const fin = Date.now() >= finJuego(h) || jugadas.length >= todos.length;
  const r = { total: todos.length, jugadas: jugadas.length, terminado: fin, fin: new Date(finJuego(h)).toISOString() };
  if (fin) r.aciertos = jugadas.filter(j => j.ok).length;
  return r;
}
function datosJuego(k) {
  const d = leer(), r = porSecreto(d, k);
  if (!r) return { ok: false, error: 'Enlace no válido' };
  const s = r.s, p = r.p, h = registroActual(s), base = { ok: true, nombre: p.nombre, sorteo: s.nombre, tema: opciones(s).tema };
  if (!h || !juegoAbierto(s, h) || !juegoEmpezado(h) || !participantes(s, h).some(x => x.id === p.id)) return Object.assign(base, { cerrado: true });
  const j = leerJugada(s, h, p.id), pares = dec(h.enc, s.salt);
  return Object.assign(base, recuentoJuego(s, h), {
    anio: soloAnio(h.anio), faltaContar: preguntaRegalo(s) && !haContado(p, h), jugado: !!j, acierto: !!(j && j.ok), elegido: j ? j.nombre : '',
    // Salen todos los del sorteo menos uno mismo, por orden alfabético: la lista no da ninguna pista
    personas: j ? [] : s.personas.filter(x => x.id !== p.id && x.id in pares).map(x => ({ id: x.id, nombre: x.nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre)),
  });
}
function adivinar(k, quien) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);   // dos pulsaciones a la vez no cuentan como dos intentos
  try {
    const d = leer(), r = porSecreto(d, k); if (!r) throw new Error('Enlace no válido');
    const s = r.s, p = r.p, h = registroActual(s);
    if (!h || !juegoAbierto(s, h) || !juegoEmpezado(h) || !participantes(s, h).some(x => x.id === p.id)) throw new Error('El juego no está abierto');
    if (!leerJugada(s, h, p.id)) {
      if (recuentoJuego(s, h).terminado) throw new Error('El juego ya ha terminado');
      const pares = dec(h.enc, s.salt), x = s.personas.find(y => y.id === quien);
      if (!x || x.id === p.id || !(x.id in pares)) throw new Error('Elige a una persona de la lista');
      PROPS().setProperty(claveJuego(s, h, p.id), JSON.stringify({ nombre: x.nombre, ok: pares[x.id] === p.id }));
    }
  } finally { lock.releaseLock(); }
  return datosJuego(k);
}
/* ---------- 📨 Correo de después del reparto ----------
   Un solo correo con lo que esté encendido en el sorteo: "¿Qué te regalaron?", "¿Quién te ha regalado?" o las dos.
   A cada uno le pregunta solo lo que le falta, así que enviarlo otra vez sirve de recordatorio. */
const preguntaRegalo = s => (s.encuestaRegalo || {}).activo !== false;
const preguntaJuego = s => !!(s.adivinar && s.adivinar.activo);
/* Sale solo el día siguiente del reparto, a la hora elegida */
function cuandoTrasReparto(s) {
  const f = s.evento && s.evento.fecha; if (!f) return 0;
  const d = new Date(f + 'T' + ((s.adivinar || {}).hora || '12:00') + ':00'); d.setDate(d.getDate() + 1);
  return d.getTime();
}
function enviarTrasReparto(sid, partes) {
  const d = leer(), s = buscarSorteo(d, sid), h = s && registroActual(s);
  if (!h) throw new Error('Todavía no hay sorteo');
  partes = partes || ['regalo', 'adivinar'];
  // Si hay un envío a medias se sigue ese, para no repetir el correo a quien ya lo tiene
  const aMedias = ['reparto', 'regalo', 'adivinar'].find(t => PROPS().getProperty('masivo_' + t + '_' + sid));
  if (aMedias) partes = aMedias === 'reparto' ? ['regalo', 'adivinar'] : [aMedias];
  const tipo = aMedias || (partes.length > 1 ? 'reparto' : partes[0]);
  const conRegalo = partes.indexOf('regalo') >= 0 && preguntaRegalo(s);
  const quiereJuego = partes.indexOf('adivinar') >= 0 && preguntaJuego(s);
  const conJuego = quiereJuego && juegoAbierto(s, h) && !(juegoEmpezado(h) && recuentoJuego(s, h).terminado);
  if (!conRegalo && !conJuego) throw new Error(!quiereJuego ? 'Este correo está apagado' : !juegoAbierto(s, h) ? 'Solo se puede adivinar cuando haya pasado el día del reparto' : 'El juego ya ha terminado');
  if (conJuego && !juegoEmpezado(h)) {
    h.adivina = { f: ahoraISO() };
    conDatos(dd => { const hh = registroActual(buscarSorteo(dd, sid)); if (hh && !juegoEmpezado(hh)) hh.adivina = h.adivina; });
  }
  const t = tema(s), hasta = conJuego ? fechaTexto({ fecha: Utilities.formatDate(new Date(finJuego(h)), Session.getScriptTimeZone(), 'yyyy-MM-dd') }) : '';
  const falta = p => ({ regalo: conRegalo && !haContado(p, h), juego: conJuego && !leerJugada(s, h, p.id) });
  const res = masivo(tipo, sid, null, participantes(s, h).filter(p => { const f = falta(p); return f.regalo || f.juego; }), p => {
    const f = falta(p), dos = f.regalo && f.juego, url = m => enlacePagina(d, 'amigo.html', { k: secretoDe(s.id, p.id), m: m });
    const titulo = dos ? '🎁 ¿Qué te regalaron? ¿Y quién?' : f.regalo ? '🎁 ¿Qué te regalaron?' : '🕵️ ¿Quién te ha regalado?';
    const nota = x => '<br><br><span style="font-size:13px;color:#7a6a5a">' + x + '</span>', raya = '<div style="border-top:2px dashed ' + t.acento + ';margin:22px 0"></div>';
    const texto = [], html = [];
    if (f.regalo) {
      texto.push('Cuéntanos qué te regalaron y si te gustó, para no repetirlo otro año: ' + url('recibido'));
      html.push((dos ? '<b style="font-size:20px">1. ¿Qué te regalaron?</b><br>' : '') + 'Cuéntanos <b>qué te regalaron</b> y si te gustó. Así, quien te regale otro año sabrá qué no repetir y acertará más.<br><br>' + boton(t, url('recibido'), '✍️ Contarlo') +
        nota('🤫 Puedes ser sincero: quien te ha regalado este año no verá lo que respondas.'));
    }
    if (f.juego) {
      texto.push('¿Sabes quién ha sido tu amigo invisible? Tienes un solo intento para adivinarlo: ' + url('adivinar'));
      html.push((dos ? '<b style="font-size:20px">2. ¿Quién te ha regalado?</b><br>' : '¿Sabes quién ha sido tu amigo invisible?<br><br>') + 'Elige un nombre y te diremos si has acertado. Piénsalo bien: <b>solo tienes un intento</b>.<br><br>' + boton(t, url('adivinar'), '🕵️ Adivinar') +
        nota('Puedes jugar hasta el ' + esc(hasta) + '. Al final verás en la misma página cuántos han acertado, sin nombres.'));
    }
    correo(p.email, titulo + ' · ' + s.nombre, 'Hola ' + p.nombre + '.\n\n' + texto.join('\n\n'),
      marco(t, titulo, esc(s.nombre), '¡Hola <b>' + esc(p.nombre) + '</b>! ' + t.emoji + '<br><br>' + html.join(raya)));
  });
  if (!res.pendientes) conDatos(dd => {
    const ss = buscarSorteo(dd, sid), hh = registroActual(ss);
    if (conRegalo) ss.encuestaRegalo = Object.assign({}, ss.encuestaRegalo || {}, { hecho: ahoraISO() });
    if (conJuego && hh && hh.adivina) hh.adivina.hecho = ahoraISO();
  });
  return res;
}

/* ============================================================
   TAREAS AUTOMÁTICAS (cada 15 minutos)
   ============================================================ */
function instalarTareas() {
  ScriptApp.getProjectTriggers().forEach(tr => { if (tr.getHandlerFunction() === 'tareas') ScriptApp.deleteTrigger(tr); });
  ScriptApp.newTrigger('tareas').timeBased().everyMinutes(15).create();
}
function tareasActivas() { return ScriptApp.getProjectTriggers().some(tr => tr.getHandlerFunction() === 'tareas'); }
function estado() {
  return { ok: true, version: VERSION, boton: true, tareas: tareasActivas(), restantes: MailApp.getRemainingDailyQuota(), copia: PROPS().getProperty('copia_f') || '' };
}
function tareas() {
  const c = codigoInstalado(); if (c) return c.tareas();
  AUTOMATICO = true;
  try { hacerTareas(); } finally { AUTOMATICO = false; }
}
function hacerTareas() {
  const d = leer(); if (!d || !d.sorteos) return;
  if (PROPS().getProperty('copia_dia') !== hoyTexto() || PROPS().getProperty('copia_pendiente')) hacerCopia(d);
  const ahora = Date.now();
  d.sorteos.forEach(s => {
    // 1) Sorteo programado
    (s.historial || []).filter(h => h.estado === 'programado' && h.programado && Date.parse(h.programado) <= ahora).forEach(h => {
      // Pasa a 'enviando' antes del primer correo: quien abra su enlace enseguida ya ve el sorteo nuevo
      try {
        conDatos(dd => { const hh = (buscarSorteo(dd, s.id).historial || []).find(x => x.id === h.id); if (hh) { hh.estado = 'enviando'; hh.enviandoDesde = ahoraISO(); hh.enviadoEn = ahoraISO(); } });
        enviarSorteo(s.id, h.anio);
      } catch (e) {}
    });
    // 1b) Sorteo a medio enviar (se cerró la app antes de tiempo o se acabó el cupo de correos del día)
    (s.historial || []).filter(h => h.estado === 'enviando' && Date.parse(h.enviandoDesde || h.creado || 0) < ahora - 10 * 60 * 1000).forEach(h => {
      if (hayCupo()) try { enviarSorteo(s.id, h.anio); } catch (e) {}
    });
    // 1c) Correos de una alta o baja que no llegaron a salir
    (s.historial || []).filter(h => (h.porAvisar || []).length && h.estado !== 'programado' && Date.parse(h.avisarDesde || 0) < ahora - 10 * 60 * 1000 && Date.parse(h.avisarDesde || 0) > ahora - 3 * 24 * 3600 * 1000).forEach(h => {
      if (hayCupo()) try { enviarAjuste(s.id, h.anio); } catch (e) {}
    });
    // 2) Recordatorios del cuestionario
    (s.recordatorios || []).forEach(rc => {
      if (!rc.fecha || rc.hecho || Date.parse(rc.fecha) > ahora) return;
      const pendientes = (s.personas || []).filter(p => p.activo !== false && !respondidoEsteAnio(p) && emailValido(p.email) && p.token);
      let n = 0, r;
      try { r = masivo('recordatorio' + Date.parse(rc.fecha), s.id, null, pendientes, p => enviarCuestionario(s.id, p.id, true)); } catch (e) { return; }
      n = (rc.enviados || 0) + r.enviados;
      if (r.pendientes) { conDatos(dd => { const rr = (buscarSorteo(dd, s.id).recordatorios || []).find(x => x.fecha === rc.fecha); if (rr) rr.enviados = n; }); return; }   // sigue cuando haya cupo
      conDatos(dd => { const rr = (buscarSorteo(dd, s.id).recordatorios || []).find(x => x.fecha === rc.fecha); if (rr) { rr.hecho = ahoraISO(); rr.enviados = n; } });
    });
    // 3) Recordatorio la víspera
    const vp = s.vispera;
    if (vp && vp.activo && vp.cuando && !vp.hecho && Date.parse(vp.cuando) <= ahora && Date.parse(vp.cuando) > ahora - 36 * 3600 * 1000) {
      let v = null; try { v = recordatorioVispera(d, s); } catch (e) {}
      if (v && !v.pendientes) conDatos(dd => { const ss = buscarSorteo(dd, s.id); if (ss.vispera && ss.vispera.cuando === vp.cuando) { ss.vispera.hecho = ahoraISO(); ss.vispera.enviados = v.enviados; } });
    }
    // 4) Correo de después del reparto. Un reparto de hace más de 3 días ya no lo manda solo, y tampoco lo que se
    // encienda cuando esa hora ya ha pasado. Lo que ya se haya enviado antes no se repite
    const hr = registroActual(s), cr = cuandoTrasReparto(s), desde = x => Date.parse((x || {}).desde || 0);
    if (hr && cr && cr <= ahora && cr > ahora - 3 * 24 * 3600 * 1000 && repartoHecho(s, hr)) {
      const partes = [];
      if (preguntaRegalo(s) && cr > desde(s.encuestaRegalo) && !regaloPedido(s, hr)) partes.push('regalo');
      if (preguntaJuego(s) && cr > desde(s.adivinar) && !(hr.adivina && hr.adivina.hecho)) partes.push('adivinar');
      if (partes.length) try { enviarTrasReparto(s.id, partes); } catch (e) {}
    }
  });
  try { reanudarMasivos(); } catch (e) {}
  limpiarEnviados(false);
}
const hayCupo = () => MailApp.getRemainingDailyQuota() > 0;

/* ---------- Borrar los correos de "Enviados" ---------- */
function limpiarEnviados(todo) {
  const d = leer();
  if (!todo && d && d.ajustes && d.ajustes.borrarEnviados === false) return 0;
  let n = 0;
  try { for (let i = 0; i < 20; i++) {
    const hilos = GmailApp.search(todo ? 'in:sent' : 'in:sent newer_than:2d', 0, 100);
    if (!hilos.length) break;
    GmailApp.moveThreadsToTrash(hilos); n += hilos.length;
    if (hilos.length < 100) break;
  } } catch (e) { if (todo) throw e; }   // que no parezca que ha fallado un correo que sí ha salido
  return n;
}

/* ---------- Números para el resumen (sin revelar parejas) ---------- */
function estadisticas(sid) {
  const d = leer(), s = buscarSorteo(d, sid), h = s && registroActual(s);
  if (!h) return { ok: true, preguntas: 0, respondidas: 0 };
  let preguntas = 0, respondidas = 0;
  Object.keys(dec(h.enc, s.salt)).forEach(gid => idsPreguntas('qg_' + gid + '_' + h.anio).forEach(id => { const q = leerPregunta(id); if (q) { preguntas++; if (q.resp) respondidas++; } }));
  return { ok: true, preguntas: preguntas, respondidas: respondidas, juego: juegoEmpezado(h) ? recuentoJuego(s, h) : null };
}

/* ---------- Enlaces antiguos del cuestionario (script.google.com/...?t=) ---------- */
function paginaAntigua(token) {
  const d = leer() || {};
  const url = enlacePagina(d, 'cuestionario.html', { t: token });
  return HtmlService.createHtmlOutput('<div style="font-family:Arial;text-align:center;padding:40px 16px"><h2>🎁 Tu cuestionario se ha mudado</h2><p><a target="_top" href="' + esc(url) + '" style="display:inline-block;background:#c0392b;color:#fff;padding:14px 22px;border-radius:12px;text-decoration:none;font-weight:bold">Abrir mi cuestionario</a></p></div>')
    .setTitle('Amigo invisible').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Ejecuta esta función desde el editor después de cada actualización para dar los permisos. */
function darPermisos() {
  Logger.log('Correos que puedes enviar hoy: ' + MailApp.getRemainingDailyQuota());
  Logger.log('Datos guardados: ' + (archivo() ? 'sí' : 'todavía no'));
  Logger.log('Tareas automáticas: ' + (tareasActivas() ? 'activas' : 'sin activar'));
  Logger.log('Correos en Enviados: ' + GmailApp.search('in:sent', 0, 1).length);
  Logger.log('Conexión con GitHub: ' + (UrlFetchApp.fetch(URL_CODIGO, { muteHttpExceptions: true }).getResponseCode() === 200 ? 'sí' : 'no'));
  Logger.log('Versión: ' + VERSION);
}
