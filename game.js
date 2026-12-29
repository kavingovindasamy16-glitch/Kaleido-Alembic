const canvas = document.getElementById("kaleido-canvas");
const ctx = canvas.getContext("2d");

const levelEl = document.getElementById("level-value");
const purityEl = document.getElementById("purity-value");
const condensationEl = document.getElementById("condensation-value");
const tempEl = document.getElementById("temp-value");
const scoreEl = document.getElementById("score-value");
const movesEl = document.getElementById("moves-value");
const flaskMsgEl = document.getElementById("flask-message");
const paletteEl = document.getElementById("essence-palette");
const btnHint = document.getElementById("btn-hint");
const btnReset = document.getElementById("btn-reset");
const btnNext = document.getElementById("btn-next");
const resultOverlay = document.getElementById("result-overlay");
const resultCard = resultOverlay.querySelector(".result-card");
const resultTitle = document.getElementById("result-title");
const resultDesc = document.getElementById("result-desc");
const resultScoreValue = document.getElementById("result-score-value");
const btnOverlayRestart = document.getElementById("btn-overlay-restart");
const btnOverlayNext = document.getElementById("btn-overlay-next");

const SHADES = 6; // Six symmetry shades (60 deg each)
const RINGS = 3;  // Inner, middle, outer stained-glass rings
const SECTOR_ANGLE = (Math.PI * 2) / SHADES;

const ESSENCES = [
  { id: 0, name: "Ruby", color: "#e63946", glow: "rgba(230, 57, 70, 0.55)" },
  { id: 1, name: "Amber", color: "#f4a261", glow: "rgba(244, 162, 97, 0.55)" },
  { id: 2, name: "Emerald", color: "#2a9d8f", glow: "rgba(42, 157, 143, 0.55)" },
  { id: 3, name: "Sapphire", color: "#3a86ff", glow: "rgba(58, 134, 255, 0.55)" },
  { id: 4, name: "Amethyst", color: "#9b5de5", glow: "rgba(155, 93, 229, 0.55)" },
  { id: 5, name: "Citrine", color: "#ffd166", glow: "rgba(255, 209, 102, 0.55)" }
];

const state = {
  level: 1,
  unlockedLevel: 1,
  score: 0,
  moves: 0,
  selectedEssence: 0,
  board: [],
  targetRingColors: [],
  ringAngles: [0, 0, 0],
  targetRingAngles: [0, 0, 0],
  cursor: { ring: 0, shade: 0 }, // Keyboard & hover placement indicator
  drag: { active: false, ring: -1, startAngle: 0, moved: false },
  placementPulse: 0,
  lastPlaced: null, // { ring, shade, time }
  showHint: false,
  solved: false,
  failed: false,
  elixirPurity: 0,
  condensation: 0,
  temperature: 25,
  time: 0,
  bubbles: Array.from({ length: 14 }, () => ({
    x: (Math.random() - 0.5) * 34,
    y: Math.random() * 44,
    r: 1.5 + Math.random() * 3.2,
    speed: 0.25 + Math.random() * 0.45
  }))
};

const CX = canvas.width / 2;
const CY = canvas.height / 2;
const FLASK_RADIUS = 72;
const RING_BOUNDS = [
  { inner: 86, outer: 152 },
  { inner: 156, outer: 224 },
  { inner: 228, outer: 296 }
];

