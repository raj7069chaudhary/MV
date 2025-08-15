'use strict';

(function () {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const tileSize = 40;
  const cols = 12;
  const rows = 16;
  const laneTop = 3;    // first road lane row index
  const laneBottom = 12; // last road lane row index
  const startRows = [14, 15];
  const goalRows = [0, 1];

  const hud = {
    score: document.getElementById('score'),
    lives: document.getElementById('lives'),
    level: document.getElementById('level'),
    message: document.getElementById('message'),
    pauseBtn: document.getElementById('pauseBtn'),
    restartBtn: document.getElementById('restartBtn')
  };

  const dpad = document.querySelector('.dpad');

  const gameState = {
    score: 0,
    lives: 3,
    level: 1,
    isPaused: false,
    isGameOver: false,
    lastTimestampMs: 0,
    moveCooldownMs: 110,
    lastMoveAtMs: 0
  };

  const player = {
    col: Math.floor(cols / 2),
    row: rows - 1,
    width: Math.floor(tileSize * 0.7),
    height: Math.floor(tileSize * 0.7),
  };

  function resetPlayerToStart() {
    player.col = Math.floor(cols / 2);
    player.row = rows - 1;
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function getPlayerAabb() {
    const px = player.col * tileSize + (tileSize - player.width) / 2;
    const py = player.row * tileSize + (tileSize - player.height) / 2;
    return { x: px, y: py, w: player.width, h: player.height };
  }

  function drawPlayer() {
    const aabb = getPlayerAabb();
    const cx = aabb.x + aabb.w / 2;
    const cy = aabb.y + aabb.h / 2;

    // body
    ctx.fillStyle = '#fff4c7';
    ctx.beginPath();
    ctx.ellipse(cx, cy, aabb.w * 0.42, aabb.h * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    // head
    ctx.fillStyle = '#fffbe6';
    ctx.beginPath();
    ctx.ellipse(cx, cy - aabb.h * 0.28, aabb.w * 0.24, aabb.h * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // beak
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo(cx + aabb.w * 0.18, cy - aabb.h * 0.30);
    ctx.lineTo(cx + aabb.w * 0.34, cy - aabb.h * 0.26);
    ctx.lineTo(cx + aabb.w * 0.18, cy - aabb.h * 0.22);
    ctx.closePath();
    ctx.fill();

    // comb
    ctx.fillStyle = '#e74c3c';
    ctx.beginPath();
    ctx.arc(cx - aabb.w * 0.1, cy - aabb.h * 0.48, aabb.w * 0.08, 0, Math.PI * 2);
    ctx.arc(cx + aabb.w * 0.02, cy - aabb.h * 0.5, aabb.w * 0.06, 0, Math.PI * 2);
    ctx.arc(cx + aabb.w * 0.12, cy - aabb.h * 0.48, aabb.w * 0.05, 0, Math.PI * 2);
    ctx.fill();

    // feet
    ctx.fillStyle = '#e29a25';
    ctx.fillRect(cx - aabb.w * 0.22, cy + aabb.h * 0.35, aabb.w * 0.12, aabb.h * 0.08);
    ctx.fillRect(cx + aabb.w * 0.1, cy + aabb.h * 0.35, aabb.w * 0.12, aabb.h * 0.08);
  }

  function drawBackground() {
    // full grass base
    ctx.fillStyle = '#a8d08d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // goal grass (top)
    for (let r of goalRows) {
      ctx.fillStyle = r % 2 === 0 ? '#b6dea0' : '#a8d08d';
      ctx.fillRect(0, r * tileSize, canvas.width, tileSize);
    }

    // sidewalk 'curbs'
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(0, 2 * tileSize, canvas.width, tileSize);
    ctx.fillRect(0, 13 * tileSize, canvas.width, tileSize);

    // road
    ctx.fillStyle = '#3a3f44';
    ctx.fillRect(0, laneTop * tileSize, canvas.width, (laneBottom - laneTop + 1) * tileSize);

    // lane dividers
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 14]);
    for (let laneRow = laneTop; laneRow <= laneBottom; laneRow++) {
      const y = laneRow * tileSize + tileSize / 2;
      ctx.beginPath();
      ctx.moveTo(6, y);
      ctx.lineTo(canvas.width - 6, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // start grass (bottom)
    for (let r of startRows) {
      ctx.fillStyle = r % 2 === 0 ? '#b6dea0' : '#a8d08d';
      ctx.fillRect(0, r * tileSize, canvas.width, tileSize);
    }

    // goal banner
    ctx.fillStyle = '#1b2a41';
    ctx.font = 'bold 18px system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial';
    ctx.textAlign = 'center';
    ctx.fillText('Barn', canvas.width / 2, tileSize * 1.4);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  const carColors = ['#ff6b6b', '#ffd166', '#06d6a0', '#4dabf7', '#b197fc', '#ffa94d', '#ff8787'];

  function makeLaneConfig(indexInLaneArray) {
    const row = laneTop + indexInLaneArray; // 3..12
    const direction = indexInLaneArray % 2 === 0 ? 1 : -1; // alternate
    const baseSpeed = 70 + indexInLaneArray * 14; // px/sec baseline
    const spawnBaseMs = clamp(1700 - indexInLaneArray * 90, 800, 2200);
    const color = carColors[indexInLaneArray % carColors.length];
    return {
      row,
      direction,
      baseSpeed,
      spawnBaseMs,
      color,
      cars: [],
      nextSpawnAtMs: 0
    };
  }

  const lanes = Array.from({ length: laneBottom - laneTop + 1 }, (_, i) => makeLaneConfig(i));

  function levelSpeedMultiplier() {
    return 1 + (gameState.level - 1) * 0.15;
  }

  function randomBetween(min, max) { return Math.random() * (max - min) + min; }

  function spawnCarInLane(lane, nowMs) {
    const length = randomBetween(tileSize * 1.1, tileSize * 2.0);
    const height = tileSize * 0.8;
    const speed = (lane.baseSpeed + randomBetween(-12, 28)) * levelSpeedMultiplier();
    const y = lane.row * tileSize + (tileSize - height) / 2;

    const spawnX = lane.direction > 0 ? -length - 4 : canvas.width + 4;

    const car = { x: spawnX, y, w: length, h: height, speed, dir: lane.direction, color: lane.color };
    lane.cars.push(car);

    const intervalJitter = randomBetween(-220, 200);
    const speedFactor = clamp(1200 / speed, 450, 1300);
    const base = lane.spawnBaseMs * (1 / levelSpeedMultiplier());
    lane.nextSpawnAtMs = nowMs + clamp(base + intervalJitter + speedFactor, 350, 2400);
  }

  function updateCars(dt, nowMs) {
    for (const lane of lanes) {
      // spawn logic
      if (nowMs >= lane.nextSpawnAtMs) {
        const last = lane.cars[lane.cars.length - 1];
        const minGap = tileSize * 0.8;
        let canSpawn = true;
        if (last) {
          if (lane.direction > 0) {
            canSpawn = last.x > tileSize + minGap || last.x + last.w > tileSize * 2 + minGap;
          } else {
            canSpawn = last.x + last.w < canvas.width - tileSize - minGap || last.x < canvas.width - tileSize * 2 - minGap;
          }
        }
        if (canSpawn) spawnCarInLane(lane, nowMs);
        else lane.nextSpawnAtMs = nowMs + 200; // try again soon
      }

      // movement and pruning
      for (let i = lane.cars.length - 1; i >= 0; i--) {
        const car = lane.cars[i];
        car.x += car.dir * car.speed * dt;
        if (car.dir > 0 && car.x - car.w > canvas.width + 120) {
          lane.cars.splice(i, 1);
          continue;
        }
        if (car.dir < 0 && car.x + car.w < -120) {
          lane.cars.splice(i, 1);
          continue;
        }
      }
    }
  }

  function drawCars() {
    for (const lane of lanes) {
      for (const car of lane.cars) {
        ctx.fillStyle = car.color;
        ctx.fillRect(Math.floor(car.x), Math.floor(car.y), Math.floor(car.w), Math.floor(car.h));

        // windows stripe
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        const stripeY = car.y + car.h * 0.22;
        ctx.fillRect(Math.floor(car.x + car.w * 0.08), Math.floor(stripeY), Math.floor(car.w * 0.84), Math.floor(car.h * 0.18));
      }
    }
  }

  function detectCollisions() {
    const p = getPlayerAabb();
    if (player.row < laneTop || player.row > laneBottom) return false;
    for (const lane of lanes) {
      if (lane.row !== player.row) continue;
      for (const car of lane.cars) {
        const carBox = { x: car.x, y: car.y, w: car.w, h: car.h };
        if (rectsOverlap(p, carBox)) return true;
      }
    }
    return false;
  }

  function loseLife() {
    gameState.lives -= 1;
    updateHud();
    if (gameState.lives <= 0) {
      gameOver();
    } else {
      resetPlayerToStart();
      flashMessage('Ouch!');
    }
  }

  function reachedGoal() {
    gameState.score += 1;
    gameState.level += 1;
    updateHud();
    flashMessage('Nice!');
    resetPlayerToStart();
  }

  function updateHud() {
    hud.score.textContent = String(gameState.score);
    hud.lives.textContent = String(gameState.lives);
    hud.level.textContent = String(gameState.level);
    hud.pauseBtn.textContent = gameState.isPaused ? 'Resume' : 'Pause';
  }

  let messageTimeout = 0;
  function flashMessage(text) {
    clearTimeout(messageTimeout);
    hud.message.textContent = text;
    messageTimeout = setTimeout(() => { hud.message.textContent = ''; }, 900);
  }

  function pauseToggle() {
    if (gameState.isGameOver) return;
    gameState.isPaused = !gameState.isPaused;
    updateHud();
  }

  function gameOver() {
    gameState.isGameOver = true;
    gameState.isPaused = true;
    hud.message.textContent = 'Game Over — Press Restart';
    updateHud();
  }

  function restart() {
    gameState.score = 0;
    gameState.lives = 3;
    gameState.level = 1;
    gameState.isPaused = false;
    gameState.isGameOver = false;
    for (const lane of lanes) { lane.cars.length = 0; lane.nextSpawnAtMs = 0; }
    resetPlayerToStart();
    updateHud();
  }

  function tryMove(direction) {
    const now = performance.now();
    if (now - gameState.lastMoveAtMs < gameState.moveCooldownMs) return;
    if (gameState.isPaused || gameState.isGameOver) return;

    if (direction === 'left') player.col -= 1;
    if (direction === 'right') player.col += 1;
    if (direction === 'up') player.row -= 1;
    if (direction === 'down') player.row += 1;

    player.col = clamp(player.col, 0, cols - 1);
    player.row = clamp(player.row, 0, rows - 1);
    gameState.lastMoveAtMs = now;

    if (player.row <= goalRows[goalRows.length - 1]) {
      reachedGoal();
    }
  }

  // Input
  const keyDir = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'up',
    ArrowDown: 'down',
    a: 'left', d: 'right', w: 'up', s: 'down',
    A: 'left', D: 'right', W: 'up', S: 'down'
  };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      pauseToggle();
      return;
    }
    const dir = keyDir[e.key];
    if (dir) {
      e.preventDefault();
      tryMove(dir);
    }
  });

  dpad.addEventListener('touchstart', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const dir = target.getAttribute('data-dir');
    if (dir) {
      e.preventDefault();
      tryMove(dir);
    }
  }, { passive: false });
  dpad.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const dir = target.getAttribute('data-dir');
    if (dir) {
      e.preventDefault();
      tryMove(dir);
    }
  });

  hud.pauseBtn.addEventListener('click', () => pauseToggle());
  hud.restartBtn.addEventListener('click', () => restart());

  function step(timestampMs) {
    if (!gameState.lastTimestampMs) gameState.lastTimestampMs = timestampMs;
    const dt = Math.min((timestampMs - gameState.lastTimestampMs) / 1000, 0.033);
    gameState.lastTimestampMs = timestampMs;

    if (!gameState.isPaused) {
      updateCars(dt, timestampMs);

      if (detectCollisions()) {
        loseLife();
      }
    }

    // draw
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawBackground();
    drawCars();
    drawPlayer();

    requestAnimationFrame(step);
  }

  // initialize
  updateHud();
  resetPlayerToStart();
  requestAnimationFrame(step);
})();