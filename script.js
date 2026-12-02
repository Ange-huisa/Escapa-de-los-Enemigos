/**
 * ============================================================================
 * MOTOR DEL VIDEOJUEGO: ESCAPA DE LOS ENEMIGOS (CUBE SURVIVOR)
 * Implementación completa con física 2D, partículas, sonido procedural y 6 reglas
 * ============================================================================
 */

// --- 1. SISTEMA DE AUDIO PROCEDURAL (Web Audio API - Sin dependencias externas) ---
class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (!this.ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) this.ctx = new AudioContext();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playTone(freq, type, duration, vol = 0.15, slideFreq = null) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    if (slideFreq) {
      osc.frequency.exponentialRampToValueAtTime(slideFreq, this.ctx.currentTime + duration);
    }

    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  playStart() {
    this.playTone(330, 'triangle', 0.12, 0.18, 660);
    setTimeout(() => this.playTone(523.25, 'sine', 0.2, 0.18, 880), 90);
  }

  playDamage() {
    this.playTone(180, 'sawtooth', 0.32, 0.25, 55);
  }

  playWaveUp() {
    this.playTone(440, 'square', 0.12, 0.12, 587.33);
    setTimeout(() => this.playTone(659.25, 'square', 0.18, 0.12, 880), 100);
  }

  playPause(paused) {
    this.playTone(paused ? 400 : 520, 'sine', 0.1, 0.12, paused ? 280 : 680);
  }

  playGameOver() {
    this.playTone(300, 'sawtooth', 0.25, 0.2, 220);
    setTimeout(() => this.playTone(220, 'sawtooth', 0.25, 0.2, 150), 220);
    setTimeout(() => this.playTone(140, 'sawtooth', 0.45, 0.22, 70), 440);
  }
}

const audio = new ArcadeAudio();

// --- 2. REFERENCIAS AL DOM Y CANVAS ---
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const canvasContainer = document.getElementById('canvasContainer');

// Overlays
const overlayStart = document.getElementById('overlayStart');
const overlayPause = document.getElementById('overlayPause');
const overlayGameOver = document.getElementById('overlayGameOver');
const floatingAlert = document.getElementById('floatingAlert');

// HUD
const hudHearts = document.getElementById('hudHearts');
const hudLivesCount = document.getElementById('hudLivesCount');
const hudTime = document.getElementById('hudTime');
const hudWave = document.getElementById('hudWave');
const hudWaveBar = document.getElementById('hudWaveBar');
const hudNextWaveTimer = document.getElementById('hudNextWaveTimer');
const hudEnemies = document.getElementById('hudEnemies');
const hudSpeedMult = document.getElementById('hudSpeedMult');
const hudScore = document.getElementById('hudScore');
const hudHighScore = document.getElementById('hudHighScore');
const startHighScore = document.getElementById('startHighScore');

// Botones
const btnPauseHud = document.getElementById('btnPauseHud');
const pauseBtnIcon = document.getElementById('pauseBtnIcon');
const pauseBtnText = document.getElementById('pauseBtnText');

// --- 3. ESTADO GLOBAL DEL JUEGO ---
const GAME_CONFIG = {
  initialLives: 3,           // Regla 1: El jugador comienza con 3 vidas
  playerSpeed: 290,          // Píxeles por segundo
  playerSize: 26,
  baseEnemySpeed: 128,       // Velocidad inicial de persecución
  enemySize: 24,
  initialEnemies: 3,
  waveInterval: 10,          // Regla 4: Cada 10 segundos aumenta velocidad y aparece otro enemigo
  speedIncreaseFactor: 0.12, // +12% velocidad cada 10s
  invulnerableDuration: 1.4  // Segundos de inmunidad tras recibir golpe
};

let state = {
  status: 'START', // 'START' | 'PLAYING' | 'PAUSED' | 'GAMEOVER'
  lives: GAME_CONFIG.initialLives,
  elapsedTime: 0,
  waveTimer: 0,
  wave: 1,
  speedMultiplier: 1.0,
  score: 0,
  highScore: parseInt(localStorage.getItem('cubeSurvivorHighScore') || '0', 10),
  hitsTaken: 0,
  wavesCompleted: 0,
  pauseToggles: 0,
  lastTimestamp: 0,
  screenShake: 0
};

