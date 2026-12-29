const canvas = document.getElementById("kaleido-canvas");
const ctx = canvas.getContext("2d");

const levelEl = document.getElementById("level-value");
const flaskAEl = document.getElementById("flask-a-value");
const flaskBEl = document.getElementById("flask-b-value");
const flaskCEl = document.getElementById("flask-c-value");
const flaskDEl = document.getElementById("flask-d-value");
const flaskEEl = document.getElementById("flask-e-value");
const timerEl = document.getElementById("timer-value");
const comboEl = document.getElementById("combo-value");
const scoreEl = document.getElementById("score-value");
const movesEl = document.getElementById("moves-value");
const flaskMsgEl = document.getElementById("flask-message");
const paletteEl = document.getElementById("essence-palette");
const btnAxisCCW = document.getElementById("btn-axis-ccw");
const btnAxisCW = document.getElementById("btn-axis-cw");
const btnPauseAxis = document.getElementById("btn-pause-axis");
const btnCoolShade = document.getElementById("btn-cool-shade");
const btnUndo = document.getElementById("btn-undo");
const btnSwapRail = document.getElementById("btn-swap-rail");
const btnLockRail = document.getElementById("btn-lock-rail");
const btnHint = document.getElementById("btn-hint");
const btnReset = document.getElementById("btn-reset");
const btnNext = document.getElementById("btn-next");
const resultOverlay = document.getElementById("result-overlay");
const resultCard = resultOverlay.querySelector(".result-card");
const resultTitle = document.getElementById("result-title");
const resultStars = document.getElementById("result-stars");
const resultDesc = document.getElementById("result-desc");
const resultStats = document.getElementById("result-stats");
const resultScoreValue = document.getElementById("result-score-value");
const btnOverlayRestart = document.getElementById("btn-overlay-restart");
const btnOverlayNext = document.getElementById("btn-overlay-next");

const SAVE_KEY = "kaleido_alembic_progress_v1";
const audioCtx = typeof AudioContext !== "undefined" ? new AudioContext() : null;

function playTone(freq, duration = 0.08, type = "sine", gainVal = 0.08) {
  if (!audioCtx) return;
  if (audioCtx.state === "suspended") audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : { unlockedLevel: 1, bestScore: 0 };
  } catch {
    return { unlockedLevel: 1, bestScore: 0 };
  }
}

function saveProgress() {
  try {
    const prev = loadProgress();
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      unlockedLevel: Math.max(prev.unlockedLevel, state.unlockedLevel),
      bestScore: Math.max(prev.bestScore, state.score)
    }));
  } catch {
    // Ignore storage quota errors
  }
}

const MAX_STAGES = 5;
const SHADES_PER_FLASK = 6;  // 6 symmetry shades per flask x 3 flasks = 18 symmetry shades total
const RINGS = 2;             // Inner & outer rail rings per flask
const SECTOR_ANGLE = (Math.PI * 2) / SHADES_PER_FLASK;

const ESSENCES = [
  { id: 0, name: "Ruby", color: "#e63946", charge: "+" },
  { id: 1, name: "Amber", color: "#f4a261", charge: "-" },
  { id: 2, name: "Emerald", color: "#2a9d8f", charge: "0" },
  { id: 3, name: "Sapphire", color: "#3a86ff", charge: "-" },
  { id: 4, name: "Amethyst", color: "#9b5de5", charge: "+" },
  { id: 5, name: "Citrine", color: "#ffd166", charge: "0" }
];

const FLASK_RADIUS = 28;
const RING_BOUNDS = [
  { inner: 34, outer: 62 },
  { inner: 66, outer: 94 }
];

function createFlask(name, cx, cy, railColor) {
  return {
    name,
    cx,
    cy,
    railColor,
    board: [],
    targetRingColors: [],
    ringAngles: [0, 0],
    targetRingAngles: [0, 0],
    axisAngle: 0,
    purity: 0,
    condensation: 0,
    temperature: 25,
    bubbles: Array.from({ length: 10 }, () => ({
      x: (Math.random() - 0.5) * 24,
      y: Math.random() * 32,
      r: 1.5 + Math.random() * 2.5,
      speed: 0.25 + Math.random() * 0.45
    }))
  };
}

