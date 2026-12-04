// ============================================================
//   🔥 INFIERNO DE ACERO 🔥
//   Juego de guerra hecho con JavaScript puro + Canvas
// ============================================================
'use strict';

const canvas = document.getElementById('juego');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------
// 1. UTILIDADES
// ------------------------------------------------------------
const azar = (min, max) => Math.random() * (max - min) + min;
const limitar = (v, min, max) => Math.max(min, Math.min(max, v));

let W = 0, H = 0, SUELO = 0, escala = 1;

// ------------------------------------------------------------
// 2. BRILLOS PRE-DIBUJADOS (así el fuego corre fluido)
// ------------------------------------------------------------
function crearBrillo(r, g, b) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grad.addColorStop(0.4, `rgba(${r},${g},${b},0.55)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grad;
  x.fillRect(0, 0, 64, 64);
  return c;
}

const BRILLO = {
  blanco:   crearBrillo(255, 240, 190),
  amarillo: crearBrillo(255, 190, 30),
  naranja:  crearBrillo(255, 100, 0),
  rojo:     crearBrillo(190, 25, 0),
  humo:     crearBrillo(35, 28, 28),
};

function brillo(img, x, y, radio, alfa = 1, estirar = 1) {
  ctx.globalAlpha = alfa;
  ctx.drawImage(img, x - radio, y - radio * estirar, radio * 2, radio * 2 * estirar);
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------
// 3. SONIDO (generado por código, sin archivos)
// ------------------------------------------------------------
let audio = null, ruido = null, silencio = false;

function iniciarAudio() {
  if (audio) { audio.resume(); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audio = new Ctx();
  ruido = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const datos = ruido.getChannelData(0);
  for (let i = 0; i < datos.length; i++) datos[i] = Math.random() * 2 - 1;
}

function sonidoExplosion(volumen = 0.3, duracion = 0.5) {
  if (!audio || silencio) return;
  const t = audio.currentTime;
  const fuente = audio.createBufferSource();
  const filtro = audio.createBiquadFilter();
  const gan = audio.createGain();
  fuente.buffer = ruido;
  filtro.type = 'lowpass';
  filtro.frequency.setValueAtTime(900, t);
  filtro.frequency.exponentialRampToValueAtTime(60, t + duracion);
  gan.gain.setValueAtTime(volumen, t);
  gan.gain.exponentialRampToValueAtTime(0.001, t + duracion);
  fuente.connect(filtro).connect(gan).connect(audio.destination);
  fuente.start(t);
  fuente.stop(t + duracion);
}

function sonidoTono(desde, hasta, duracion, volumen = 0.08) {
  if (!audio || silencio) return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const gan = audio.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(desde, t);
  osc.frequency.exponentialRampToValueAtTime(hasta, t + duracion);
  gan.gain.setValueAtTime(volumen, t);
  gan.gain.exponentialRampToValueAtTime(0.001, t + duracion);
  osc.connect(gan).connect(audio.destination);
  osc.start(t);
  osc.stop(t + duracion);
}

// ------------------------------------------------------------
// 4. ESTADO DEL JUEGO
// ------------------------------------------------------------
let estado = 'inicio'; // inicio | jugando | pausa | muriendo | fin
let jugador, balas, enemigos, proyectiles, particulas, ondas, cajas, aereos;
let puntos = 0, oleada = 0, porSalir = 0, relojSalida = 0, esperaOleada = 0;
let sacudida = 0, destello = 0, tiempo = 0, relojMuerte = 0;
let record = 0;
try { record = Number(localStorage.getItem('infierno-record')) || 0; } catch (e) {}

function reiniciar() {
  jugador = {
    x: W / 2, vida: 100, angulo: -Math.PI / 2,
    recarga: 0, triple: 0, misiles: 3, retroceso: 0, golpe: 0,
  };
  balas = []; enemigos = []; proyectiles = []; particulas = [];
  ondas = []; cajas = []; aereos = [];
  puntos = 0; oleada = 0; porSalir = 0; esperaOleada = 0.3;
  sacudida = 0; destello = 0;
  actualizarHUD();
}

// ------------------------------------------------------------
// 5. ESCENARIO: ciudad en ruinas
// ------------------------------------------------------------
let edificios = [], focos = [], cielo = null;

function crearEscenario() {
  cielo = ctx.createLinearGradient(0, 0, 0, SUELO);
  cielo.addColorStop(0, '#07020a');
  cielo.addColorStop(0.5, '#2a0a10');
  cielo.addColorStop(0.82, '#8a1f08');
  cielo.addColorStop(1, '#ff7a14');

  edificios = [];
  for (let x = -20; x < W; ) {
    const ancho = azar(45, 100);
    const alto = azar(H * 0.12, H * 0.38);
    const techo = [];
    for (let i = 0; i <= 5; i++) techo.push(azar(-14, 14));
    const ventanas = [];
    for (let vy = SUELO - alto + 24; vy < SUELO - 20; vy += 24) {
      for (let vx = x + 10; vx < x + ancho - 14; vx += 18) {
        if (Math.random() < 0.18) ventanas.push({ x: vx, y: vy, fase: azar(0, 6) });
      }
    }
    edificios.push({ x, ancho, alto, techo, ventanas, arde: Math.random() < 0.35 });
    x += ancho + azar(2, 14);
  }

  focos = [];
  for (let x = 40; x < W; x += azar(130, 260)) focos.push(x);
}

function ajustarPantalla() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  SUELO = H - 60;
  escala = limitar(W / 900, 0.65, 1);
  crearEscenario();
  if (jugador) jugador.x = limitar(jugador.x, 40, W - 40);
}

// ------------------------------------------------------------
// 6. PARTÍCULAS: fuego, humo, chispas y explosiones
// ------------------------------------------------------------
function particula(tipo, x, y, vx, vy, vida, tam) {
  if (particulas.length > 1600) particulas.shift();
  particulas.push({ tipo, x, y, vx, vy, vida, max: vida, tam });
}

function llama(x, y, tam) {
  particula('fuego', x + azar(-tam, tam) * 0.6, y, azar(-12, 12), azar(-80, -35), azar(0.4, 0.9), tam);
}

function explotar(x, y, fuerza = 1) {
  for (let i = 0; i < 26 * fuerza; i++) {
    const a = azar(0, Math.PI * 2), v = azar(10, 170) * fuerza;
    particula('fuego', x, y, Math.cos(a) * v, Math.sin(a) * v - 30, azar(0.35, 0.95), azar(9, 24) * fuerza);
  }
  for (let i = 0; i < 18 * fuerza; i++) {
    const a = azar(0, Math.PI * 2), v = azar(150, 460);
    particula('chispa', x, y, Math.cos(a) * v, Math.sin(a) * v, azar(0.4, 1.1), azar(1, 3));
  }
  for (let i = 0; i < 8 * fuerza; i++) {
    particula('humo', x + azar(-20, 20), y + azar(-20, 20), azar(-30, 30), azar(-60, -15), azar(1, 2.2), azar(18, 34) * fuerza);
  }
  ondas.push({ x, y, r: 8, vida: 0.4, fuerza });
  sacudida = Math.min(28, sacudida + 7 * fuerza);
  destello = Math.min(0.22, destello + 0.06 * fuerza);
  sonidoExplosion(Math.min(0.5, 0.18 * fuerza), 0.35 + 0.25 * fuerza);
}

function actualizarParticulas(dt) {
  for (const p of particulas) {
    p.vida -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.tipo === 'fuego') { p.vx *= 0.96; p.vy = p.vy * 0.96 - 90 * dt; }
    if (p.tipo === 'humo')  { p.vx *= 0.98; p.tam += 14 * dt; }
    if (p.tipo === 'brasa') { p.vx += azar(-60, 60) * dt; }
    if (p.tipo === 'chispa') {
      p.vy += 520 * dt;
      if (p.y > SUELO && p.vy > 0) { p.y = SUELO; p.vy *= -0.4; p.vx *= 0.6; }
    }
  }
  particulas = particulas.filter((p) => p.vida > 0);

  for (const o of ondas) { o.vida -= dt; o.r += 430 * o.fuerza * dt; }
  ondas = ondas.filter((o) => o.vida > 0);
}

function dibujarParticulas() {
  // Primero el humo (normal) y luego el fuego (modo luz)
  for (const p of particulas) {
    if (p.tipo === 'humo') brillo(BRILLO.humo, p.x, p.y, p.tam, (p.vida / p.max) * 0.6);
  }

  ctx.globalCompositeOperation = 'lighter';
  for (const p of particulas) {
    const k = p.vida / p.max;
    if (p.tipo === 'fuego') {
      const img = k > 0.88 ? BRILLO.blanco : k > 0.62 ? BRILLO.amarillo : k > 0.3 ? BRILLO.naranja : BRILLO.rojo;
      const estirar = p.vy < -50 ? 1.7 : 1; // si sube, parece una llama
      brillo(img, p.x, p.y, p.tam * (0.3 + k * 0.7), Math.min(1, k * 1.4) * 0.7, estirar);
    } else if (p.tipo === 'chispa') {
      ctx.strokeStyle = `rgba(255,${Math.floor(110 + 140 * k)},40,${k})`;
      ctx.lineWidth = p.tam;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      ctx.stroke();
    } else if (p.tipo === 'brasa') {
      brillo(BRILLO.naranja, p.x, p.y, p.tam * 2, k);
    }
  }
  for (const o of ondas) {
    ctx.strokeStyle = `rgba(255,170,80,${o.vida * 2})`;
    ctx.lineWidth = 10 * o.vida + 1;
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
}

// Fuego permanente del escenario
function ambientar(dt) {
  for (const f of focos) {
    if (Math.random() < 38 * dt) {
      particula('fuego', f + azar(-14, 14), SUELO + 4, azar(-15, 15), azar(-190, -80), azar(0.6, 1.2), azar(14, 28));
    }
    if (Math.random() < 1.5 * dt) particula('humo', f, SUELO - 35, azar(5, 25), azar(-45, -20), 3, 20);
  }
  for (const e of edificios) {
    if (e.arde && Math.random() < 14 * dt) llama(e.x + e.ancho / 2, SUELO - e.alto + 6, azar(8, 15));
  }
  // Muro de llamas en primer plano
  for (let i = 0; i < 3; i++) {
    if (Math.random() < W * 0.04 * dt) {
      particula('fuego', azar(0, W), H + 12, azar(-20, 20), azar(-100, -40), azar(0.5, 1), azar(14, 30));
    }
  }
  if (Math.random() < 20 * dt) {
    particula('brasa', azar(0, W), SUELO, azar(-20, 40), azar(-110, -40), azar(2, 5), azar(1, 2.5));
  }
}

// ------------------------------------------------------------
// 7. ENEMIGOS
// ------------------------------------------------------------
function crearEnemigo(tipo) {
  const lado = Math.random() < 0.5 ? -1 : 1;
  const x = lado < 0 ? -70 : W + 70;
  const dir = -lado;
  const extra = oleada * 3;
  const base = { tipo, x, dir, fase: azar(0, 6), golpe: 0, disparo: azar(1, 2.5) };

  if (tipo === 'avion') {
    Object.assign(base, { y: azar(100, H * 0.38), w: 90, h: 30, vida: 3, vel: azar(90, 140) + extra, valor: 100 });
  } else if (tipo === 'dron') {
    Object.assign(base, { y: azar(110, H * 0.5), w: 40, h: 28, vida: 1, vel: azar(70, 110) + extra, valor: 60 });
  } else if (tipo === 'tanque') {
    Object.assign(base, { y: SUELO - 20, w: 82, h: 42, vida: 6, vel: azar(35, 55) + oleada, valor: 200,
                          alto: azar(0.08, 0.3) * W });
  } else {
    const vida = 40 + oleada * 8;
    Object.assign(base, { y: Math.max(185, H * 0.27), w: 220, h: 80, vida, vidaMax: vida, vel: 60, valor: 1500 });
  }
  base.w *= escala;
  base.h *= escala;
  enemigos.push(base);
}

function nuevaOleada() {
  oleada++;
  porSalir = 4 + oleada * 2;
  relojSalida = 0.6;
  if (oleada % 3 === 0) {
    crearEnemigo('jefe');
    anunciar('⚠ JEFE FINAL ⚠');
  } else {
    anunciar('OLEADA ' + oleada);
  }
  if (oleada > 1) jugador.misiles = Math.min(5, jugador.misiles + 1);
  actualizarHUD();
}

function anunciar(texto) {
  const a = $('aviso');
  a.textContent = texto;
  a.classList.remove('mostrar');
  void a.offsetWidth; // reinicia la animación CSS
  a.classList.add('mostrar');
}

function enemigoDispara(e, velocidad) {
  const dx = jugador.x - e.x, dy = SUELO - 25 - e.y;
  const d = Math.hypot(dx, dy) || 1;
  proyectiles.push({ x: e.x, y: e.y, vx: (dx / d) * velocidad, vy: (dy / d) * velocidad, g: 0, dano: 7, r: 6 });
}

function actualizarEnemigos(dt) {
  for (const e of enemigos) {
    e.fase += dt;
    e.golpe -= dt;
    e.disparo -= dt;
    const dentro = e.x > 0 && e.x < W;

    if (e.tipo === 'avion') {
      e.x += e.dir * e.vel * dt;
      if (e.disparo <= 0 && dentro) {
        proyectiles.push({ x: e.x, y: e.y + 15, vx: e.dir * e.vel * 0.5, vy: 20, g: 220, dano: 12, r: 8 });
        e.disparo = azar(1.4, 2.8);
      }
      if ((e.dir > 0 && e.x > W + 90) || (e.dir < 0 && e.x < -90)) e.dir *= -1;
    } else if (e.tipo === 'dron') {
      e.x += e.dir * e.vel * dt;
      e.y += Math.sin(e.fase * 3) * 60 * dt;
      if (e.x > W - 30) e.dir = -1;
      if (e.x < 30) e.dir = 1;
      if (e.disparo <= 0 && dentro) {
        enemigoDispara(e, 240 + oleada * 6);
        e.disparo = azar(1.8, 3.2);
      }
    } else if (e.tipo === 'tanque') {
      const meta = e.dir > 0 ? e.alto : W - e.alto;
      if ((meta - e.x) * e.dir > 0) e.x += e.dir * e.vel * dt;
      if (Math.random() < 8 * dt) particula('humo', e.x - e.dir * e.w / 2, SUELO - 12, -e.dir * 20, -20, 0.8, 8);
      if (e.disparo <= 0 && dentro) {
        enemigoDispara(e, 300);
        llama(e.x + e.dir * e.w * 0.6, e.y - 10, 14);
        e.disparo = azar(2, 3.5);
      }
    } else { // jefe
      e.x += e.dir * e.vel * dt;
      if (e.x > W - e.w / 2 && e.dir > 0) e.dir = -1;
      if (e.x < e.w / 2 && e.dir < 0) e.dir = 1;
      if (e.disparo <= 0 && dentro) {
        for (let i = -2; i <= 2; i++) {
          proyectiles.push({ x: e.x, y: e.y + 30, vx: i * 90, vy: 60, g: 150, dano: 10, r: 8 });
        }
        enemigoDispara(e, 330);
        e.disparo = azar(1.6, 2.4);
      }
      if (e.vida < e.vidaMax / 2 && Math.random() < 22 * dt) llama(e.x + azar(-60, 60), e.y, 14);
    }
  }
}

function danarEnemigo(e, dano) {
  if (e.vida <= 0) return;
  e.vida -= dano;
  e.golpe = 0.08;
  if (e.vida > 0) return;

  puntos += e.valor;
  const fuerza = e.tipo === 'jefe' ? 2.6 : e.tipo === 'dron' ? 0.8 : 1.4;
  explotar(e.x, e.y, fuerza);
  if (e.tipo === 'jefe') {
    for (let i = 0; i < 7; i++) explotar(e.x + azar(-100, 100), e.y + azar(-40, 40), 1);
  }
  if (Math.random() < 0.2 || e.tipo === 'jefe') {
    const tipos = ['vida', 'triple', 'misil'];
    cajas.push({ x: limitar(e.x, 30, W - 30), y: Math.min(e.y, SUELO - 80),
                 tipo: tipos[Math.floor(azar(0, 3))], vida: 11 });
  }
  actualizarHUD();
}

// ------------------------------------------------------------
// 8. JUGADOR, DISPAROS Y PREMIOS
// ------------------------------------------------------------
const teclas = {};
const mouse = { x: 0, y: 0, abajo: false, tactil: false };

function disparar() {
  const angulos = jugador.triple > 0 ? [-0.12, 0, 0.12] : [0];
  const largo = 52 * escala;
  const px = jugador.x, py = SUELO - 40 * escala;
  for (const desvio of angulos) {
    const a = jugador.angulo + desvio;
    balas.push({ x: px + Math.cos(a) * largo, y: py + Math.sin(a) * largo,
                 vx: Math.cos(a) * 850, vy: Math.sin(a) * 850, viva: true });
  }
  for (let i = 0; i < 5; i++) {
    const a = jugador.angulo + azar(-0.3, 0.3), v = azar(60, 220);
    particula('fuego', px + Math.cos(jugador.angulo) * largo, py + Math.sin(jugador.angulo) * largo,
              Math.cos(a) * v, Math.sin(a) * v, 0.2, 11);
  }
  jugador.recarga = 0.14;
  jugador.retroceso = 7;
  sacudida = Math.max(sacudida, 2);
  sonidoTono(220, 50, 0.1);
}

function ataqueAereo() {
  if (estado !== 'jugando' || jugador.misiles <= 0) return;
  jugador.misiles--;
  const total = 16;
  for (let i = 0; i < total; i++) {
    aereos.push({ x: (i + 0.5) * (W / total) + azar(-20, 20), y: -40 - azar(0, 350),
                  vx: 90, vy: azar(520, 680), meta: azar(H * 0.3, SUELO), viva: true });
  }
  anunciar('¡LLUVIA DE FUEGO!');
  sonidoTono(900, 100, 0.8, 0.1);
  actualizarHUD();
}

function herir(dano) {
  if (estado !== 'jugando') return;
  jugador.vida -= dano;
  jugador.golpe = 0.25;
  sacudida = Math.min(28, sacudida + 9);
  if (jugador.vida <= 0) {
    jugador.vida = 0;
    estado = 'muriendo';
    relojMuerte = 2;
    explotar(jugador.x, SUELO - 20, 3);
  }
  actualizarHUD();
}

function actualizarJugador(dt) {
  let mov = 0;
  if (teclas.KeyA || teclas.ArrowLeft) mov--;
  if (teclas.KeyD || teclas.ArrowRight) mov++;
  // En celular el tanque sigue tu dedo
  if (mouse.tactil && mouse.abajo && Math.abs(mouse.x - jugador.x) > 25) mov = Math.sign(mouse.x - jugador.x);
  jugador.x = limitar(jugador.x + mov * 300 * dt, 45, W - 45);

  let a = Math.atan2(mouse.y - (SUELO - 40 * escala), mouse.x - jugador.x);
  if (a > 0) a = a < Math.PI / 2 ? Math.min(a, 0.12) : Math.max(a, Math.PI - 0.12);
  jugador.angulo = a;

  jugador.recarga -= dt;
  jugador.triple -= dt;
  jugador.golpe -= dt;
  jugador.retroceso *= 0.85;
  if ((mouse.abajo || teclas.KeyF) && jugador.recarga <= 0) disparar();

  // Tanque dañado = humo y fuego
  if (jugador.vida < 40 && Math.random() < 20 * dt) llama(jugador.x - 15, SUELO - 30, 9);
}

function actualizarDisparos(dt) {
  // Mis balas
  for (const b of balas) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    particula('fuego', b.x, b.y, 0, 0, 0.14, 7);
    if (b.y > SUELO) { b.viva = false; explotar(b.x, SUELO, 0.25); }
    if (b.x < -20 || b.x > W + 20 || b.y < -20) b.viva = false;

    for (const e of enemigos) {
      if (b.viva && e.vida > 0 && Math.abs(b.x - e.x) < e.w / 2 && Math.abs(b.y - e.y) < e.h / 2 + 4) {
        b.viva = false;
        explotar(b.x, b.y, 0.3);
        danarEnemigo(e, 1);
      }
    }
    // Puedes reventar las bombas en el aire
    for (const p of proyectiles) {
      if (b.viva && !p.fuera && Math.hypot(b.x - p.x, b.y - p.y) < p.r + 8) {
        b.viva = false;
        p.fuera = true;
        puntos += 10;
        explotar(p.x, p.y, 0.45);
        actualizarHUD();
      }
    }
    for (const c of cajas) {
      if (b.viva && !c.tomada && Math.hypot(b.x - c.x, b.y - c.y) < 22) { b.viva = false; tomarCaja(c); }
    }
  }
  balas = balas.filter((b) => b.viva);

  // Disparos enemigos
  for (const p of proyectiles) {
    p.vy += p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    llama(p.x, p.y, 5);
    if (!p.fuera && Math.abs(p.x - jugador.x) < 42 * escala && p.y > SUELO - 48 * escala) {
      p.fuera = true;
      explotar(p.x, p.y, 0.8);
      herir(p.dano);
    } else if (!p.fuera && p.y >= SUELO) {
      p.fuera = true;
      explotar(p.x, SUELO, 0.7);
    }
  }
  proyectiles = proyectiles.filter((p) => !p.fuera && p.x > -60 && p.x < W + 60);

  // Misiles del ataque aéreo
  for (const m of aereos) {
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    llama(m.x - 4, m.y - 18, 9);
    const choca = enemigos.some((e) => e.vida > 0 && Math.abs(m.x - e.x) < e.w / 2 && Math.abs(m.y - e.y) < e.h / 2);
    if (choca || m.y >= m.meta) {
      m.viva = false;
      explotar(m.x, m.y, 1.2);
      for (const e of enemigos) {
        if (Math.hypot(m.x - e.x, m.y - e.y) < 90 + e.w / 3) danarEnemigo(e, 4);
      }
      for (const p of proyectiles) if (Math.hypot(m.x - p.x, m.y - p.y) < 90) p.fuera = true;
    }
  }
  aereos = aereos.filter((m) => m.viva);
  enemigos = enemigos.filter((e) => e.vida > 0);
}

function tomarCaja(c) {
  if (estado !== 'jugando') return;
  c.tomada = true;
  if (c.tipo === 'vida')   { jugador.vida = Math.min(100, jugador.vida + 30); anunciar('+30 BLINDAJE'); }
  if (c.tipo === 'triple') { jugador.triple = 9; anunciar('¡TRIPLE CAÑÓN!'); }
  if (c.tipo === 'misil')  { jugador.misiles = Math.min(5, jugador.misiles + 1); anunciar('+1 ATAQUE AÉREO'); }
  sonidoTono(300, 1200, 0.25);
  actualizarHUD();
}

function actualizarCajas(dt) {
  for (const c of cajas) {
    if (c.y < SUELO - 14) c.y += 65 * dt;
    else c.vida -= dt;
    if (!c.tomada && Math.abs(c.x - jugador.x) < 45 && c.y > SUELO - 60) tomarCaja(c);
  }
  cajas = cajas.filter((c) => !c.tomada && c.vida > 0);
}

// ------------------------------------------------------------
// 9. DIBUJOS
// ------------------------------------------------------------
function dibujarEscenario() {
  ctx.fillStyle = cielo;
  ctx.fillRect(-40, -40, W + 80, SUELO + 40);

  // Reflectores antiaéreos
  ctx.fillStyle = 'rgba(255,230,180,0.06)';
  for (const [origen, fase] of [[W * 0.2, 0], [W * 0.8, 2.5]]) {
    const punta = origen + Math.sin(tiempo * 0.6 + fase) * W * 0.3;
    ctx.beginPath();
    ctx.moveTo(origen, SUELO);
    ctx.lineTo(punta - 45, -40);
    ctx.lineTo(punta + 45, -40);
    ctx.fill();
  }

  // Resplandor del incendio en el horizonte
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    brillo(BRILLO.rojo, (i + 0.5) * W / 5, SUELO, W * 0.18 + Math.sin(tiempo * 3 + i * 2) * 12, 0.45);
  }
  ctx.globalCompositeOperation = 'source-over';

  // Edificios destruidos
  for (const e of edificios) {
    const cima = SUELO - e.alto;
    ctx.fillStyle = '#140708';
    ctx.beginPath();
    ctx.moveTo(e.x, SUELO);
    e.techo.forEach((d, i) => ctx.lineTo(e.x + (e.ancho / 5) * i, cima + d));
    ctx.lineTo(e.x + e.ancho, SUELO);
    ctx.fill();
    for (const v of e.ventanas) {
      const luz = 0.55 + Math.sin(tiempo * 8 + v.fase) * 0.35;
      ctx.fillStyle = `rgba(255,120,20,${luz})`;
      ctx.fillRect(v.x, v.y, 7, 10);
    }
  }

  // Suelo
  ctx.fillStyle = '#1b0d09';
  ctx.fillRect(-40, SUELO, W + 80, H - SUELO + 40);
  ctx.fillStyle = '#ff5a10';
  ctx.fillRect(-40, SUELO, W + 80, 2);
}

function dibujarTanque(x, dir, cuerpo, torre, angulo, retroceso, golpeado) {
  ctx.save();
  ctx.translate(x, SUELO);
  ctx.scale(escala, escala);

  // Orugas y ruedas
  ctx.fillStyle = '#0d0d0d';
  ctx.beginPath();
  ctx.roundRect(-42, -18, 84, 18, 9);
  ctx.fill();
  ctx.fillStyle = '#555';
  for (let i = -30; i <= 30; i += 15) {
    ctx.beginPath();
    ctx.arc(i, -9, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Casco
  ctx.fillStyle = golpeado ? '#fff' : cuerpo;
  ctx.beginPath();
  ctx.moveTo(-40, -18);
  ctx.lineTo(-30, -33);
  ctx.lineTo(30, -33);
  ctx.lineTo(40, -18);
  ctx.fill();
  // Cañón
  ctx.save();
  ctx.translate(0, -40);
  ctx.rotate(angulo);
  ctx.fillStyle = '#222';
  ctx.fillRect(-retroceso, -5, 50, 10);
  ctx.fillRect(44 - retroceso, -7, 9, 14);
  ctx.restore();
  // Torreta
  ctx.fillStyle = golpeado ? '#fff' : torre;
  ctx.beginPath();
  ctx.arc(0, -33, 18, Math.PI, 0);
  ctx.fill();
  // Estrella
  ctx.fillStyle = '#ffd000';
  ctx.font = '12px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('★', 0, -21);
  ctx.restore();
}

function dibujarEnemigo(e) {
  const golpeado = e.golpe > 0;
  if (e.tipo === 'tanque') {
    const angulo = Math.atan2(15, jugador.x - e.x);
    dibujarTanque(e.x, e.dir, '#5c1a1a', '#7a2626', e.dir > 0 ? angulo * 0.3 - 0.05 : Math.PI + 0.05, 0, golpeado);
    return;
  }

  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.scale(e.dir * escala, escala);
  ctx.fillStyle = golpeado ? '#fff' : '#2b2f36';
  ctx.strokeStyle = '#ff6a2a';
  ctx.lineWidth = 1.5;

  if (e.tipo === 'avion') {
    ctx.beginPath();
    ctx.moveTo(48, 0);
    ctx.lineTo(25, -9);
    ctx.lineTo(-30, -7);
    ctx.lineTo(-45, -22);
    ctx.lineTo(-42, 6);
    ctx.lineTo(20, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(12, 2);
    ctx.lineTo(-18, 24);
    ctx.lineTo(-10, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd27a';
    ctx.fillRect(16, -7, 12, 5);
  } else if (e.tipo === 'dron') {
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const helice = Math.abs(Math.sin(e.fase * 40)) * 11 + 3;
    ctx.beginPath();
    ctx.moveTo(-18, -2); ctx.lineTo(-22, -12);
    ctx.moveTo(18, -2);  ctx.lineTo(22, -12);
    ctx.moveTo(-22 - helice, -12); ctx.lineTo(-22 + helice, -12);
    ctx.moveTo(22 - helice, -12);  ctx.lineTo(22 + helice, -12);
    ctx.stroke();
    ctx.fillStyle = '#ff1010';
    ctx.beginPath();
    ctx.arc(5, 2, 4, 0, Math.PI * 2);
    ctx.fill();
  } else { // jefe: fortaleza voladora
    ctx.beginPath();
    ctx.moveTo(115, 5);
    ctx.lineTo(75, -28);
    ctx.lineTo(-65, -30);
    ctx.lineTo(-110, -52);
    ctx.lineTo(-100, 12);
    ctx.lineTo(-50, 35);
    ctx.lineTo(70, 33);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff3b10';
    for (let i = -50; i <= 50; i += 25) ctx.fillRect(i, -8, 12, 8);
    ctx.fillStyle = '#111';
    ctx.fillRect(-40, 33, 18, 14);
    ctx.fillRect(25, 33, 18, 14);
  }
  ctx.restore();

  // Turbinas encendidas
  if (e.tipo !== 'dron') {
    ctx.globalCompositeOperation = 'lighter';
    brillo(BRILLO.amarillo, e.x - e.dir * e.w * 0.5, e.y, 13 + azar(0, 7));
    ctx.globalCompositeOperation = 'source-over';
  }
  if (e.tipo === 'jefe') {
    ctx.fillStyle = '#000';
    ctx.fillRect(e.x - 80, e.y - e.h, 160, 8);
    ctx.fillStyle = '#ff2a00';
    ctx.fillRect(e.x - 80, e.y - e.h, 160 * Math.max(0, e.vida / e.vidaMax), 8);
  }
}

function dibujarObjetos() {
  // Cajas de premios con paracaídas
  const iconos = { vida: '➕', triple: '🔱', misil: '🚀' };
  for (const c of cajas) {
    if (c.vida < 3 && Math.floor(c.vida * 8) % 2) continue; // parpadea antes de irse
    if (c.y < SUELO - 14) {
      ctx.fillStyle = '#d8c9a8';
      ctx.beginPath();
      ctx.arc(c.x, c.y - 28, 20, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#d8c9a8';
      ctx.beginPath();
      ctx.moveTo(c.x - 20, c.y - 28); ctx.lineTo(c.x, c.y - 10); ctx.lineTo(c.x + 20, c.y - 28);
      ctx.stroke();
    }
    ctx.fillStyle = '#3f7d2c';
    ctx.fillRect(c.x - 14, c.y - 14, 28, 28);
    ctx.fillStyle = '#fff';
    ctx.font = '15px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(iconos[c.tipo], c.x, c.y + 1);
    ctx.textBaseline = 'alphabetic';
  }

  ctx.fillStyle = '#111';
  for (const p of proyectiles) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ddd';
  for (const m of aereos) ctx.fillRect(m.x - 3, m.y - 14, 6, 20);

  ctx.globalCompositeOperation = 'lighter';
  for (const b of balas) brillo(BRILLO.blanco, b.x, b.y, 10);
  for (const p of proyectiles) brillo(BRILLO.rojo, p.x, p.y, p.r * 2.5);
  ctx.globalCompositeOperation = 'source-over';
}

function dibujar() {
  ctx.save();
  if (sacudida > 0.3) ctx.translate(azar(-sacudida, sacudida), azar(-sacudida, sacudida) * 0.6);

  dibujarEscenario();
  for (const e of enemigos) dibujarEnemigo(e);
  if (estado === 'inicio' || (jugador.vida > 0)) {
    dibujarTanque(jugador.x, 1, '#3d5c2a', '#527a38', jugador.angulo, jugador.retroceso, jugador.golpe > 0.18);
  }
  dibujarObjetos();
  dibujarParticulas();
  ctx.restore();

  if (destello > 0.01) {
    ctx.fillStyle = `rgba(255,140,40,${destello})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (estado === 'pausa') {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffd000';
    ctx.font = '48px Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSA', W / 2, H / 2);
    ctx.font = '20px Impact, sans-serif';
    ctx.fillText('Presiona P o haz clic para seguir', W / 2, H / 2 + 36);
  }
}