// Entidades
let player = {
  x: 400,
  y: 250,
  size: GAME_CONFIG.playerSize,
  vx: 0,
  vy: 0,
  invulnTimer: 0,
  trail: []
};

let enemies = [];
let particles = [];
let keys = {};
let touchInput = { up: false, down: false, left: false, right: false };

// --- 4. AJUSTE RESPONSIVO DEL CANVAS ---
function resizeCanvas() {
  const rect = canvasContainer.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Mantener jugador dentro de los límites tras redimensionar
  const w = rect.width;
  const h = rect.height;
  player.x = Math.max(player.size, Math.min(w - player.size, player.x));
  player.y = Math.max(player.size, Math.min(h - player.size, player.y));
}

window.addEventListener('resize', resizeCanvas);

// --- 5. LÓGICA DE ENTIDADES Y REGLAS ---

// Genera un enemigo en los bordes del mapa lejos del jugador
function spawnEnemy(isWaveSpawn = false) {
  const rect = canvasContainer.getBoundingClientRect();
  const w = rect.width || 800;
  const h = rect.height || 500;
  const margin = 25;
  let x, y;
  let attempts = 0;

  do {
    const edge = Math.floor(Math.random() * 4);
    if (edge === 0) { x = Math.random() * w; y = margin; } // Arriba
    else if (edge === 1) { x = w - margin; y = Math.random() * h; } // Derecha
    else if (edge === 2) { x = Math.random() * w; y = h - margin; } // Abajo
    else { x = margin; y = Math.random() * h; } // Izquierda
    attempts++;
  } while (Math.hypot(x - player.x, y - player.y) < 160 && attempts < 15);

  const colors = ['#ff2a85', '#f97316', '#a855f7', '#ef4444'];
  const color = isWaveSpawn ? '#fbbf24' : colors[enemies.length % colors.length];

  enemies.push({
    x,
    y,
    size: GAME_CONFIG.enemySize,
    color,
    angle: 0,
    spinSpeed: (Math.random() > 0.5 ? 1 : -1) * (1.8 + Math.random() * 1.5),
    speedOffset: 0.92 + Math.random() * 0.18
  });

  createExplosion(x, y, color, 14);
}

// Crea partículas visuales para impactos y spawns
function createExplosion(x, y, color, count = 18) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const speed = 60 + Math.random() * 190;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 3 + Math.random() * 4,
      color,
      alpha: 1,
      life: 0.45 + Math.random() * 0.35
    });
  }
}

function showBannerAlert(text) {
  floatingAlert.textContent = text;
  floatingAlert.style.opacity = '1';
  clearTimeout(floatingAlert._timeout);
  floatingAlert._timeout = setTimeout(() => {
    floatingAlert.style.opacity = '0';
  }, 2400);
}

// Inicia o reinicia una partida aplicando Regla 1 (3 vidas)
function startNewGame() {
  resizeCanvas();
  const rect = canvasContainer.getBoundingClientRect();

  state.status = 'PLAYING';
  state.lives = GAME_CONFIG.initialLives;
  state.elapsedTime = 0;
  state.waveTimer = 0;
  state.wave = 1;
  state.speedMultiplier = 1.0;
  state.score = 0;
  state.hitsTaken = 0;
  state.wavesCompleted = 0;
  state.screenShake = 0;

  player.x = rect.width / 2;
  player.y = rect.height / 2;
  player.invulnTimer = 1.0;
  player.trail = [];

  enemies = [];
  particles = [];

  for (let i = 0; i < GAME_CONFIG.initialEnemies; i++) {
    spawnEnemy(false);
  }

  overlayStart.classList.add('hidden');
  overlayPause.classList.add('hidden');
  overlayGameOver.classList.add('hidden');

  btnPauseHud.disabled = false;
  pauseBtnIcon.textContent = '⏸️';
  pauseBtnText.textContent = 'Pausar (P)';

  audio.playStart();
  updateHUD();
  updateRuleVerifier();

  state.lastTimestamp = performance.now();
  requestAnimationFrame(gameLoop);
}