function buildPaletteUI() {
  paletteEl.innerHTML = "";
  ESSENCES.forEach((ess) => {
    const btn = document.createElement("button");
    btn.className = `essence-btn${ess.id === state.selectedEssence ? " active" : ""}`;
    btn.innerHTML = `<span class="essence-swatch" style="background:${ess.color}"></span><span>${ess.name} (${ess.id + 1})</span>`;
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
  state.solved = false;
  state.failed = false;
  state.elixirPurity = 0;
  state.condensation = 0;
  state.temperature = 25;
  state.ringAngles = [0, 0, 0];
  state.targetRingAngles = [0, 0, 0];
  state.lastPlaced = null;
  btnNext.disabled = true;
  resultOverlay.classList.add("hidden");
  resultCard.classList.remove("lose");

  state.targetRingColors = Array.from({ length: RINGS }, (_, r) => (level + r * 2) % ESSENCES.length);

  state.board = Array.from({ length: RINGS }, (_, r) =>
    Array.from({ length: SHADES }, (_, s) => {
      const target = state.targetRingColors[r];
      const shouldScramble = (r + s + level) % 2 === 0 || s === (level % SHADES);
      return shouldScramble ? (target + 1 + ((r + s) % (ESSENCES.length - 1))) % ESSENCES.length : target;
    })
  );

  updateHUD();
}

function showResultScreen(won, levelBonus = 0) {
  resultOverlay.classList.remove("hidden");
  if (won) {
    resultCard.classList.remove("lose");
    resultTitle.textContent = "Pure Elixir Produced!";
    resultDesc.textContent = `Level ${state.level} harmonized in ${state.moves} moves. Level ${state.level + 1} is now unlocked! (+${levelBonus} pts)`;
    resultScoreValue.textContent = state.score;
    btnOverlayNext.style.display = "inline-block";
    btnOverlayNext.textContent = `Play Level ${state.level + 1}`;
  } else {
    resultCard.classList.add("lose");
    resultTitle.textContent = "Flask Overheated!";
    resultDesc.textContent = "Too many rapid placements pushed the temperature to 100%.";
    resultScoreValue.textContent = state.score;
    btnOverlayNext.style.display = "none";
  }
}

function computeSymmetry() {
  let matched = 0;
  const total = RINGS * SHADES;
  for (let r = 0; r < RINGS; r++) {
    const target = state.targetRingColors[r];
    for (let s = 0; s < SHADES; s++) {
      if (state.board[r][s] === target) matched++;
    }
  }
  return Math.round((matched / total) * 100);
}

function updateHUD() {
  const sym = computeSymmetry();
  state.elixirPurity = sym;
  levelEl.textContent = state.level;
  purityEl.textContent = `${Math.round(state.elixirPurity)}%`;
  condensationEl.textContent = `${Math.round(state.condensation)}%`;
  tempEl.textContent = `${Math.round(state.temperature)}%`;
  tempEl.style.color = state.temperature >= 80 ? "#ff6b6b" : state.temperature >= 55 ? "#ffd166" : "#f5efe6";
  scoreEl.textContent = state.score;
  movesEl.textContent = state.moves;

  if (state.failed) {
    btnNext.disabled = true;
    flaskMsgEl.textContent = "OVERHEATED! The alchemy flask shattered from excess heat. Click Reset to try again.";
    showResultScreen(false);
  } else if (sym === 100 && state.condensation >= 100 && !state.solved) {
    state.solved = true;
    state.unlockedLevel = Math.max(state.unlockedLevel, state.level + 1);
    const levelBonus = Math.max(100, 500 - state.moves * 15 + Math.round(100 - state.temperature) * 2);
    state.score += levelBonus;
    scoreEl.textContent = state.score;
    btnNext.disabled = false;
    flaskMsgEl.textContent = "Transmutation complete! 100% Elixir Purity and Condensation achieved.";
    showResultScreen(true, levelBonus);
  } else if (sym === 100) {
    flaskMsgEl.textContent = `Symmetry locked! Condensing pure elixir (${Math.round(state.condensation)}%)...`;
  } else {
    flaskMsgEl.textContent = `Purity at ${sym}%. Harmonize all 6 shades while keeping Flask Temp below 100%.`;
  }
}

function rotateRing(ringIndex, dir) {
  if (state.solved || ringIndex < 0 || ringIndex >= RINGS) return;
  const row = state.board[ringIndex];
  if (dir > 0) {
    row.unshift(row.pop());
  } else {
    row.push(row.shift());
  }
  state.targetRingAngles[ringIndex] += dir * SECTOR_ANGLE;
  state.moves += 1;
  updateHUD();
}

function placeShade(ringIndex, shadeIndex) {
  if (state.solved || state.failed || ringIndex < 0 || ringIndex >= RINGS) return;
  state.board[ringIndex][shadeIndex] = state.selectedEssence;
  state.lastPlaced = { ring: ringIndex, shade: shadeIndex, time: state.time };
  state.moves += 1;

  // Placement increases flask temperature; overheat at 100% causes failure
  state.temperature = Math.min(100, state.temperature + 9);
  if (state.temperature >= 100) {
    state.failed = true;
  }
  updateHUD();
}

function getCanvasCoords(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    x: (clientX - rect.left) * scaleX - CX,
    y: (clientY - rect.top) * scaleY - CY
  };
}

function hitTest(x, y) {
  const dist = Math.hypot(x, y);
  const ring = RING_BOUNDS.findIndex((b) => dist >= b.inner && dist <= b.outer);
  if (ring === -1) return null;

  let angle = Math.atan2(y, x) + Math.PI / 2;
  if (angle < 0) angle += Math.PI * 2;
  const shade = Math.floor(angle / SECTOR_ANGLE) % SHADES;
  return { ring, shade, angle };
}

function drawRoseWindowBackground() {
  const bgGrad = ctx.createRadialGradient(CX, CY, 40, CX, CY, 420);
  bgGrad.addColorStop(0, "#241942");
  bgGrad.addColorStop(0.6, "#130d26");
  bgGrad.addColorStop(1, "#07050f");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const petalCount = 12;
  for (let i = 0; i < petalCount; i++) {
    const a0 = (i * Math.PI * 2) / petalCount - Math.PI / 2;
    const a1 = ((i + 1) * Math.PI * 2) / petalCount - Math.PI / 2;
    const hue = (i * 30 + state.time * 8) % 360;

    ctx.beginPath();
    ctx.arc(CX, CY, 345, a0, a1);
    ctx.arc(CX, CY, 304, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = `hsla(${hue}, 70%, 42%, 0.28)`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(232, 193, 112, 0.35)";
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(CX, CY, 348, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(232, 193, 112, 0.45)";
  ctx.stroke();
}

function drawPuzzleBoard() {
  for (let r = 0; r < RINGS; r++) {
    // Smoothly ease visual ring angle toward target
    state.ringAngles[r] += (state.targetRingAngles[r] - state.ringAngles[r]) * 0.18;
    const { inner, outer } = RING_BOUNDS[r];
    const offset = state.ringAngles[r] - state.targetRingAngles[r];

    for (let s = 0; s < SHADES; s++) {
      const a0 = s * SECTOR_ANGLE - Math.PI / 2 + offset;
      const a1 = (s + 1) * SECTOR_ANGLE - Math.PI / 2 + offset;
      const ess = ESSENCES[state.board[r][s]];
      const isMatch = state.board[r][s] === state.targetRingColors[r];
      const isCursor = state.cursor.ring === r && state.cursor.shade === s;

      ctx.beginPath();
      ctx.arc(CX, CY, outer, a0, a1);
      ctx.arc(CX, CY, inner, a1, a0, true);
      ctx.closePath();

      ctx.fillStyle = ess.color;
      ctx.globalAlpha = state.solved ? 0.95 : 0.82;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.lineWidth = 3;
      ctx.strokeStyle = "#161124";
      ctx.stroke();

      // Visual placement indication: subtle golden dot on matched symmetrical shades
      if (isMatch) {
        const midA = (a0 + a1) / 2;
        const midR = (inner + outer) / 2;
        ctx.beginPath();
        ctx.arc(CX + Math.cos(midA) * midR, CY + Math.sin(midA) * midR, 4, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
        ctx.fill();
      }

      // Visual placement indication: active cursor / hover highlight
      if (isCursor && !state.solved) {
        const pulse = 0.65 + 0.35 * Math.sin(state.time * 6);
        ctx.save();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = `rgba(255, 240, 170, ${pulse})`;
        ctx.stroke();

        // Preview dot of active essence
        const midA = (a0 + a1) / 2;
        const midR = (inner + outer) / 2;
        ctx.beginPath();
        ctx.arc(CX + Math.cos(midA) * midR, CY + Math.sin(midA) * midR, 9, 0, Math.PI * 2);
        ctx.fillStyle = ESSENCES[state.selectedEssence].color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
        ctx.restore();
      }

      // Hint highlight for mismatched sectors
      if (state.showHint && !isMatch) {
        ctx.save();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#ffffff";
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Six symmetry shade divider lines
  for (let s = 0; s < SHADES; s++) {
    const angle = s * SECTOR_ANGLE - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(CX + Math.cos(angle) * FLASK_RADIUS, CY + Math.sin(angle) * FLASK_RADIUS);
    ctx.lineTo(CX + Math.cos(angle) * 300, CY + Math.sin(angle) * 300);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "#e8c170";
    ctx.stroke();
  }
}

function drawCentralAlchemyFlask() {
  const pct = state.condensation / 100;
  const tempRatio = state.temperature / 100;

  ctx.beginPath();
  ctx.arc(CX, CY, FLASK_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = state.failed ? "#2b0d14" : "#140f26";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = state.failed ? "#ff4d6d" : state.temperature >= 80 ? "#ff9f1c" : "#e8c170";
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(CX, CY, FLASK_RADIUS - 6, 0, Math.PI * 2);
  ctx.clip();

  const liquidTop = CY + (FLASK_RADIUS - 10) * (1 - 2 * pct);
  const liqGrad = ctx.createLinearGradient(CX, liquidTop, CX, CY + FLASK_RADIUS);
  if (state.failed) {
    liqGrad.addColorStop(0, "#ff4d6d");
    liqGrad.addColorStop(1, "#6a040f");
  } else if (state.solved) {
    liqGrad.addColorStop(0, "#45d1c6");
    liqGrad.addColorStop(1, "#ffd166");
  } else {
    liqGrad.addColorStop(0, tempRatio > 0.7 ? "#ff9f1c" : "#9b5de5");
    liqGrad.addColorStop(1, tempRatio > 0.7 ? "#e63946" : "#3a86ff");
  }

  ctx.fillStyle = liqGrad;
  ctx.fillRect(CX - FLASK_RADIUS, liquidTop, FLASK_RADIUS * 2, FLASK_RADIUS * 2);

  ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
  state.bubbles.forEach((b) => {
    b.y -= b.speed * (1 + tempRatio * 1.8);
    if (b.y < -FLASK_RADIUS + 12) b.y = FLASK_RADIUS - 10;
    const by = CY + b.y;
    if (by > liquidTop) {
      ctx.beginPath();
      ctx.arc(CX + b.x, by, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.restore();

  ctx.fillStyle = "rgba(232, 193, 112, 0.9)";
  ctx.fillRect(CX - 14, CY - FLASK_RADIUS + 4, 28, 10);
  ctx.fillStyle = "#f5efe6";
  ctx.font = "bold 14px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(state.failed ? "OVERHEAT" : `${Math.round(state.condensation)}%`, CX, CY + 6);
}

// Mouse & Touch Controls
function startPointer(clientX, clientY) {
  const { x, y } = getCanvasCoords(clientX, clientY);
  const hit = hitTest(x, y);
  if (!hit) return;
  state.cursor.ring = hit.ring;
  state.cursor.shade = hit.shade;
  state.drag = { active: true, ring: hit.ring, startAngle: hit.angle, moved: false };
}

function movePointer(clientX, clientY) {
  const { x, y } = getCanvasCoords(clientX, clientY);
  const hit = hitTest(x, y);
  if (hit) {
    state.cursor.ring = hit.ring;
    state.cursor.shade = hit.shade;
  }
  if (!state.drag.active || !hit) return;

  let delta = hit.angle - state.drag.startAngle;
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;

  if (Math.abs(delta) > SECTOR_ANGLE * 0.65) {
    rotateRing(state.drag.ring, delta > 0 ? 1 : -1);
    state.drag.startAngle = hit.angle;
    state.drag.moved = true;
  }
}

function endPointer(clientX, clientY) {
  if (state.drag.active && !state.drag.moved) {
    const { x, y } = getCanvasCoords(clientX, clientY);
    const hit = hitTest(x, y);
    if (hit) placeShade(hit.ring, hit.shade);
  }
  state.drag.active = false;
}

canvas.addEventListener("mousedown", (e) => {
  if (e.button === 2) {
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);
    const hit = hitTest(x, y);
    if (hit) rotateRing(hit.ring, 1);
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
  if (hit) rotateRing(hit.ring, e.deltaY > 0 ? 1 : -1);
}, { passive: false });

canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  const t = e.touches[0];
  startPointer(t.clientX, t.clientY);
}, { passive: false });

canvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  const t = e.touches[0];
  movePointer(t.clientX, t.clientY);
}, { passive: false });

canvas.addEventListener("touchend", (e) => {
  e.preventDefault();
  const t = e.changedTouches[0];
  endPointer(t.clientX, t.clientY);
}, { passive: false });

// Keyboard Controls
window.addEventListener("keydown", (e) => {
  if (e.key >= "1" && e.key <= "6") {
    state.selectedEssence = Number(e.key) - 1;
    buildPaletteUI();
    return;
  }
  switch (e.key) {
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
      state.cursor.shade = (state.cursor.shade + 1) % SHADES;
      break;
    case "ArrowLeft":
    case "a":
    case "A":
      state.cursor.shade = (state.cursor.shade + SHADES - 1) % SHADES;
      break;
    case "q":
    case "Q":
      rotateRing(state.cursor.ring, -1);
      break;
    case "e":
    case "E":
      rotateRing(state.cursor.ring, 1);
      break;
    case " ":
    case "Enter":
      e.preventDefault();
      placeShade(state.cursor.ring, state.cursor.shade);
      break;
    case "r":
    case "R":
      initLevel(state.level);
      break;
  }
});

btnHint.addEventListener("click", () => {
  state.showHint = !state.showHint;
});
btnReset.addEventListener("click", () => initLevel(state.level));
btnNext.addEventListener("click", () => initLevel(state.level + 1));
btnOverlayRestart.addEventListener("click", () => initLevel(state.level));
btnOverlayNext.addEventListener("click", () => initLevel(state.level + 1));

function loop() {
  state.time += 0.016;

  if (!state.solved && !state.failed) {
    // Passive cooling of flask temperature
    state.temperature = Math.max(20, state.temperature - 0.04);

    // Condensation progresses based on current Elixir Purity (symmetry)
    if (state.elixirPurity >= 50) {
      const rate = state.elixirPurity === 100 ? 0.45 : (state.elixirPurity / 100) * 0.12;
      state.condensation = Math.min(100, state.condensation + rate);
    }
    updateHUD();
  }

  drawRoseWindowBackground();
  drawPuzzleBoard();
  drawCentralAlchemyFlask();
  requestAnimationFrame(loop);
}

buildPaletteUI();
initLevel(1);
loop();