const state = {
  level: 1,
  unlockedLevel: 1,
  score: 0,
  combo: 1,
  moves: 0,
  selectedEssence: 0,
  activeFlask: 0, // 0 = Solar Flask A, 1 = Lunar Flask B
  cursor: { ring: 0, shade: 0 },
  drag: { active: false, flask: -1, ring: -1, startAngle: 0, moved: false },
  flasks: [
    createFlask("Solar Elixir", 450, 140, "#e8c170"),
    createFlask("Lunar Elixir", 700, 295, "#45d1c6"),
    createFlask("Astral Elixir", 605, 560, "#c77dff"),
    createFlask("Nebula Elixir", 295, 560, "#ff9f1c"),
    createFlask("Aether Elixir", 200, 295, "#3a86ff")
  ],
  showHint: false,
  solved: false,
  failed: false,
  failReason: "",
  chargeConflicts: 0,
  peakTemp: 25,
  pauseAxisCharges: 3,
  coolCharges: 3,
  undoCharges: 3,
  lockCharges: 3,
  history: [],
  axisPausedUntil: 0,
  coolShadeReadyAt: 0,
  lockedRails: {}, // key: `${flaskIdx}-${ringIdx}` -> unlockTime
  pendingConflict: null, // { flaskIdx, ringIdx, shadeIdx, essenceId }
  timeRemaining: 90,
  pulsePhase: 0,
  conflictWarning: null, // { flask, ring, message, until }
  time: 0
};

function buildPaletteUI() {
  paletteEl.innerHTML = "";
  ESSENCES.forEach((ess) => {
    const btn = document.createElement("button");
    btn.className = `essence-btn${ess.id === state.selectedEssence ? " active" : ""}`;
    btn.innerHTML = `<span class="essence-swatch" style="background:${ess.color}"></span><span>${ess.name} (${ess.charge})</span>`;
    btn.addEventListener("click", () => {
      state.selectedEssence = ess.id;
      buildPaletteUI();
    });
    paletteEl.appendChild(btn);
  });
}

function initLevel(level) {
  state.level = level;
  state.moves = 0;
  state.combo = 1;
  state.solved = false;
  state.failed = false;
  state.failReason = "";
  state.chargeConflicts = 0;
  state.peakTemp = 25;
  state.pauseAxisCharges = 3;
  state.coolCharges = 3;
  state.undoCharges = 3;
  state.lockCharges = 3;
  state.history = [];
  state.axisPausedUntil = 0;
  state.coolShadeReadyAt = 0;
  state.lockedRails = {};
  state.pendingConflict = null;
  state.timeRemaining = Math.max(35, 80 - (level - 1) * 10);
  state.pulsePhase = 0;
  state.showHint = false;
  btnNext.disabled = true;
  resultOverlay.classList.add("hidden");
  resultCard.classList.remove("lose");

  state.flasks.forEach((flask, fIdx) => {
    flask.purity = 0;
    flask.condensation = 0;
    flask.temperature = 25;
    flask.ringAngles = [0, 0];
    flask.targetRingAngles = [0, 0];
    flask.axisAngle = ((fIdx + 1) * 0.45) * (fIdx % 2 === 0 ? 1 : -1);

    // Two different elixir targets for Flask A and Flask B
    flask.targetRingColors = Array.from({ length: RINGS }, (_, r) => (level + fIdx * 3 + r * 2) % ESSENCES.length);

    flask.board = Array.from({ length: RINGS }, (_, r) =>
      Array.from({ length: SHADES_PER_FLASK }, (_, s) => {
        const target = flask.targetRingColors[r];
        const scramble = (r + s + level + fIdx) % 3 === 0 || s === (level % SHADES_PER_FLASK);
        return scramble ? (target + 1 + ((r + s) % (ESSENCES.length - 1))) % ESSENCES.length : target;
      })
    );
  });

  updateHUD();
}

function computeFlaskPurity(flask) {
  let matched = 0;
  const total = RINGS * SHADES_PER_FLASK;
  for (let r = 0; r < RINGS; r++) {
    const target = flask.targetRingColors[r];
    for (let s = 0; s < SHADES_PER_FLASK; s++) {
      if (flask.board[r][s] === target) matched++;
    }
  }
  return Math.round((matched / total) * 100);
}

function computeStars() {
  if (state.chargeConflicts === 0 && state.timeRemaining >= 25) return 3;
  if (state.chargeConflicts <= 2 && state.timeRemaining >= 10) return 2;
  return 1;
}