// Regla 6: Pausar y continuar el juego
function togglePause() {
  if (state.status === 'PLAYING') {
    state.status = 'PAUSED';
    state.pauseToggles++;
    overlayPause.classList.remove('hidden');
    pauseBtnIcon.textContent = '▶️';
    pauseBtnText.textContent = 'Continuar';
    audio.playPause(true);
    updateRuleVerifier();
  } else if (state.status === 'PAUSED') {
    state.status = 'PLAYING';
    state.pauseToggles++;
    overlayPause.classList.add('hidden');
    pauseBtnIcon.textContent = '⏸️';
    pauseBtnText.textContent = 'Pausar (P)';
    audio.playPause(false);
    updateRuleVerifier();
    state.lastTimestamp = performance.now();
    requestAnimationFrame(gameLoop);
  }
}

// Regla 5: Terminar partida cuando las vidas llegan a 0
function triggerGameOver() {
  state.status = 'GAMEOVER';
  btnPauseHud.disabled = true;
  audio.playGameOver();

  const finalPts = Math.floor(state.score);
  if (finalPts > state.highScore) {
    state.highScore = finalPts;
    localStorage.setItem('cubeSurvivorHighScore', state.highScore.toString());
  }

  document.getElementById('finalTime').textContent = `${state.elapsedTime.toFixed(1)}s`;
  document.getElementById('finalScore').textContent = `${finalPts} pts`;
  document.getElementById('finalHighScore').textContent = `${state.highScore} pts`;
  hudHighScore.textContent = `${state.highScore}`;
  startHighScore.textContent = `${state.highScore} pts`;

  overlayGameOver.classList.remove('hidden');
  updateRuleVerifier();
}

// --- 6. ACTUALIZACIÓN FÍSICA POR FOTOGRAMA ---
function update(dt) {
  const rect = canvasContainer.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;

  // Actualizar tiempo y puntuación
  state.elapsedTime += dt;
  state.waveTimer += dt;
  state.score += dt * 100 * state.speedMultiplier;

  if (state.screenShake > 0) {
    state.screenShake = Math.max(0, state.screenShake - dt * 25);
  }

  // REGLA 4: Cada 10 segundos aumenta la velocidad y aparece otro enemigo
  if (state.waveTimer >= GAME_CONFIG.waveInterval) {
    state.waveTimer -= GAME_CONFIG.waveInterval;
    state.wave++;
    state.wavesCompleted++;
    state.speedMultiplier = +(1 + (state.wave - 1) * GAME_CONFIG.speedIncreaseFactor).toFixed(2);
    spawnEnemy(true);
    audio.playWaveUp();
    showBannerAlert(`⚡ ¡OLEADA ${state.wave}! +1 ENEMIGO Y VELOCIDAD ${state.speedMultiplier}x`);
  }

  // Movimiento del jugador (WASD / Flechas / Táctil)
  let moveX = 0;
  let moveY = 0;
  if (keys['KeyW'] || keys['ArrowUp'] || touchInput.up) moveY -= 1;
  if (keys['KeyS'] || keys['ArrowDown'] || touchInput.down) moveY += 1;
  if (keys['KeyA'] || keys['ArrowLeft'] || touchInput.left) moveX -= 1;
  if (keys['KeyD'] || keys['ArrowRight'] || touchInput.right) moveX += 1;

  if (moveX !== 0 && moveY !== 0) {
    const inv = 1 / Math.SQRT2;
    moveX *= inv;
    moveY *= inv;
  }

  player.x += moveX * GAME_CONFIG.playerSpeed * dt;
  player.y += moveY * GAME_CONFIG.playerSpeed * dt;

  // Límites de pantalla para el jugador
  const halfP = player.size / 2;
  player.x = Math.max(halfP + 4, Math.min(width - halfP - 4, player.x));
  player.y = Math.max(halfP + 4, Math.min(height - halfP - 4, player.y));

  // Estela visual del jugador
  player.trail.push({ x: player.x, y: player.y, alpha: 0.55 });
  if (player.trail.length > 10) player.trail.shift();
  player.trail.forEach(t => t.alpha *= 0.86);

  if (player.invulnTimer > 0) {
    player.invulnTimer = Math.max(0, player.invulnTimer - dt);
  }

  // REGLA 2: Los enemigos persiguen continuamente al personaje
  const currentEnemySpeed = GAME_CONFIG.baseEnemySpeed * state.speedMultiplier;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const dist = Math.hypot(dx, dy) || 1;

    // Vector normalizado hacia el jugador
    let vx = (dx / dist) * currentEnemySpeed * e.speedOffset;
    let vy = (dy / dist) * currentEnemySpeed * e.speedOffset;

    // Separación suave entre enemigos para que no se apilen en un solo píxel
    for (let j = 0; j < enemies.length; j++) {
      if (i === j) continue;
      const other = enemies[j];
      const sepX = e.x - other.x;
      const sepY = e.y - other.y;
      const sepDist = Math.hypot(sepX, sepY);
      if (sepDist > 0 && sepDist < e.size * 1.25) {
        vx += (sepX / sepDist) * 55;
        vy += (sepY / sepDist) * 55;
      }
    }

    e.x += vx * dt;
    e.y += vy * dt;
    e.angle += e.spinSpeed * dt;

    // REGLA 3: Al tocar un enemigo, se pierde una vida
    const hitDistance = (player.size + e.size) * 0.46;
    if (dist < hitDistance && player.invulnTimer <= 0) {
      state.lives = Math.max(0, state.lives - 1);
      state.hitsTaken++;
      player.invulnTimer = GAME_CONFIG.invulnerableDuration;
      state.screenShake = 10;

      // Empujar al enemigo hacia atrás para evitar daño repetido
      e.x -= (dx / dist) * 85;
      e.y -= (dy / dist) * 85;

      createExplosion(player.x, player.y, '#ff2a85', 24);
      audio.playDamage();
      updateHUD();

      // REGLA 5: Cuando las vidas llegan a cero, termina la partida
      if (state.lives <= 0) {
        triggerGameOver();
        return;
      } else {
        showBannerAlert(`💔 ¡IMPACTO! TE QUEDAN ${state.lives} ${state.lives === 1 ? 'VIDA' : 'VIDAS'}`);
      }
    }
  }

  // Actualizar partículas
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    p.alpha = Math.max(0, p.life * 1.5);
    if (p.life <= 0) particles.splice(i, 1);
  }

  updateHUD();
  updateRuleVerifier();
}