function actualizarHUD() {
  $('puntos').textContent = puntos;
  $('oleada').textContent = Math.max(1, oleada);
  $('record').textContent = Math.max(record, puntos);
  $('vida').style.width = jugador.vida + '%';
  $('misiles').textContent = '🚀'.repeat(jugador.misiles) || '— sin misiles —';
}

// ------------------------------------------------------------
// 10. BUCLE PRINCIPAL
// ------------------------------------------------------------
function actualizar(dt) {
  tiempo += dt;
  sacudida *= Math.pow(0.002, dt);
  destello *= Math.pow(0.01, dt);
  ambientar(dt);
  actualizarParticulas(dt);

  // Batalla de fondo en el menú
  if ((estado === 'inicio' || estado === 'fin') && Math.random() < 1.2 * dt) {
    explotar(azar(0, W), azar(H * 0.15, H * 0.7), azar(0.4, 1));
  }
  if (estado !== 'jugando' && estado !== 'muriendo') return;

  if (estado === 'jugando') {
    actualizarJugador(dt);

    if (porSalir > 0) {
      relojSalida -= dt;
      if (relojSalida <= 0) {
        const opciones = ['avion', 'dron'];
        if (oleada > 1) opciones.push('tanque', 'dron');
        // En la primera oleada sale un tanque para estrenar
        const tipo = oleada === 1 && porSalir === 3 ? 'tanque' : opciones[Math.floor(azar(0, opciones.length))];
        crearEnemigo(tipo);
        porSalir--;
        relojSalida = Math.max(0.5, 2 - oleada * 0.15);
      }
    } else if (enemigos.length === 0) {
      esperaOleada -= dt;
      if (esperaOleada <= 0) { nuevaOleada(); esperaOleada = 2; }
    }
  }

  actualizarEnemigos(dt);
  actualizarDisparos(dt);
  actualizarCajas(dt);

  if (estado === 'muriendo') {
    relojMuerte -= dt;
    if (Math.random() < 6 * dt) explotar(jugador.x + azar(-60, 60), SUELO - azar(0, 60), 0.8);
    if (relojMuerte <= 0) terminar();
  }
}