function showResultScreen(won, levelBonus = 0) {
  resultOverlay.classList.remove("hidden");
  const resourcesLeft = state.coolCharges + state.undoCharges + state.lockCharges + state.pauseAxisCharges;
  resultStats.innerHTML = `Moves: ${state.moves} · Conflicts: ${state.chargeConflicts} · Peak Temp: ${Math.round(state.peakTemp)}° · Resources Left: ${resourcesLeft}`;
  resultStats.style.fontSize = "0.82rem";
  resultStats.style.color = "#b6adc9";

  if (won) {
    saveProgress();
    playTone(523.25, 0.15, "triangle", 0.12);
    setTimeout(() => playTone(659.25, 0.2, "triangle", 0.12), 110);
    const stars = computeStars();
    const isGrandVictory = state.level >= MAX_STAGES;
    resultCard.classList.remove("lose");
    resultTitle.textContent = isGrandVictory ? "Grand Victory: Master of Symmetry!" : "Five-Elixir Stage Complete!";
    resultStars.textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
    resultStars.style.display = "block";
    resultDesc.textContent = isGrandVictory
      ? `You conquered all ${MAX_STAGES} stages and earned the title "Master of Symmetry"! (+${levelBonus} pts)`
      : `Stage ${state.level} of ${MAX_STAGES} complete! Stage ${state.level + 1} unlocked! (+${levelBonus} pts)`;
    resultScoreValue.textContent = state.score;
    btnOverlayNext.style.display = isGrandVictory ? "none" : "inline-block";
    btnOverlayNext.textContent = `Play Stage ${state.level + 1}`;
  } else {
    playTone(140, 0.25, "sawtooth", 0.1);
    resultCard.classList.add("lose");
    resultTitle.textContent = state.failReason === "timeout" ? "Time's Up!" : "Flask Overheated!";
    resultStars.style.display = "none";
    resultDesc.textContent = state.failReason === "timeout"
      ? "The countdown timer expired before both elixirs condensed."
      : "One of the alchemy flasks reached 100% temperature.";
    resultScoreValue.textContent = state.score;
    btnOverlayNext.style.display = "none";
  }
}

function isAxisAligned(flask) {
  let a = flask.axisAngle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return Math.abs(a) < 0.18;
}

function rotateAxis(flaskIdx, delta) {
  if (state.solved || state.failed) return;
  const flask = state.flasks[flaskIdx];
  const prevDist = Math.abs(((flask.axisAngle + Math.PI) % (Math.PI * 2)) - Math.PI);
  flask.axisAngle += delta;
  const newDist = Math.abs(((flask.axisAngle + Math.PI) % (Math.PI * 2)) - Math.PI);

  // Incorrect adjustment (moving away from alignment) increases flask temperature
  if (newDist > prevDist + 0.01) {
    flask.temperature = Math.min(100, flask.temperature + 8);
    if (flask.temperature >= 100) state.failed = true;
  }
  state.moves += 1;
  playTone(340, 0.05, "sine", 0.05);
  updateHUD();
}

function triggerPauseAxis() {
  if (state.solved || state.failed || state.pauseAxisCharges <= 0) return;
  if (state.time < state.axisPausedUntil) return;
  state.pauseAxisCharges -= 1;
  state.axisPausedUntil = state.time + 5.0; // Pause auto-rotation for 5 seconds
  updateHUD();
}

function applyCoolingShade() {
  if (state.solved || state.failed || state.coolCharges <= 0 || state.time < state.coolShadeReadyAt) return;
  const flask = state.flasks[state.activeFlask];
  flask.temperature = Math.max(20, flask.temperature - 18);
  state.coolCharges -= 1;
  state.coolShadeReadyAt = state.time + 3.0; // 3s cooldown
  updateHUD();
}

function undoLastMove() {
  if (state.solved || state.failed || state.undoCharges <= 0 || state.history.length === 0) return;
  const prev = state.history.pop();
  state.flasks[prev.flaskIdx].board[prev.ringIdx][prev.shadeIdx] = prev.prevEssence;
  state.undoCharges -= 1;
  state.moves = Math.max(0, state.moves - 1);
  updateHUD();
}

function swapRailNode() {
  if (state.solved || state.failed) return;
  const flask = state.flasks[state.activeFlask];
  const s = state.cursor.shade;
  const tmp = flask.board[0][s];
  flask.board[0][s] = flask.board[1][s];
  flask.board[1][s] = tmp;
  state.moves += 1;
  playTone(340, 0.05, "sine", 0.05);
  updateHUD();
}

function toggleLockRail() {
  if (state.solved || state.failed) return;
  const key = `${state.activeFlask}-${state.cursor.ring}`;
  if (state.lockedRails[key] && state.time < state.lockedRails[key]) {
    delete state.lockedRails[key];
  } else {
    if (state.lockCharges <= 0) return;
    state.lockCharges -= 1;
    state.lockedRails[key] = state.time + 6.0; // Lock selected rail for 6 seconds
  }
  updateHUD();
}
  if (state.solved || state.failed || state.time < state.coolShadeReadyAt) return;
  const flask = state.flasks[state.activeFlask];
  flask.temperature = Math.max(20, flask.temperature - 18);
  state.coolShadeReadyAt = state.time + 3.0; // 3s cooldown
  updateHUD();
}