// --- 7. RENDERIZADO GRÁFICO EN CANVAS ---
function draw() {
  const rect = canvasContainer.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;

  ctx.save();

  // Efecto de vibración al recibir impacto
  if (state.screenShake > 0) {
    const sx = (Math.random() - 0.5) * state.screenShake;
    const sy = (Math.random() - 0.5) * state.screenShake;
    ctx.translate(sx, sy);
  }

  // Fondo oscuro con cuadrícula neón estilo Cube Survivor
  ctx.fillStyle = '#080c1a';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(0, 243, 255, 0.06)';
  ctx.lineWidth = 1;
  const gridSize = 40;
  for (let x = 0; x < width; x += gridSize) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += gridSize) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Dibujar partículas
  particles.forEach(p => {
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 10;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    ctx.restore();
  });

  // Dibujar estela del jugador
  player.trail.forEach((t, idx) => {
    const ratio = (idx + 1) / player.trail.length;
    const s = player.size * ratio * 0.75;
    ctx.fillStyle = `rgba(0, 243, 255, ${t.alpha * 0.35})`;
    ctx.fillRect(t.x - s / 2, t.y - s / 2, s, s);
  });

  // Dibujar Jugador (Cubo neón cyan con parpadeo si es invulnerable)
  const isBlinking = player.invulnTimer > 0 && Math.floor(player.invulnTimer * 14) % 2 === 0;
  if (!isBlinking) {
    ctx.save();
    ctx.translate(player.x, player.y);

    // Aura de escudo si está invulnerable
    if (player.invulnTimer > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, player.size * 0.9, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(0, 243, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.shadowColor = '#00f3ff';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#00f3ff';
    ctx.fillRect(-player.size / 2, -player.size / 2, player.size, player.size);

    // Núcleo interior brillante
    ctx.fillStyle = '#ffffff';
    const inner = player.size * 0.45;
    ctx.fillRect(-inner / 2, -inner / 2, inner, inner);
    ctx.restore();
  }

  // Dibujar Enemigos (Cubos hostiles que persiguen al jugador)
  enemies.forEach(e => {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.angle);

    ctx.shadowColor = e.color;
    ctx.shadowBlur = 15;
    ctx.fillStyle = e.color;
    ctx.fillRect(-e.size / 2, -e.size / 2, e.size, e.size);

    // Borde y núcleo oscuro hostil
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-e.size / 2, -e.size / 2, e.size, e.size);

    ctx.fillStyle = '#090d16';
    const core = e.size * 0.36;
    ctx.fillRect(-core / 2, -core / 2, core, core);
    ctx.restore();
  });

  ctx.restore();
}