function terminar() {
  estado = 'fin';
  const nuevo = puntos > record;
  if (nuevo) {
    record = puntos;
    try { localStorage.setItem('infierno-record', record); } catch (e) {}
  }
  $('resultado').textContent =
    `Puntos: ${puntos} · Oleada: ${oleada}` + (nuevo ? ' · 🏆 ¡NUEVO RÉCORD!' : '');
  $('pantalla-fin').classList.remove('oculto');
  enemigos = []; proyectiles = []; balas = []; cajas = []; aereos = [];
}

let anterior = 0;
function bucle(ahora) {
  const dt = Math.min((ahora - anterior) / 1000 || 0, 0.033);
  anterior = ahora;
  if (estado !== 'pausa') actualizar(dt);
  dibujar();
  requestAnimationFrame(bucle);
}

// ------------------------------------------------------------
// 11. CONTROLES
// ------------------------------------------------------------
function empezar() {
  iniciarAudio();
  reiniciar();
  estado = 'jugando';
  $('pantalla-inicio').classList.add('oculto');
  $('pantalla-fin').classList.add('oculto');
  document.activeElement.blur(); // para que ESPACIO no "pulse" el botón
}

$('btn-jugar').addEventListener('click', empezar);
$('btn-reiniciar').addEventListener('click', empezar);