function updateHUD() {
  const [fA, fB, fC, fD, fE] = state.flasks;
  state.flasks.forEach((f) => { f.purity = computeFlaskPurity(f); });

  levelEl.textContent = state.level;
  flaskAEl.textContent = `${Math.round(fA.condensation)}% | ${Math.round(fA.temperature)}°`;
  flaskBEl.textContent = `${Math.round(fB.condensation)}% | ${Math.round(fB.temperature)}°`;
  flaskCEl.textContent = `${Math.round(fC.condensation)}% | ${Math.round(fC.temperature)}°`;
  flaskDEl.textContent = `${Math.round(fD.condensation)}% | ${Math.round(fD.temperature)}°`;
  flaskEEl.textContent = `${Math.round(fE.condensation)}% | ${Math.round(fE.temperature)}°`;
  flaskAEl.style.color = fA.temperature >= 80 ? "#ff6b6b" : "#f5efe6";
  flaskBEl.style.color = fB.temperature >= 80 ? "#ff6b6b" : "#f5efe6";
  flaskCEl.style.color = fC.temperature >= 80 ? "#ff6b6b" : "#f5efe6";
  flaskDEl.style.color = fD.temperature >= 80 ? "#ff6b6b" : "#f5efe6";
  flaskEEl.style.color = fE.temperature >= 80 ? "#ff6b6b" : "#f5efe6";
  timerEl.textContent = `${Math.ceil(state.timeRemaining)}s`;
  timerEl.style.color = state.timeRemaining <= 15 ? "#ff6b6b" : "#f5efe6";
  comboEl.textContent = `${state.combo}x`;
  scoreEl.textContent = state.score;
  movesEl.textContent = state.moves;
  const isPaused = state.time < state.axisPausedUntil;
  btnPauseAxis.textContent = isPaused
    ? `Paused (${Math.ceil(state.axisPausedUntil - state.time)}s)`
    : `Pause Axis (${state.pauseAxisCharges})`;
  btnPauseAxis.disabled = state.pauseAxisCharges <= 0 && !isPaused;
  const coolWait = Math.max(0, Math.ceil(state.coolShadeReadyAt - state.time));
  btnCoolShade.textContent = coolWait > 0 ? `Cooling (${coolWait}s)` : `Cool (${state.coolCharges})`;
  btnCoolShade.disabled = state.coolCharges <= 0 || coolWait > 0;
  btnUndo.textContent = `Undo (${state.undoCharges})`;
  btnUndo.disabled = state.undoCharges <= 0 || state.history.length === 0;
  btnLockRail.textContent = `Lock (${state.lockCharges})`;
  btnLockRail.disabled = state.lockCharges <= 0;

  const allReady = state.flasks.every((f) => f.purity === 100 && f.condensation >= 100 && isAxisAligned(f));

  if (state.failed) {
    btnNext.disabled = true;
    flaskMsgEl.textContent = "OVERHEATED! A flask shattered from excess heat. Click Reset to retry.";
    showResultScreen(false);
  } else if (allReady && !state.solved) {
    state.solved = true;
    state.unlockedLevel = Math.max(state.unlockedLevel, state.level + 1);
    const completionScore = Math.max(300, 1000 - state.moves * 10);
    const timeBonus = Math.round(state.timeRemaining * 15);
    const resourceBonus = (state.coolCharges + state.undoCharges + state.lockCharges + state.pauseAxisCharges) * 40;
    const totalBonus = completionScore + timeBonus + resourceBonus;
    state.score += totalBonus;
    scoreEl.textContent = state.score;
    btnNext.disabled = false;
    flaskMsgEl.textContent = `Mastery Complete! +${completionScore} base + ${timeBonus} time + ${resourceBonus} resource bonus!`;
    showResultScreen(true, totalBonus);
  } else {
    flaskMsgEl.textContent = `Active: ${state.flasks[state.activeFlask].name}. Align symmetry axes (Z/C) & harmonize 18 shades!`;
  }
}

function rotateRing(flaskIdx, ringIdx, dir) {
  if (state.solved || state.failed) return;
  const flask = state.flasks[flaskIdx];
  const row = flask.board[ringIdx];
  if (dir > 0) row.unshift(row.pop());
  else row.push(row.shift());
  flask.targetRingAngles[ringIdx] += dir * SECTOR_ANGLE;
  state.moves += 1;
  playTone(340, 0.05, "sine", 0.05);
  updateHUD();
}