// Bucle principal a 60 FPS
function gameLoop(timestamp) {
  if (state.status !== 'PLAYING') return;

  const dt = Math.min(0.05, (timestamp - state.lastTimestamp) / 1000);
  state.lastTimestamp = timestamp;

  update(dt);
  draw();

  if (state.status === 'PLAYING') {
    requestAnimationFrame(gameLoop);
  }
}

// --- 8. ACTUALIZACIÓN DEL HUD Y VERIFICADOR DE REGLAS ---
function updateHUD() {
  hudLivesCount.textContent = state.lives;

  // Renderizar corazones (Regla 1 y 3)
  let heartsHTML = '';
  for (let i = 0; i < GAME_CONFIG.initialLives; i++) {
    if (i < state.lives) {
      heartsHTML += `<span class="heart-active">❤️</span>`;
    } else {
      heartsHTML += `<span class="opacity-25 grayscale">🖤</span>`;
    }
  }
  hudHearts.innerHTML = heartsHTML;

  hudTime.textContent = `${state.elapsedTime.toFixed(1)}s`;
  hudWave.textContent = state.wave;

  const remaining = Math.max(0, GAME_CONFIG.waveInterval - state.waveTimer);
  hudNextWaveTimer.textContent = `${Math.ceil(remaining)}s`;
  const progressPct = Math.min(100, (state.waveTimer / GAME_CONFIG.waveInterval) * 100);
  hudWaveBar.style.width = `${progressPct}%`;

  hudEnemies.textContent = enemies.length;
  hudSpeedMult.textContent = `${state.speedMultiplier.toFixed(2)}x`;
  hudScore.textContent = Math.floor(state.score);
  hudHighScore.textContent = state.highScore;
}

function updateRuleVerifier() {
  document.getElementById('rule-1-detail').textContent =
    `Vidas actuales: ${state.lives} de ${GAME_CONFIG.initialLives} iniciales`;

  document.getElementById('rule-2-detail').textContent =
    state.status === 'PLAYING'
      ? `${enemies.length} enemigos rastreando (X:${Math.round(player.x)}, Y:${Math.round(player.y)})`
      : `IA lista con ${enemies.length} perseguidores`;

  document.getElementById('rule-3-detail').textContent =
    `Colisiones detectadas: ${state.hitsTaken} | Escudo: ${player.invulnTimer > 0 ? 'ACTIVO' : 'Listo'}`;

  document.getElementById('rule-4-detail').textContent =
    `Oleada ${state.wave} • Vel. ${state.speedMultiplier.toFixed(2)}x • Próx. en ${(GAME_CONFIG.waveInterval - state.waveTimer).toFixed(1)}s`;

  document.getElementById('rule-5-detail').textContent =
    state.lives === 0 ? '¡ACTIVADA! Fin del juego ejecutado' : `Activa (se dispara si vidas == 0)`;

  document.getElementById('rule-6-detail').textContent =
    `Estado: ${state.status} (Alternado ${state.pauseToggles} veces)`;
}

// --- 9. EVENTOS DE TECLADO, TÁCTIL Y BOTONES ---
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  keys[e.code] = true;

  // Regla 6: Pausa con P o Escape
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state.status === 'PLAYING' || state.status === 'PAUSED') {
      togglePause();
    }
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