window.addEventListener('keydown', (ev) => {
  teclas[ev.code] = true;
  if (ev.code === 'Space' && estado === 'jugando') {
    ev.preventDefault();
    if (!ev.repeat) ataqueAereo();
  }
  if (ev.code === 'KeyP') {
    if (estado === 'jugando') estado = 'pausa';
    else if (estado === 'pausa') estado = 'jugando';
  }
  if (ev.code === 'KeyM') silencio = !silencio;
});
window.addEventListener('keyup', (ev) => { teclas[ev.code] = false; });

function apuntar(ev) {
  mouse.x = ev.clientX;
  mouse.y = ev.clientY;
  mouse.tactil = ev.pointerType === 'touch';
}
canvas.addEventListener('pointermove', apuntar);
canvas.addEventListener('pointerdown', (ev) => {
  apuntar(ev);
  if (estado === 'pausa') { estado = 'jugando'; return; }
  if (ev.button === 2) ataqueAereo();
  else mouse.abajo = true;
});
window.addEventListener('pointerup', () => { mouse.abajo = false; });
window.addEventListener('pointercancel', () => { mouse.abajo = false; });
window.addEventListener('contextmenu', (ev) => ev.preventDefault());

// En celular: toca los cohetes del marcador para lanzar el ataque
$('misiles').style.pointerEvents = 'auto';
$('misiles').addEventListener('pointerdown', ataqueAereo);

window.addEventListener('blur', () => {
  for (const k in teclas) teclas[k] = false;
  mouse.abajo = false;
  if (estado === 'jugando') estado = 'pausa';
});
window.addEventListener('resize', ajustarPantalla);

// ------------------------------------------------------------
// 12. ¡ARRANCAMOS!
// ------------------------------------------------------------
ajustarPantalla();
reiniciar();
mouse.x = W / 2;
requestAnimationFrame(bucle);