function placeShade(flaskIdx, ringIdx, shadeIdx, forceConfirm = false) {
  if (state.solved || state.failed) return;
  const lockKey = `${flaskIdx}-${ringIdx}`;
  if (state.lockedRails[lockKey] && state.time < state.lockedRails[lockKey]) {
    flaskMsgEl.textContent = `Rail ${ringIdx + 1} is LOCKED! Press L to unlock.`;
    return;
  }

  const flask = state.flasks[flaskIdx];
  const newCharge = ESSENCES[state.selectedEssence].charge;

  // Check rail node charge: display warning before confirming conflicting node placement
  const railCharge = ringIdx === 0 ? "+" : "-";
  if (!forceConfirm && newCharge !== "0" && newCharge === railCharge && flask.board[ringIdx][shadeIdx] !== state.selectedEssence) {
    state.chargeConflicts += 1;
    state.combo = 1;
    state.pendingConflict = { flaskIdx, ringIdx, shadeIdx, essenceId: state.selectedEssence };
    state.conflictWarning = {
      flask: flaskIdx,
      ring: ringIdx,
      message: `Warning: Rail ${ringIdx + 1} (${railCharge}) conflicts with (${newCharge})! Click again or press Y to confirm.`,
      until: state.time + 2.5
    };
    flaskMsgEl.textContent = state.conflictWarning.message;
    playTone(180, 0.12, "square", 0.08);
    return;
  }

  state.pendingConflict = null;
  state.history.push({ flaskIdx, ringIdx, shadeIdx, prevEssence: flask.board[ringIdx][shadeIdx] });
  flask.board[ringIdx][shadeIdx] = state.selectedEssence;
  state.moves += 1;
  if (state.selectedEssence === flask.targetRingColors[ringIdx]) {
    state.score += 25 * state.combo;
    state.combo = Math.min(5, state.combo + 1);
    playTone(440 + state.combo * 55, 0.08, "triangle", 0.08);
  } else {
    state.combo = 1;
    playTone(260, 0.07, "sine", 0.06);
  }
  flask.temperature = Math.min(100, flask.temperature + (forceConfirm ? 16 : 10));
  if (flask.temperature >= 100) state.failed = true;
  updateHUD();
}

function getCanvasCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left) * (canvas.width / rect.width),
    y: (clientY - rect.top) * (canvas.height / rect.height)
  };
}

function hitTest(px, py) {
  for (let f = 0; f < state.flasks.length; f++) {
    const flask = state.flasks[f];
    const dx = px - flask.cx;
    const dy = py - flask.cy;
    const dist = Math.hypot(dx, dy);
    const ring = RING_BOUNDS.findIndex((b) => dist >= b.inner && dist <= b.outer);
    if (ring !== -1) {
      let angle = Math.atan2(dy, dx) + Math.PI / 2;
      if (angle < 0) angle += Math.PI * 2;
      const shade = Math.floor(angle / SECTOR_ANGLE) % SHADES_PER_FLASK;
      return { flask: f, ring, shade, angle };
    }
  }
  return null;
}

function drawBackground() {
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, "#120c24");
  grad.addColorStop(0.5, "#1d1438");
  grad.addColorStop(1, "#0b0816");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Intricate pentagram & outer pentagon stained-glass rail network connecting all 5 flasks
  const links = [
    [0, 1], [1, 2], [2, 3], [3, 4], [4, 0],
    [0, 2], [2, 4], [4, 1], [1, 3], [3, 0]
  ];
  links.forEach(([i, j]) => {
    const f1 = state.flasks[i];
    const f2 = state.flasks[j];
    const avgTemp = (f1.temperature + f2.temperature) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(f1.cx, f1.cy);
    ctx.lineTo(f2.cx, f2.cy);
    ctx.lineWidth = i + j === 3 ? 2 : 3.5;
    ctx.strokeStyle = avgTemp >= 70 ? "rgba(255, 107, 107, 0.55)" : "rgba(69, 209, 198, 0.35)";
    ctx.stroke();
    ctx.restore();
  });

  // Separate rail network conduits connecting each flask
  state.flasks.forEach((flask) => {
    ctx.save();
    ctx.strokeStyle = flask.railColor;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(flask.cx, flask.cy, 184, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(flask.cx, 40);
    ctx.lineTo(flask.cx, flask.cy - 184);
    ctx.moveTo(flask.cx, flask.cy + 184);
    ctx.lineTo(flask.cx, canvas.height - 40);
    ctx.stroke();
    ctx.restore();
  });
}