// Controles táctiles en pantalla
document.querySelectorAll('.dpad-btn').forEach(btn => {
  const dir = btn.dataset.dir;
  const startPress = (e) => {
    e.preventDefault();
    touchInput[dir] = true;
    btn.classList.add('pressed');
  };
  const endPress = (e) => {
    e.preventDefault();
    touchInput[dir] = false;
    btn.classList.remove('pressed');
  };
  btn.addEventListener('touchstart', startPress, { passive: false });
  btn.addEventListener('touchend', endPress, { passive: false });
  btn.addEventListener('mousedown', startPress);
  btn.addEventListener('mouseup', endPress);
  btn.addEventListener('mouseleave', endPress);
});

// Botones principales de flujo
document.getElementById('btnStartGame').addEventListener('click', startNewGame);
document.getElementById('btnRestartGame').addEventListener('click', startNewGame);
document.getElementById('btnRestartFromPause').addEventListener('click', startNewGame);
document.getElementById('btnResumeGame').addEventListener('click', togglePause);
btnPauseHud.addEventListener('click', togglePause);

// Control de sonido
document.getElementById('btnSoundToggle').addEventListener('click', () => {
  audio.enabled = !audio.enabled;
  document.getElementById('soundIcon').textContent = audio.enabled ? '🔊' : '🔇';
  const label = document.querySelector('#btnSoundToggle span:last-child');
  if (label) label.textContent = audio.enabled ? 'Sonido: ON' : 'Sonido: OFF';
});

// Modales de Reglas y GitHub
const modalRules = document.getElementById('modalRules');
document.getElementById('btnRulesModal').addEventListener('click', () => modalRules.classList.remove('hidden'));
document.getElementById('closeRulesModal').addEventListener('click', () => modalRules.classList.add('hidden'));
document.getElementById('okRulesModal').addEventListener('click', () => modalRules.classList.add('hidden'));

const modalGithub = document.getElementById('modalGithub');
document.getElementById('btnGithubModal').addEventListener('click', () => modalGithub.classList.remove('hidden'));
document.getElementById('closeGithubModal').addEventListener('click', () => modalGithub.classList.add('hidden'));

// --- 10. GENERADOR DE ARCHIVOS PARA REPOSITORIO GITHUB ---
const REPO_FILES = {
  'index.html': `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Escapa de los Enemigos | Cube Survivor</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <header class="topbar">
    <h1>ESCAPA DE LOS ENEMIGOS</h1>
    <div class="hud">
      <span>Vidas: <strong id="lives">3</strong></span>
      <span>Tiempo: <strong id="time">0.0s</strong></span>
      <span>Oleada: <strong id="wave">1</strong></span>
      <span>Puntuación: <strong id="score">0</strong></span>
      <button id="pauseBtn">Pausar (P)</button>
    </div>
  </header>

  <main class="game-container">
    <canvas id="gameCanvas" width="800" height="500"></canvas>
    <div id="overlay" class="overlay">
      <h2 id="overlayTitle">ESCAPA DE LOS ENEMIGOS</h2>
      <p id="overlayMsg">Usa WASD o Flechas para moverte. Sobrevive cada 10 segundos.</p>
      <button id="startBtn">Iniciar Partida</button>
    </div>
  </main>

  <script src="script.js"><\/script>
</body>
</html>`,

  'style.css': `/* Estilos Arcade Neón - Escapa de los Enemigos */
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
}

body {
  background: #060913;
  color: #f8fafc;
  display: flex;
  flex-direction: column;
  align-items: center;
  min-height: 100vh;
}

.topbar {
  width: 100%;
  max-width: 840px;
  padding: 1rem;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

.topbar h1 {
  font-size: 1.25rem;
  color: #00f3ff;
  text-shadow: 0 0 10px rgba(0, 243, 255, 0.6);
}

.hud {
  display: flex;
  align-items: center;
  gap: 1rem;
  font-size: 0.95rem;
}

.game-container {
  position: relative;
  width: 95%;
  max-width: 800px;
  border: 2px solid #00f3ff;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 0 25px rgba(0, 243, 255, 0.2);
}

canvas {
  display: block;
  width: 100%;
  background: #0b1021;
}

.overlay {
  position: absolute;
  inset: 0;
  background: rgba(6, 9, 19, 0.88);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  padding: 2rem;
  gap: 1rem;
}

.overlay.hidden {
  display: none;
}

button {
  background: linear-gradient(135deg, #06b6d4, #2563eb);
  color: white;
  border: none;
  padding: 0.65rem 1.4rem;
  border-radius: 8px;
  font-weight: bold;
  cursor: pointer;
}

button:hover {
  filter: brightness(1.15);
}`,

  'script.js': `// Escapa de los Enemigos - Lógica Principal (Cube Survivor)
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const livesEl = document.getElementById('lives');
const timeEl = document.getElementById('time');
const waveEl = document.getElementById('wave');
const scoreEl = document.getElementById('score');
const pauseBtn = document.getElementById('pauseBtn');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayMsg = document.getElementById('overlayMsg');
const startBtn = document.getElementById('startBtn');

let isRunning = false;
let isPaused = false;
let lives = 3;
let elapsedTime = 0;
let waveTimer = 0;
let wave = 1;
let speedMultiplier = 1;
let score = 0;
let lastTime = 0;

const player = { x: 400, y: 250, size: 24, speed: 270, invuln: 0 };
let enemies = [];
const keys = {};

function spawnEnemy() {
  const edge = Math.floor(Math.random() * 4);
  let x = 20, y = 20;
  if (edge === 0) { x = Math.random() * canvas.width; y = 15; }
  if (edge === 1) { x = canvas.width - 15; y = Math.random() * canvas.height; }
  if (edge === 2) { x = Math.random() * canvas.width; y = canvas.height - 15; }
  if (edge === 3) { x = 15; y = Math.random() * canvas.height; }
  enemies.push({ x, y, size: 22, baseSpeed: 125 });
}

function startGame() {
  lives = 3;
  elapsedTime = 0;
  waveTimer = 0;
  wave = 1;
  speedMultiplier = 1;
  score = 0;
  player.x = canvas.width / 2;
  player.y = canvas.height / 2;
  player.invuln = 1;
  enemies = [];
  for (let i = 0; i < 3; i++) spawnEnemy();

  isRunning = true;
  isPaused = false;
  overlay.classList.add('hidden');
  lastTime = performance.now();
  requestAnimationFrame(loop);
}

function togglePause() {
  if (!isRunning) return;
  isPaused = !isPaused;
  if (isPaused) {
    overlayTitle.textContent = 'JUEGO EN PAUSA';
    overlayMsg.textContent = 'Presiona P o el botón para continuar.';
    startBtn.textContent = 'Continuar';
    overlay.classList.remove('hidden');
  } else {
    overlay.classList.add('hidden');
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }
}

function update(dt) {
  elapsedTime += dt;
  waveTimer += dt;
  score += dt * 100 * speedMultiplier;

  if (waveTimer >= 10) {
    waveTimer -= 10;
    wave++;
    speedMultiplier += 0.12;
    spawnEnemy();
  }

  let dx = 0, dy = 0;
  if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
  if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
  if (dx !== 0 && dy !== 0) { dx *= 0.7071; dy *= 0.7071; }

  player.x = Math.max(15, Math.min(canvas.width - 15, player.x + dx * player.speed * dt));
  player.y = Math.max(15, Math.min(canvas.height - 15, player.y + dy * player.speed * dt));
  if (player.invuln > 0) player.invuln -= dt;

  enemies.forEach(enemy => {
    const vx = player.x - enemy.x;
    const vy = player.y - enemy.y;
    const dist = Math.hypot(vx, vy) || 1;
    enemy.x += (vx / dist) * enemy.baseSpeed * speedMultiplier * dt;
    enemy.y += (vy / dist) * enemy.baseSpeed * speedMultiplier * dt;

    if (dist < (player.size + enemy.size) / 2 && player.invuln <= 0) {
      lives--;
      player.invuln = 1.3;
      enemy.x -= (vx / dist) * 70;
      enemy.y -= (vy / dist) * 70;

      if (lives <= 0) {
        isRunning = false;
        overlayTitle.textContent = 'FIN DEL JUEGO';
        overlayMsg.textContent = \`Sobreviviste \${elapsedTime.toFixed(1)}s | Puntos: \${Math.floor(score)}\`;
        startBtn.textContent = 'Reiniciar';
        overlay.classList.remove('hidden');
      }
    }
  });

  livesEl.textContent = lives;
  timeEl.textContent = elapsedTime.toFixed(1) + 's';
  waveEl.textContent = wave;
  scoreEl.textContent = Math.floor(score);
}

function draw() {
  ctx.fillStyle = '#0b1021';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = player.invuln > 0 ? '#67e8f9' : '#00f3ff';
  ctx.fillRect(player.x - player.size / 2, player.y - player.size / 2, player.size, player.size);

  ctx.fillStyle = '#ff2a85';
  enemies.forEach(e => {
    ctx.fillRect(e.x - e.size / 2, e.y - e.size / 2, e.size, e.size);
  });
}

function loop(timestamp) {
  if (!isRunning || isPaused) return;
  const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
  lastTime = timestamp;
  update(dt);
  draw();
  if (isRunning) requestAnimationFrame(loop);
}

window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
});
window.addEventListener('keyup', e => keys[e.code] = false);
pauseBtn.addEventListener('click', togglePause);
startBtn.addEventListener('click', () => isPaused ? togglePause() : startGame());`,

  'README.md': `# 🎮 Escapa de los Enemigos (Cube Survivor)

Videojuego arcade de supervivencia desarrollado en **HTML5 Canvas, CSS3 y JavaScript puro (Vanilla JS)**.

## 🕹️ Reglas Implementadas
1. **3 Vidas Iniciales:** El jugador comienza cada partida con 3 vidas.
2. **Persecución Continua:** Los enemigos calculan constantemente la dirección hacia el jugador para perseguirlo.
3. **Sistema de Daño:** Al tocar un enemigo se pierde 1 vida y se activa un breve escudo de invulnerabilidad.
4. **Dificultad Progresiva (cada 10s):** Cada 10 segundos aumenta la velocidad de los enemigos y aparece un nuevo enemigo en el mapa.
5. **Fin de Partida:** Cuando las vidas llegan a 0, finaliza el juego mostrando el tiempo sobrevivido y la puntuación.
6. **Pausa y Continuación:** Puedes pausar y reanudar en cualquier momento con la tecla \`P\`, \`ESC\` o el botón en pantalla.`
};