function drawFlaskNetwork(flask, fIdx) {
  const { cx, cy, railColor } = flask;

  // Title & target elixir label
  ctx.fillStyle = railColor;
  ctx.font = "bold 14px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${flask.name} (${flask.purity}%)`, cx, cy - 110);

  for (let r = 0; r < RINGS; r++) {
    flask.ringAngles[r] += (flask.targetRingAngles[r] - flask.ringAngles[r]) * 0.18;
    const { inner, outer } = RING_BOUNDS[r];
    const offset = flask.ringAngles[r] - flask.targetRingAngles[r];

    for (let s = 0; s < SHADES_PER_FLASK; s++) {
      const a0 = s * SECTOR_ANGLE - Math.PI / 2 + offset;
      const a1 = (s + 1) * SECTOR_ANGLE - Math.PI / 2 + offset;
      const ess = ESSENCES[flask.board[r][s]];
      const isMatch = flask.board[r][s] === flask.targetRingColors[r];
      const isCursor = state.activeFlask === fIdx && state.cursor.ring === r && state.cursor.shade === s;

      ctx.beginPath();
      ctx.arc(cx, cy, outer, a0, a1);
      ctx.arc(cx, cy, inner, a1, a0, true);
      ctx.closePath();

      ctx.fillStyle = ess.color;
      ctx.globalAlpha = state.solved ? 0.95 : 0.82;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#140f24";
      ctx.stroke();

      if (isMatch) {
        const midA = (a0 + a1) / 2;
        const midR = (inner + outer) / 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(midA) * midR, cy + Math.sin(midA) * midR, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.fill();
      }

      if (isCursor && !state.solved && !state.failed) {
        const pulse = 0.65 + 0.35 * Math.sin(state.time * 6);
        ctx.save();
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgba(255, 240, 170, ${pulse})`;
        ctx.stroke();
        ctx.restore();
      }

      if (state.showHint && !isMatch) {
        ctx.save();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#ffffff";
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 10 symmetry shade dividers
  for (let s = 0; s < SHADES_PER_FLASK; s++) {
    const angle = s * SECTOR_ANGLE - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * FLASK_RADIUS, cy + Math.sin(angle) * FLASK_RADIUS);
    ctx.lineTo(cx + Math.cos(angle) * 170, cy + Math.sin(angle) * 170);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = railColor;
    ctx.stroke();
  }

  // Moving Positive (+) and Negative (-) Charged Nodes orbiting each dynamic rail
  RING_BOUNDS.forEach((b, rIdx) => {
    const charge = rIdx === 0 ? "+" : "-";
    const orbitAngle = state.time * (0.45 + rIdx * 0.25) * (fIdx % 2 === 0 ? 1 : -1) + fIdx;
    const orbitR = (b.inner + b.outer) / 2;
    const nodeX = cx + Math.cos(orbitAngle) * orbitR;
    const nodeY = cy + Math.sin(orbitAngle) * orbitR;
    const isConflict = state.conflictWarning && state.conflictWarning.flask === fIdx && state.conflictWarning.ring === rIdx && state.time < state.conflictWarning.until;

    ctx.beginPath();
    ctx.arc(nodeX, nodeY, 9, 0, Math.PI * 2);
    ctx.fillStyle = isConflict ? "#ff4d6d" : charge === "+" ? "#e63946" : "#3a86ff";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(charge, nodeX, nodeY + 4);

    if (isConflict) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, (b.inner + b.outer) / 2, 0, Math.PI * 2);
      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(255, 77, 109, 0.85)";
      ctx.stroke();
      ctx.restore();
    }
  });

  // Moving Energy Pulse & Safe Timing Window on outer rail
  const pulseAngle = state.pulsePhase + fIdx * (Math.PI * 0.4);
  const safeStart = -Math.PI * 0.75;
  const safeEnd = -Math.PI * 0.25;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 102, safeStart, safeEnd);
  ctx.lineWidth = 5;
  ctx.strokeStyle = "rgba(69, 209, 198, 0.75)";
  ctx.stroke();

  const px = cx + Math.cos(pulseAngle) * 102;
  const py = cy + Math.sin(pulseAngle) * 102;
  ctx.beginPath();
  ctx.arc(px, py, 7, 0, Math.PI * 2);
  ctx.fillStyle = "#ffd166";
  ctx.fill();
  ctx.restore();

  // Multiple Rotating Symmetry Axes (primary + perpendicular secondary axis)
  const aligned = isAxisAligned(flask);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(flask.axisAngle);
  ctx.beginPath();
  ctx.moveTo(0, -104);
  ctx.lineTo(0, 104);
  ctx.moveTo(-104, 0);
  ctx.lineTo(104, 0);
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = aligned ? "#45d1c6" : "#ff9f1c";
  ctx.stroke();
  ctx.restore();

  // Central Alchemy Flask
  const pct = flask.condensation / 100;
  const tempRatio = flask.temperature / 100;

  ctx.beginPath();
  ctx.arc(cx, cy, FLASK_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = state.failed ? "#2b0d14" : "#140f26";
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = flask.temperature >= 80 ? "#ff6b6b" : railColor;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, FLASK_RADIUS - 5, 0, Math.PI * 2);
  ctx.clip();

  const liquidTop = cy + (FLASK_RADIUS - 8) * (1 - 2 * pct);
  const liqGrad = ctx.createLinearGradient(cx, liquidTop, cx, cy + FLASK_RADIUS);
  liqGrad.addColorStop(0, tempRatio > 0.7 ? "#ff9f1c" : railColor);
  liqGrad.addColorStop(1, tempRatio > 0.7 ? "#e63946" : "#3a86ff");
  ctx.fillStyle = liqGrad;
  ctx.fillRect(cx - FLASK_RADIUS, liquidTop, FLASK_RADIUS * 2, FLASK_RADIUS * 2);

  ctx.fillStyle = "rgba(255,255,255,0.55)";
  flask.bubbles.forEach((b) => {
    b.y -= b.speed * (1 + tempRatio * 1.6);
    if (b.y < -FLASK_RADIUS + 10) b.y = FLASK_RADIUS - 8;
    const by = cy + b.y;
    if (by > liquidTop) {
      ctx.beginPath();
      ctx.arc(cx + b.x, by, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.restore();

  ctx.fillStyle = "#f5efe6";
  ctx.font = "bold 12px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`${Math.round(flask.condensation)}%`, cx, cy + 4);
}

// Mouse, Touch & Keyboard Controls
function startPointer(clientX, clientY) {
  const { x, y } = getCanvasCoords(clientX, clientY);
  const hit = hitTest(x, y);
  if (!hit) return;
  state.activeFlask = hit.flask;
  state.cursor.ring = hit.ring;
  state.cursor.shade = hit.shade;
  state.drag = { active: true, flask: hit.flask, ring: hit.ring, startAngle: hit.angle, moved: false };
}

function movePointer(clientX, clientY) {
  const { x, y } = getCanvasCoords(clientX, clientY);
  const hit = hitTest(x, y);
  if (hit) {
    state.activeFlask = hit.flask;
    state.cursor.ring = hit.ring;
    state.cursor.shade = hit.shade;
  }
  if (!state.drag.active || !hit || hit.flask !== state.drag.flask) return;

  let delta = hit.angle - state.drag.startAngle;
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;

  if (Math.abs(delta) > SECTOR_ANGLE * 0.65) {
    rotateRing(state.drag.flask, state.drag.ring, delta > 0 ? 1 : -1);
    state.drag.startAngle = hit.angle;
    state.drag.moved = true;
  }
}

function endPointer(clientX, clientY) {
  if (state.drag.active && !state.drag.moved) {
    const { x, y } = getCanvasCoords(clientX, clientY);
    const hit = hitTest(x, y);
    if (hit) placeShade(hit.flask, hit.ring, hit.shade);
  }
  state.drag.active = false;
}

canvas.addEventListener("mousedown", (e) => {
  if (e.button === 2) {
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);
    const hit = hitTest(x, y);
    if (hit) rotateRing(hit.flask, hit.ring, 1);
    return;
  }
  startPointer(e.clientX, e.clientY);
});
canvas.addEventListener("mousemove", (e) => movePointer(e.clientX, e.clientY));
window.addEventListener("mouseup", (e) => endPointer(e.clientX, e.clientY));
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const { x, y } = getCanvasCoords(e.clientX, e.clientY);
  const hit = hitTest(x, y);
  if (hit) rotateRing(hit.flask, hit.ring, e.deltaY > 0 ? 1 : -1);
}, { passive: false });

canvas.addEventListener("touchstart", (e) => { e.preventDefault(); startPointer(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
canvas.addEventListener("touchmove", (e) => { e.preventDefault(); movePointer(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
canvas.addEventListener("touchend", (e) => { e.preventDefault(); endPointer(e.changedTouches[0].clientX, e.changedTouches[0].clientY); }, { passive: false });

window.addEventListener("keydown", (e) => {
  if (e.key >= "1" && e.key <= "6") {
    state.selectedEssence = Number(e.key) - 1;
    buildPaletteUI();
    return;
  }
  switch (e.key) {
    case "Tab":
      e.preventDefault();
      state.activeFlask = (state.activeFlask + 1) % state.flasks.length;
      updateHUD();
      break;
    case "z":
    case "Z":
      rotateAxis(state.activeFlask, -0.15);
      break;
    case "c":
    case "C":
      rotateAxis(state.activeFlask, 0.15);
      break;
    case "p":
    case "P":
      triggerPauseAxis();
      break;
    case "x":
    case "X":
      applyCoolingShade();
      break;
    case "u":
    case "U":
      undoLastMove();
      break;
    case "f":
    case "F":
      swapRailNode();
      break;
    case "l":
    case "L":
      toggleLockRail();
      break;
    case "y":
    case "Y":
      if (state.pendingConflict) {
        const c = state.pendingConflict;
        state.selectedEssence = c.essenceId;
        placeShade(c.flaskIdx, c.ringIdx, c.shadeIdx, true);
      }
      break;
    case "ArrowUp":
    case "w":
    case "W":
      state.cursor.ring = (state.cursor.ring + 1) % RINGS;
      break;
    case "ArrowDown":
    case "s":
    case "S":
      state.cursor.ring = (state.cursor.ring + RINGS - 1) % RINGS;
      break;
    case "ArrowRight":
    case "d":
    case "D":
      state.cursor.shade = (state.cursor.shade + 1) % SHADES_PER_FLASK;
      break;
    case "ArrowLeft":
    case "a":
    case "A":
      state.cursor.shade = (state.cursor.shade + SHADES_PER_FLASK - 1) % SHADES_PER_FLASK;
      break;
    case "q":
    case "Q":
      rotateRing(state.activeFlask, state.cursor.ring, -1);
      break;
    case "e":
    case "E":
      rotateRing(state.activeFlask, state.cursor.ring, 1);
      break;
    case " ":
    case "Enter":
      e.preventDefault();
      placeShade(state.activeFlask, state.cursor.ring, state.cursor.shade);
      break;
    case "r":
    case "R":
      initLevel(state.level);
      break;
  }
});

btnAxisCCW.addEventListener("click", () => rotateAxis(state.activeFlask, -0.15));
btnAxisCW.addEventListener("click", () => rotateAxis(state.activeFlask, 0.15));
btnPauseAxis.addEventListener("click", triggerPauseAxis);
btnCoolShade.addEventListener("click", applyCoolingShade);
btnUndo.addEventListener("click", undoLastMove);
btnSwapRail.addEventListener("click", swapRailNode);
btnLockRail.addEventListener("click", toggleLockRail);
btnHint.addEventListener("click", () => { state.showHint = !state.showHint; });
btnReset.addEventListener("click", () => initLevel(state.level));
btnNext.addEventListener("click", () => initLevel(state.level + 1));
btnOverlayRestart.addEventListener("click", () => initLevel(state.level >= MAX_STAGES && state.solved ? 1 : state.level));
btnOverlayNext.addEventListener("click", () => initLevel(state.level + 1));

function loop() {
  state.time += 0.016;

  if (!state.solved && !state.failed) {
    // Gradually increase difficulty: faster energy pulse & tighter timer per level
    const pulseSpeed = 0.025 + (state.level - 1) * 0.008;
    state.pulsePhase = (state.pulsePhase + pulseSpeed) % (Math.PI * 2);

    state.timeRemaining = Math.max(0, state.timeRemaining - 0.016);
    if (state.timeRemaining <= 0) {
      state.failed = true;
      state.failReason = "timeout";
    }

    // Heat transfer between connected flasks (A <-> B <-> C)
    for (let i = 0; i < state.flasks.length - 1; i++) {
      const f1 = state.flasks[i];
      const f2 = state.flasks[i + 1];
      const transfer = (f1.temperature - f2.temperature) * 0.012;
      f1.temperature -= transfer;
      f2.temperature += transfer;
    }

    state.flasks.forEach((flask, fIdx) => {
      state.peakTemp = Math.max(state.peakTemp, flask.temperature);
      // Automatic rotation of symmetry axes unless paused
      if (state.time >= state.axisPausedUntil) {
        const autoSpeed = (0.004 + (state.level - 1) * 0.0015) * (fIdx % 2 === 0 ? 1 : -1);
        flask.axisAngle += autoSpeed;
      }

      flask.temperature = Math.max(20, flask.temperature - 0.04);
      const normAngle = ((state.pulsePhase + fIdx * Math.PI) % (Math.PI * 2)) - Math.PI;
      const inSafeWindow = normAngle >= -Math.PI * 0.75 && normAngle <= -Math.PI * 0.25;
      const aligned = isAxisAligned(flask);

      if (flask.purity >= 50) {
        const baseRate = flask.purity === 100 ? 0.5 : (flask.purity / 100) * 0.14;
        const axisMultiplier = aligned ? 1.8 : 0.6;
        flask.condensation = Math.min(100, flask.condensation + baseRate * axisMultiplier * (inSafeWindow ? 1.5 : 0.8));
      }
    });
    updateHUD();
  }

  drawBackground();
  state.flasks.forEach((flask, idx) => drawFlaskNetwork(flask, idx));
  requestAnimationFrame(loop);
}

const saved = loadProgress();
state.unlockedLevel = saved.unlockedLevel;
buildPaletteUI();
initLevel(1);
loop();