function downloadRepoFile(filename) {
  const content = REPO_FILES[filename];
  if (!content) return;
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  const feedback = document.getElementById('downloadFeedback');
  if (feedback) feedback.textContent = `✔ Descargado: ${filename}`;
}

function downloadAllFiles() {
  const files = ['index.html', 'style.css', 'script.js', 'README.md'];
  files.forEach((file, index) => {
    setTimeout(() => downloadRepoFile(file), index * 250);
  });
}

document.querySelectorAll('.btn-repo-file').forEach(btn => {
  btn.addEventListener('click', () => downloadRepoFile(btn.dataset.repoFile));
});

document.getElementById('btnDownloadAll').addEventListener('click', downloadAllFiles);
document.getElementById('btnModalDownloadAll').addEventListener('click', downloadAllFiles);

// --- 11. INICIALIZACIÓN AL CARGAR LA PÁGINA ---
window.addEventListener('DOMContentLoaded', () => {
  resizeCanvas();
  startHighScore.textContent = `${state.highScore} pts`;
  hudHighScore.textContent = `${state.highScore}`;

  // Dibujar vista previa inicial en el canvas de fondo
  const rect = canvasContainer.getBoundingClientRect();
  player.x = rect.width / 2;
  player.y = rect.height / 2;
  enemies = [
    { x: rect.width * 0.2, y: rect.height * 0.25, size: 24, color: '#ff2a85', angle: 0.4 },
    { x: rect.width * 0.8, y: rect.height * 0.3, size: 24, color: '#f97316', angle: -0.3 },
    { x: rect.width * 0.75, y: rect.height * 0.8, size: 24, color: '#a855f7', angle: 0.7 }
  ];
  draw();
  updateRuleVerifier();
});