"use strict";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");

const VIEW_WIDTH = 1280;
const VIEW_HEIGHT = 720;

const GameState = Object.freeze({
  TITLE: "title",
  LEVEL_SELECTION: "levelSelection",
  PLAYING: "playing",
  PAUSED: "paused",
  VICTORY: "victory",
  DEFEAT: "defeat",
});

const LEVELS = Object.freeze([
  {
    name: "Clay Intake",
    duration: 75,
    targetOres: 4,
    centrifugeSpeed: 0.35,
    hazards: { thermalCracks: false, windGusts: false },
    centrifugeNodes: [
      { id: 0, x: 480, y: 488, radius: 92, label: "NODE A" },
      { id: 1, x: 800, y: 488, radius: 92, label: "NODE B" },
    ],
  },
  {
    name: "Firing Chamber",
    duration: 60,
    targetOres: 4,
    centrifugeSpeed: 0.48,
    hazards: { thermalCracks: true, windGusts: true },
    centrifugeNodes: [
      { id: 0, x: 340, y: 488, radius: 74, label: "NODE A", activated: false, completed: false },
      { id: 1, x: 640, y: 488, radius: 86, label: "NODE B", activated: true, completed: false },
      { id: 2, x: 940, y: 488, radius: 74, label: "NODE C", activated: false, completed: false },
    ],
  },
  {
    name: "Glaze Mastery",
    duration: 50,
    targetOres: 5,
    centrifugeSpeed: 0.62,
    hazards: { thermalCracks: false, windGusts: false },
    centrifugeNodes: [
      { id: 0, x: 640, y: 488, radius: 122, label: "MAIN" },
    ],
  },
]);

const ORE_TYPES = Object.freeze({
  mica: {
    key: "mica",
    name: "Mica Flake",
    label: "MICA",
    weightClass: "LIGHT",
    color: "#e8d8a6",
    strokeColor: "#fff3cc",
    shape: "shard",
    radius: 14,
    density: 0.45,
    mass: 0.45,
    drag: 1.8,
    restitution: 0.58,
  },
  clay: {
    key: "clay",
    name: "Raw Clay",
    label: "CLAY",
    weightClass: "LIGHT",
    color: "#d48252",
    strokeColor: "#f2b285",
    shape: "pebble",
    radius: 16,
    density: 0.85,
    mass: 0.85,
    drag: 2.3,
    restitution: 0.48,
  },
  quartz: {
    key: "quartz",
    name: "Quartz Node",
    label: "QTZ",
    weightClass: "HEAVY",
    color: "#8fd1c8",
    strokeColor: "#d3f6f1",
    shape: "crystal",
    radius: 18,
    density: 1.35,
    mass: 1.35,
    drag: 3.0,
    restitution: 0.42,
  },
  iron: {
    key: "iron",
    name: "Iron Ore",
    label: "IRON",
    weightClass: "HEAVY",
    color: "#7f8a96",
    strokeColor: "#c2ccd6",
    shape: "hex",
    radius: 20,
    density: 2.15,
    mass: 2.15,
    drag: 3.9,
    restitution: 0.34,
  },
  slag: {
    key: "slag",
    name: "Kiln Slag",
    label: "SLAG",
    weightClass: "HEAVY",
    color: "#b8533b",
    strokeColor: "#f09a78",
    shape: "nugget",
    radius: 22,
    density: 2.75,
    mass: 2.75,
    drag: 4.6,
    restitution: 0.28,
  },
});

const game = {
  state: GameState.TITLE,
  previousState: GameState.TITLE,
  currentLevel: 0,
  score: 0,
  collectedOres: 0,
  targetOres: 0,
  remainingTime: 0,
  playerPosition: { x: 300, y: 575 },
  player: {
    direction: 1,
    animationState: "idle",
    animationTime: 0,
    carriedOre: false,
    jumpOffset: 0,
    jumpVelocity: 0,
    grounded: true,
  },
  centrifuge: {
    state: "idle",
    speed: 0,
    activated: false,
  },
  centrifugeNodes: [],
  drum: {
    centerX: 640,
    centerY: 488,
    radius: 122,
    angle: 0,
    direction: 0,
    angularSpeed: 0,
    maxSpeed: 3.4,
    acceleration: 4.8,
    deceleration: 3.2,
    dragging: false,
    lastPointerAngle: 0,
    influenceRadius: 560,
    innerZoneRadius: 132,
    outerRingLeftX: 148,
    outerRingRightX: 1132,
  },
  collectorFlash: {
    left: 0,
    right: 0,
    inner: 0,
    leftOk: true,
    rightOk: true,
    innerOk: true,
  },
  feedbackTexts: [],
  particles: [],
  shakeTime: 0,
  shakeMag: 0,
  sfxCooldown: 0,
  defeatReason: "TIME EXPIRED",
  hazardHits: 0,
  maxHazardHits: 3,
  tutorial: {
    active: false,
    step: 0,
    spinTime: 0,
    observeTime: 0,
  },
  wind: {
    enabled: false,
    phase: "calm",
    timer: 5.0,
    direction: 1,
    strength: 0,
    maxForce: 220,
    particles: [],
  },
  thermalCracks: {
    enabled: false,
    hitCooldown: 0,
    cracks: [],
  },
  oreNodes: [],
  restartStatus: "none",
  time: 0,
  running: false,
  centrifugeSpeed: 0,
  lastTimestamp: 0,
  kilnGlow: 0.72,
  keys: new Set(),
  pointer: {
    x: 0,
    y: 0,
    inside: false,
    hoverTarget: null,
  },
};

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function lerp(start, end, amount) {
  return start + (end - start) * amount;
}

function setGameState(nextState) {
  if (nextState === game.state) {
    return;
  }

  game.previousState = game.state;
  game.state = nextState;
  game.running = nextState === GameState.PLAYING;

  if (nextState === GameState.PAUSED) {
    game.centrifuge.state = "paused";
  } else if (nextState === GameState.PLAYING) {
    game.centrifuge.state = "running";
  } else if (nextState === GameState.VICTORY) {
    game.centrifuge.state = "complete";
  } else if (nextState === GameState.DEFEAT) {
    game.centrifuge.state = "stopped";
  }
}

function createOreNodes(levelIndex) {
  const layouts = [
    [
      { x: 350, y: 575, type: "mica" },
      { x: 560, y: 540, type: "clay" },
      { x: 720, y: 540, type: "quartz" },
      { x: 930, y: 575, type: "iron" },
    ],
    [
      { x: 260, y: 575, type: "mica" },
      { x: 430, y: 575, type: "quartz" },
      { x: 850, y: 575, type: "clay" },
      { x: 1020, y: 575, type: "slag" },
    ],
    [
      { x: 250, y: 575, type: "mica" },
      { x: 390, y: 575, type: "quartz" },
      { x: 760, y: 520, type: "clay" },
      { x: 890, y: 575, type: "iron" },
      { x: 1030, y: 575, type: "slag" },
    ],
  ];

  return layouts[levelIndex].map((item, index) => {
    const spec = ORE_TYPES[item.type] || ORE_TYPES.clay;
    return {
      id: index,
      x: item.x,
      y: item.y,
      vx: 0,
      vy: 0,
      angle: 0,
      angularVelocity: 0,
      collected: false,
      affectedByDrum: false,
      ...spec,
    };
  });
}

function startLevel(levelIndex) {
  const level = LEVELS[levelIndex];
  if (!level) {
    return;
  }

  game.currentLevel = levelIndex;
  game.score = 0;
  game.collectedOres = 0;
  game.targetOres = level.targetOres;
  game.remainingTime = level.duration;
  game.playerPosition = { x: 300, y: 575 };
  game.player.direction = 1;
  game.player.animationState = "idle";
  game.player.animationTime = 0;
  game.player.carriedOre = false;
  game.player.jumpOffset = 0;
  game.player.jumpVelocity = 0;
  game.player.grounded = true;
  game.oreNodes = createOreNodes(levelIndex);
  game.centrifugeSpeed = level.centrifugeSpeed;
  game.centrifuge = {
    state: "running",
    speed: level.centrifugeSpeed,
    activated: false,
  };
  game.centrifugeNodes = level.centrifugeNodes.map((node) => ({ ...node }));
  game.drum.angle = 0;
  game.drum.direction = 1;
  game.drum.angularSpeed = level.centrifugeSpeed;
  game.drum.dragging = false;
  game.collectorFlash = { left: 0, right: 0, inner: 0, leftOk: true, rightOk: true, innerOk: true };
  game.feedbackTexts = [];
  game.particles = [];
  game.shakeTime = 0;
  game.shakeMag = 0;
  game.sfxCooldown = 0;
  game.defeatReason = "TIME EXPIRED";
  game.hazardHits = 0;
  game.maxHazardHits = 3;
  game.tutorial = {
    active: levelIndex === 0,
    step: 0,
    spinTime: 0,
    observeTime: 0,
  };
  game.wind = {
    enabled: Boolean(level.hazards && level.hazards.windGusts),
    phase: "calm",
    timer: 4.5,
    direction: 1,
    strength: 0,
    maxForce: 220,
    particles: [],
  };
  game.thermalCracks = {
    enabled: Boolean(level.hazards && level.hazards.thermalCracks),
    hitCooldown: 0,
    cracks: [
      { x: 245, y: 618, width: 136, phase: "dormant", timer: 2.2 },
      { x: 895, y: 618, width: 136, phase: "dormant", timer: 4.6 },
      { x: 70, y: 584, width: 140, phase: "dormant", timer: 6.4 },
    ],
  };
  game.restartStatus = "none";
  setGameState(GameState.PLAYING);
}

function restartLevel() {
  game.restartStatus = "requested";
  startLevel(game.currentLevel);
  game.restartStatus = "completed";
}

function returnToLevelSelection() {
  game.restartStatus = "none";
  game.centrifuge = { state: "idle", speed: 0, activated: false };
  setGameState(GameState.LEVEL_SELECTION);
}

function completeVictory() {
  game.score += Math.max(0, Math.round(game.remainingTime * 10));
  spawnSparks(640, 360, 18, "#74db92");
  addShake(4, 0.2);
  playVictoryFanfare();
  setGameState(GameState.VICTORY);
}

function completeDefeat(reason = "TIME EXPIRED") {
  game.defeatReason = reason;
  if (reason === "TIME EXPIRED") {
    game.remainingTime = 0;
  }
  addShake(5, 0.25);
  playDefeatTone();
  setGameState(GameState.DEFEAT);
}

function collectNearbyOres() {
  return false;
}

function getNearestOre(maxDistance = 58) {
  for (const ore of game.oreNodes) {
    if (ore.collected) {
      continue;
    }

    const dx = ore.x - game.playerPosition.x;
    const dy = ore.y - game.playerPosition.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= maxDistance) {
      return ore;
    }
  }
  return null;
}

function collectNearestOre() {
  const ore = getNearestOre();
  if (!ore) {
    return;
  }

  ore.collected = true;
  game.collectedOres += 1;
  game.score += 100;
  game.player.carriedOre = true;
  game.player.animationState = "collect";
  game.player.animationTime = 0.35;
}

function isCircleTouchingRect(x, y, radius, rect) {
  const closestX = clamp(x, rect.x, rect.x + rect.width);
  const closestY = clamp(y, rect.y, rect.y + rect.height);
  const dx = x - closestX;
  const dy = y - closestY;
  return dx * dx + dy * dy < radius * radius;
}

const WORLD_COLLIDERS = Object.freeze([
  { id: "centrifuge-base", x: 408, y: 554, width: 464, height: 66 },
  { id: "control-panel", x: 816, y: 530, width: 56, height: 58 },
  { id: "left-platform", x: 54, y: 584, width: 174, height: 36 },
  { id: "right-platform", x: 1052, y: 584, width: 174, height: 36 },
]);

const MAX_ORE_SPEED = 420;

function resolveCircleRect(x, y, radius, rect) {
  const closestX = clamp(x, rect.x, rect.x + rect.width);
  const closestY = clamp(y, rect.y, rect.y + rect.height);
  const dx = x - closestX;
  const dy = y - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= radius * radius) {
    return null;
  }
  const dist = Math.sqrt(distSq);
  if (dist > 0.0001) {
    const overlap = radius - dist;
    return { nx: dx / dist, ny: dy / dist, overlap };
  }
  // Center is inside rect: push out along shortest axis
  const leftPen = x - rect.x;
  const rightPen = rect.x + rect.width - x;
  const topPen = y - rect.y;
  const bottomPen = rect.y + rect.height - y;
  const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
  if (minPen === leftPen) return { nx: -1, ny: 0, overlap: radius + leftPen };
  if (minPen === rightPen) return { nx: 1, ny: 0, overlap: radius + rightPen };
  if (minPen === topPen) return { nx: 0, ny: -1, overlap: radius + topPen };
  return { nx: 0, ny: 1, overlap: radius + bottomPen };
}

function playerHitsEnvironment(x, y) {
  return WORLD_COLLIDERS.some((rect) => isCircleTouchingRect(x, y, 20, rect));
}

function getInteractionTarget() {
  const panel = { x: 844, y: 548 };
  const dx = panel.x - game.playerPosition.x;
  const dy = panel.y - game.playerPosition.y;
  if (Math.hypot(dx, dy) <= 90) {
    return "centrifuge";
  }
  if (getNearestOre()) {
    return "ore";
  }
  return null;
}

function interact() {
  if (game.state !== GameState.PLAYING) {
    return;
  }

  const target = getInteractionTarget();
  if (target === "ore") {
    collectNearestOre();
  } else if (target === "centrifuge") {
    if (game.collectedOres >= game.targetOres) {
      game.centrifuge.activated = true;
      game.centrifuge.state = "complete";
      completeVictory();
    } else {
      game.centrifuge.activated = true;
      game.centrifuge.state = "waiting";
      game.player.animationState = "interact";
      game.player.animationTime = 0.45;
    }
  }
}

function jump() {
  if (
    game.state === GameState.PLAYING &&
    game.player.grounded
  ) {
    game.player.jumpVelocity = 420;
    game.player.grounded = false;
    game.player.animationState = "jump";
  }
}

function resizeCanvas() {
  const pixelRatio = clamp(window.devicePixelRatio || 1, 1, 2);
  canvas.width = Math.round(VIEW_WIDTH * pixelRatio);
  canvas.height = Math.round(VIEW_HEIGHT * pixelRatio);
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.imageSmoothingEnabled = true;
}

function update(deltaSeconds) {
  game.time += deltaSeconds;
  game.kilnGlow = 0.72 + Math.sin(game.time * 1.8) * 0.05;

  if (game.state !== GameState.PLAYING) {
    return;
  }

  game.remainingTime = Math.max(0, game.remainingTime - deltaSeconds);
  if (game.remainingTime === 0) {
    completeDefeat();
    return;
  }

  let horizontal = 0;
  if (game.keys.has("ArrowLeft") || game.keys.has("KeyA")) horizontal -= 1;
  if (game.keys.has("ArrowRight") || game.keys.has("KeyD")) horizontal += 1;

  if (horizontal !== 0) {
    const length = Math.abs(horizontal);
    const speed = 150;
    game.player.direction = horizontal;

    const nextX = clamp(game.playerPosition.x + (horizontal / length) * speed * deltaSeconds, 54, 1226);

    if (!playerHitsEnvironment(nextX, game.playerPosition.y)) {
      game.playerPosition.x = nextX;
    }

    if (game.player.grounded) {
      game.player.animationState = "walk";
    } else {
      game.player.animationState = "jump";
    }
    game.player.animationTime += deltaSeconds;
  } else {
    if (game.player.animationState === "walk") {
      game.player.animationState = "idle";
    }
  }

  if (!game.player.grounded) {
    game.player.jumpOffset += game.player.jumpVelocity * deltaSeconds;
    game.player.jumpVelocity -= 900 * deltaSeconds;
    if (game.player.jumpOffset <= 0) {
      game.player.jumpOffset = 0;
      game.player.jumpVelocity = 0;
      game.player.grounded = true;
      if (game.player.animationState === "jump") {
        game.player.animationState = "idle";
      }
    }
  }

  if (game.player.animationTime > 0) {
    game.player.animationTime -= deltaSeconds;
  } else if (game.player.animationState === "collect" || game.player.animationState === "interact") {
    game.player.animationState = "idle";
  }

  updateDrum(deltaSeconds);
  updateWind(deltaSeconds);
  updateThermalCracks(deltaSeconds);
  updateEffects(deltaSeconds);
  updateTutorial(deltaSeconds);
}

function updateThermalCracks(deltaSeconds) {
  const tc = game.thermalCracks;
  if (!tc.enabled || game.state !== GameState.PLAYING) {
    return;
  }

  if (tc.hitCooldown > 0) {
    tc.hitCooldown = Math.max(0, tc.hitCooldown - deltaSeconds);
  }

  for (const crack of tc.cracks) {
    crack.timer -= deltaSeconds;
    if (crack.phase === "dormant") {
      if (crack.timer <= 0) {
        crack.phase = "warning";
        crack.timer = 2.0;
      }
    } else if (crack.phase === "warning") {
      if (crack.timer <= 0) {
        crack.phase = "active";
        crack.timer = 2.4;
        playCrackActivate();
        spawnSparks(crack.x + crack.width * 0.5, crack.y - 6, 8, "#ff9e52");
        addShake(2.8, 0.15);
      }
    } else if (crack.phase === "active") {
      // Check player contact while grounded
      const px = game.playerPosition.x;
      const py = game.playerPosition.y;
      if (
        tc.hitCooldown === 0 &&
        game.player.jumpOffset < 18 &&
        px >= crack.x &&
        px <= crack.x + crack.width &&
        Math.abs(py - crack.y) <= 56
      ) {
        tc.hitCooldown = 1.0;
        game.hazardHits += 1;
        game.remainingTime = Math.max(0, game.remainingTime - 1);
        const knockDir = px < crack.x + crack.width / 2 ? -1 : 1;
        game.playerPosition.x = clamp(px + knockDir * 36, 54, 1226);
        spawnFeedback(`THERMAL HIT ${game.hazardHits}/${game.maxHazardHits}`, px, py - 48, "#ff824d");
        playCollectReject();
        if (game.hazardHits >= game.maxHazardHits) {
          completeDefeat("OVERHEATED BY THERMAL CRACKS");
          return;
        }
      }

      if (crack.timer <= 0) {
        crack.phase = "dormant";
        crack.timer = 4.2;
      }
    }
  }
}

function drawThermalCracks() {
  const tc = game.thermalCracks;
  if (!tc.enabled || game.state !== GameState.PLAYING) {
    return;
  }

  for (const crack of tc.cracks) {
    ctx.save();
    if (crack.phase === "dormant") {
      ctx.strokeStyle = "rgba(88, 42, 26, 0.55)";
      ctx.lineWidth = 3;
    } else if (crack.phase === "warning") {
      const pulse = 0.45 + 0.55 * Math.sin(game.time * 16);
      ctx.fillStyle = `rgba(255, 145, 42, ${0.12 + pulse * 0.2})`;
      ctx.fillRect(crack.x, crack.y - 6, crack.width, 16);
      ctx.strokeStyle = `rgba(255, 184, 68, ${0.6 + pulse * 0.4})`;
      ctx.lineWidth = 4;
    } else {
      const flicker = 0.75 + 0.25 * Math.sin(game.time * 24);
      ctx.fillStyle = `rgba(255, 86, 28, ${0.28 + flicker * 0.25})`;
      ctx.fillRect(crack.x - 4, crack.y - 14, crack.width + 8, 24);
      ctx.strokeStyle = `rgba(255, 224, 128, ${0.85 * flicker})`;
      ctx.lineWidth = 5;
    }

    // Jagged glowing crack line
    ctx.beginPath();
    ctx.moveTo(crack.x, crack.y);
    ctx.lineTo(crack.x + crack.width * 0.22, crack.y + 4);
    ctx.lineTo(crack.x + crack.width * 0.44, crack.y - 3);
    ctx.lineTo(crack.x + crack.width * 0.68, crack.y + 5);
    ctx.lineTo(crack.x + crack.width * 0.85, crack.y - 2);
    ctx.lineTo(crack.x + crack.width, crack.y + 2);
    ctx.stroke();

    if (crack.phase === "warning") {
      ctx.fillStyle = "#ffd384";
      ctx.font = "700 9px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CRACK HEATING", crack.x + crack.width / 2, crack.y - 10);
      ctx.textAlign = "left";
    } else if (crack.phase === "active") {
      ctx.fillStyle = "#ffefe0";
      ctx.font = "700 9px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ACTIVE HEAT", crack.x + crack.width / 2, crack.y - 18);
      ctx.textAlign = "left";
    }
    ctx.restore();
  }
}

function updateWind(deltaSeconds) {
  const wind = game.wind;
  if (!wind.enabled || game.state !== GameState.PLAYING) {
    wind.strength = 0;
    return;
  }

  wind.timer -= deltaSeconds;
  if (wind.phase === "calm") {
    wind.strength = 0;
    if (wind.timer <= 0) {
      wind.phase = "warning";
      wind.timer = 1.6;
      wind.direction = wind.direction === 1 ? -1 : 1;
    }
  } else if (wind.phase === "warning") {
    wind.strength = 0;
    if (wind.timer <= 0) {
      wind.phase = "gust";
      wind.timer = 2.2;
      playWindWhoosh();
      addShake(2.2, 0.18);
      wind.particles = Array.from({ length: 14 }, (_, i) => ({
        x: Math.random() * VIEW_WIDTH,
        y: 360 + (i * 19) % 240,
        len: 60 + Math.random() * 80,
        speed: 480 + Math.random() * 260,
      }));
    }
  } else if (wind.phase === "gust") {
    wind.strength = Math.sin(clamp(wind.timer / 2.2, 0, 1) * Math.PI);
    for (const p of wind.particles) {
      p.x += wind.direction * p.speed * deltaSeconds;
      if (wind.direction > 0 && p.x > VIEW_WIDTH + 100) p.x = -120;
      if (wind.direction < 0 && p.x < -120) p.x = VIEW_WIDTH + 100;
    }

    // Apply directional wind force: lightweight ores pushed strongly, heavy ores resist
    for (const ore of game.oreNodes) {
      if (ore.collected) continue;
      const resistance = ore.weightClass === "HEAVY" ? 0.25 : 1.0;
      const invMass = 1 / Math.max(0.45, ore.mass);
      ore.vx += wind.direction * wind.maxForce * wind.strength * invMass * resistance * deltaSeconds;
    }

    if (wind.timer <= 0) {
      wind.phase = "calm";
      wind.timer = 5.0;
      wind.strength = 0;
      wind.particles = [];
    }
  }
}

function drawWind() {
  const wind = game.wind;
  if (!wind.enabled || game.state !== GameState.PLAYING) {
    return;
  }

  if (wind.phase === "warning") {
    const pulse = 0.55 + 0.45 * Math.sin(game.time * 14);
    ctx.save();
    ctx.fillStyle = `rgba(34, 24, 18, ${0.78 * pulse})`;
    roundedRect(ctx, 490, 88, 300, 34, 7);
    ctx.fill();
    ctx.strokeStyle = `rgba(143, 209, 200, ${0.5 + 0.5 * pulse})`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#c9f2ec";
    ctx.font = "700 14px Arial, sans-serif";
    ctx.textAlign = "center";
    const arrow = wind.direction > 0 ? ">>>" : "<<<";
    ctx.fillText(`WIND GUST WARNING  ${arrow}`, 640, 110);
    ctx.textAlign = "left";
    ctx.restore();
  } else if (wind.phase === "gust") {
    ctx.save();
    ctx.strokeStyle = `rgba(195, 232, 226, ${0.18 + wind.strength * 0.34})`;
    ctx.lineWidth = 2.5;
    for (const p of wind.particles) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - wind.direction * p.len, p.y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function updateTutorial(deltaSeconds) {
  const tut = game.tutorial;
  if (!tut.active || game.state !== GameState.PLAYING) {
    return;
  }

  const spinning = Math.abs(game.drum.angularSpeed) > 0.6;
  if (tut.step === 0) {
    if (spinning) {
      tut.spinTime += deltaSeconds;
      if (tut.spinTime >= 0.6) {
        tut.step = 1;
      }
    }
  } else if (tut.step === 1) {
    if (spinning && game.oreNodes.some((o) => !o.collected && o.affectedByDrum)) {
      tut.observeTime += deltaSeconds;
      if (tut.observeTime >= 1.2) {
        tut.step = 2;
      }
    }
  } else if (tut.step === 2) {
    if (game.collectedOres >= 1) {
      tut.step = 3;
    }
  } else if (tut.step === 3 && game.collectedOres >= 2) {
    tut.active = false;
  }
}

function drawTutorial() {
  const tut = game.tutorial;
  if (!tut.active || game.state !== GameState.PLAYING) {
    return;
  }

  const messages = [
    "STEP 1/3  •  Hold Q / F or drag a drum to spin",
    "STEP 2/3  •  Watch: LIGHT pulls in, HEAVY pushes out",
    "STEP 3/3  •  Send HEAVY to outer rings, LIGHT to center",
    "Great! Collect the remaining ores to finish",
  ];
  const text = messages[tut.step] || "";
  if (!text) return;

  ctx.save();
  ctx.fillStyle = "rgba(22, 15, 12, 0.88)";
  roundedRect(ctx, 360, 626, 560, 36, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(217, 181, 138, 0.65)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#f4e2c2";
  ctx.font = "700 15px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(text, 640, 649);
  ctx.textAlign = "left";
  ctx.restore();
}

function normalizeAngleDelta(delta) {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function updateDrum(deltaSeconds) {
  const drum = game.drum;
  let inputDirection = 0;
  if (game.keys.has("KeyQ")) inputDirection -= 1;
  if (game.keys.has("KeyF")) inputDirection += 1;

  if (!drum.dragging) {
    if (inputDirection !== 0) {
      drum.angularSpeed = clamp(
        drum.angularSpeed + inputDirection * drum.acceleration * deltaSeconds,
        -drum.maxSpeed,
        drum.maxSpeed,
      );
    } else if (Math.abs(drum.angularSpeed) > 0) {
      const decelStep = drum.deceleration * deltaSeconds;
      if (Math.abs(drum.angularSpeed) <= decelStep) {
        drum.angularSpeed = 0;
      } else {
        drum.angularSpeed -= Math.sign(drum.angularSpeed) * decelStep;
      }
    }
    drum.angle += drum.angularSpeed * deltaSeconds;
  }

  drum.direction = Math.abs(drum.angularSpeed) > 0.02 ? Math.sign(drum.angularSpeed) : 0;
  game.centrifugeSpeed = drum.angularSpeed;
  game.centrifuge.speed = drum.angularSpeed;

  // Centrifugal separation forces driven by drum spin (omega^2 * r)
  const spinSpeed = Math.abs(drum.angularSpeed);
  if (spinSpeed > 0.05) {
    const omegaSq = spinSpeed * spinSpeed;
    for (const ore of game.oreNodes) {
      if (ore.collected) {
        continue;
      }

      const dx = ore.x - drum.centerX;
      const dy = (ore.y - 30) - drum.centerY;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.01 && dist <= drum.influenceRadius) {
        const proximity = clamp(1 - dist / drum.influenceRadius, 0.15, 1);
        const radialX = dx / dist;
        const radialY = dy / dist;
        const tangentX = -dy / dist;
        const tangentY = dx / dist;
        const invMass = 1 / Math.max(0.35, ore.mass);

        // Tangential swirl follows drum direction; lighter ores swirl faster
        const tangentialForce = drum.angularSpeed * proximity * 120 * invMass;

        // Separation rule:
        // - HEAVY ores (density >= 1.0): centrifugal force drives them OUTWARD toward outer collector rings
        // - LIGHT ores (density < 1.0): buoyancy/vortex draws them INWARD toward the drum inner core
        let radialForce = 0;
        if (ore.weightClass === "HEAVY") {
          const outwardDir = dx >= 0 ? 1 : -1;
          radialForce = omegaSq * ore.density * 38 * proximity;
          ore.vx += (outwardDir * radialForce + tangentX * tangentialForce * 0.45) * deltaSeconds;
          ore.vy += (tangentY * tangentialForce * 0.15) * deltaSeconds;
        } else {
          radialForce = -omegaSq * (1.25 - ore.density) * 95 * proximity;
          ore.vx += (radialX * radialForce + tangentX * tangentialForce) * deltaSeconds;
          ore.vy += (radialY * radialForce * 0.45 + tangentY * tangentialForce * 0.2) * deltaSeconds;
        }

        ore.angularVelocity += drum.angularSpeed * proximity * 1.4 * invMass * deltaSeconds;
        ore.affectedByDrum = true;
      } else {
        ore.affectedByDrum = false;
      }

      // Check separation zone status
      const inOuterRing =
        ore.x <= drum.outerRingLeftX + 75 || ore.x >= drum.outerRingRightX - 75;
      const inInnerCore = dist <= drum.innerZoneRadius;
      ore.separated =
        (ore.weightClass === "HEAVY" && inOuterRing) ||
        (ore.weightClass === "LIGHT" && inInnerCore);
    }
  } else {
    for (const ore of game.oreNodes) {
      ore.affectedByDrum = false;
    }
  }

  updateOres(deltaSeconds);
}

function getAudioContext() {
  if (!window._kilnAudioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      window._kilnAudioCtx = new AudioCtx();
    }
  }
  if (window._kilnAudioCtx && window._kilnAudioCtx.state === "suspended") {
    window._kilnAudioCtx.resume().catch(() => {});
  }
  return window._kilnAudioCtx || null;
}

function playTone(frequency, duration, type = "sine", volume = 0.08, delay = 0) {
  const audioCtx = getAudioContext();
  if (!audioCtx) return;
  const now = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playCollectSuccess() {
  playTone(587.33, 0.14, "triangle", 0.09, 0);
  playTone(880, 0.22, "triangle", 0.09, 0.08);
}

function playCollectReject() {
  playTone(185, 0.12, "sawtooth", 0.055, 0);
  playTone(135, 0.16, "sawtooth", 0.05, 0.07);
}

function playCollisionClink() {
  if (game.sfxCooldown > 0) return;
  game.sfxCooldown = 0.09;
  playTone(420 + Math.random() * 140, 0.05, "triangle", 0.035, 0);
}

function playWindWhoosh() {
  playTone(190, 0.35, "sine", 0.04, 0);
  playTone(260, 0.45, "sine", 0.03, 0.08);
}

function playCrackActivate() {
  playTone(120, 0.18, "sawtooth", 0.05, 0);
  playTone(92, 0.24, "square", 0.03, 0.05);
}

function playVictoryFanfare() {
  playTone(523.25, 0.16, "triangle", 0.09, 0);
  playTone(659.25, 0.16, "triangle", 0.09, 0.1);
  playTone(783.99, 0.28, "triangle", 0.1, 0.2);
}

function playDefeatTone() {
  playTone(240, 0.2, "sawtooth", 0.06, 0);
  playTone(180, 0.32, "sawtooth", 0.06, 0.14);
}

function addShake(magnitude, duration) {
  game.shakeMag = Math.max(game.shakeMag, magnitude);
  game.shakeTime = Math.max(game.shakeTime, duration);
}

function spawnSparks(x, y, count, color = "#ffd37a") {
  for (let i = 0; i < count; i += 1) {
    if (game.particles.length >= 60) break;
    const angle = Math.random() * Math.PI * 2;
    const speed = 55 + Math.random() * 130;
    game.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 35,
      color,
      size: 2 + Math.random() * 2.5,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
    });
  }
}

function updateEffects(deltaSeconds) {
  if (game.sfxCooldown > 0) game.sfxCooldown = Math.max(0, game.sfxCooldown - deltaSeconds);
  if (game.shakeTime > 0) {
    game.shakeTime = Math.max(0, game.shakeTime - deltaSeconds);
    if (game.shakeTime === 0) game.shakeMag = 0;
  }
  for (let i = game.particles.length - 1; i >= 0; i -= 1) {
    const p = game.particles[i];
    p.life -= deltaSeconds;
    p.x += p.vx * deltaSeconds;
    p.y += p.vy * deltaSeconds;
    p.vy += 220 * deltaSeconds;
    if (p.life <= 0) game.particles.splice(i, 1);
  }
}

function spawnFeedback(text, x, y, color) {
  game.feedbackTexts.push({ text, x, y, color, life: 1.0, maxLife: 1.0 });
}

function updateOres(deltaSeconds) {
  game.collectorFlash.left = Math.max(0, game.collectorFlash.left - deltaSeconds * 2.2);
  game.collectorFlash.right = Math.max(0, game.collectorFlash.right - deltaSeconds * 2.2);
  game.collectorFlash.inner = Math.max(0, game.collectorFlash.inner - deltaSeconds * 2.2);

  for (let i = game.feedbackTexts.length - 1; i >= 0; i -= 1) {
    const item = game.feedbackTexts[i];
    item.life -= deltaSeconds;
    item.y -= 34 * deltaSeconds;
    if (item.life <= 0) {
      game.feedbackTexts.splice(i, 1);
    }
  }

  const active = game.oreNodes.filter((ore) => !ore.collected);

  // Integrate motion and damp velocities
  for (const ore of active) {
    if (ore.rejectCooldown > 0) {
      ore.rejectCooldown = Math.max(0, ore.rejectCooldown - deltaSeconds);
    }
    const damp = Math.exp(-ore.drag * deltaSeconds);
    ore.vx *= damp;
    ore.vy *= damp;
    ore.angularVelocity *= Math.exp(-3.2 * deltaSeconds);

    // Subtle gravity bias pulls heavyweight materials toward the floor
    ore.vy += ore.density * 28 * deltaSeconds;

    // Clamp velocity for physics stability during high-speed drum rotation
    const speed = Math.hypot(ore.vx, ore.vy);
    if (speed > MAX_ORE_SPEED) {
      const scale = MAX_ORE_SPEED / speed;
      ore.vx *= scale;
      ore.vy *= scale;
    }

    ore.x += ore.vx * deltaSeconds;
    ore.y += ore.vy * deltaSeconds;
    ore.angle += ore.angularVelocity * deltaSeconds;

    // Chamber walls & floor/ceiling solid boundaries
    const minX = 54 + ore.radius;
    const maxX = 1226 - ore.radius;
    if (ore.x < minX) {
      ore.x = minX;
      ore.vx = Math.abs(ore.vx) * ore.restitution;
    } else if (ore.x > maxX) {
      ore.x = maxX;
      ore.vx = -Math.abs(ore.vx) * ore.restitution;
    }

    const minY = 486;
    const maxY = 594;
    if (ore.y < minY) {
      ore.y = minY;
      ore.vy = Math.abs(ore.vy) * ore.restitution;
    } else if (ore.y > maxY) {
      ore.y = maxY;
      ore.vy = -Math.abs(ore.vy) * ore.restitution;
    }

    // Solid environmental colliders (centrifuge base, control panel, platforms)
    const oreCenterY = ore.y - 30;
    for (const rect of WORLD_COLLIDERS) {
      // Allow heavy ores to rest on top of the left/right collector ring platforms
      if (rect.id === "left-platform" || rect.id === "right-platform") {
        continue;
      }
      const hit = resolveCircleRect(ore.x, oreCenterY, ore.radius, rect);
      if (hit) {
        ore.x += hit.nx * hit.overlap;
        ore.y += hit.ny * hit.overlap * 0.45;
        const vn = ore.vx * hit.nx + ore.vy * hit.ny;
        if (vn < 0) {
          ore.vx -= (1 + ore.restitution) * vn * hit.nx;
          ore.vy -= (1 + ore.restitution) * vn * hit.ny;
        }
      }
    }

    // Keep tokens outside the solid central drum hub axle (radius 44)
    const hubDx = ore.x - game.drum.centerX;
    const hubDy = (ore.y - 30) - game.drum.centerY;
    const hubDist = Math.hypot(hubDx, hubDy);
    const hubMin = 44 + ore.radius;
    if (hubDist > 0.001 && hubDist < hubMin) {
      const hnx = hubDx / hubDist;
      const hny = hubDy / hubDist;
      ore.x += hnx * (hubMin - hubDist);
      ore.y += hny * (hubMin - hubDist) * 0.45;
    }

    // Player-to-ore tactile push collision
    const pDx = ore.x - game.playerPosition.x;
    const pDy = (ore.y - 30) - (game.playerPosition.y - game.player.jumpOffset);
    const pDist = Math.hypot(pDx, pDy);
    const pMin = 22 + ore.radius;
    if (pDist > 0.001 && pDist < pMin) {
      const pnx = pDx / pDist;
      const pOverlap = pMin - pDist;
      ore.x += pnx * pOverlap * 0.7;
      ore.vx += pnx * (95 / Math.max(0.45, ore.mass));
    }

    // Collector ring detection & registration
    const drum = game.drum;
    const inLeftRing = Math.abs(ore.x - drum.outerRingLeftX) <= 64 && ore.y >= 542;
    const inRightRing = Math.abs(ore.x - drum.outerRingRightX) <= 64 && ore.y >= 542;
    const distToCore = Math.hypot(ore.x - drum.centerX, (ore.y - 30) - drum.centerY);
    const inInnerRing = distToCore <= drum.innerZoneRadius && Math.abs(drum.angularSpeed) > 0.25;

    if (inLeftRing || inRightRing) {
      const side = inLeftRing ? "left" : "right";
      const ringX = inLeftRing ? drum.outerRingLeftX : drum.outerRingRightX;
      if (ore.weightClass === "HEAVY") {
        ore.collected = true;
        game.collectedOres += 1;
        game.score += 150;
        game.collectorFlash[side] = 1;
        game.collectorFlash[`${side}Ok`] = true;
        spawnFeedback(`+${150} ${ore.label}`, ringX, 534, "#74db92");
        spawnSparks(ringX, 560, 10, "#74db92");
        playCollectSuccess();
        if (game.collectedOres >= game.targetOres) {
          completeVictory();
        }
      } else if (!ore.rejectCooldown) {
        ore.rejectCooldown = 0.7;
        ore.vx = inLeftRing ? 140 : -140;
        game.collectorFlash[side] = 1;
        game.collectorFlash[`${side}Ok`] = false;
        spawnFeedback("WRONG RING", ringX, 534, "#f07c6e");
        playCollectReject();
      }
    } else if (inInnerRing) {
      if (ore.weightClass === "LIGHT") {
        ore.collected = true;
        game.collectedOres += 1;
        game.score += 150;
        game.collectorFlash.inner = 1;
        game.collectorFlash.innerOk = true;
        spawnFeedback(`+${150} ${ore.label}`, drum.centerX, drum.centerY - 140, "#74db92");
        playCollectSuccess();
        if (game.collectedOres >= game.targetOres) {
          completeVictory();
        }
      } else if (!ore.rejectCooldown) {
        ore.rejectCooldown = 0.7;
        const pushDir = ore.x >= drum.centerX ? 1 : -1;
        ore.vx = pushDir * 180;
        game.collectorFlash.inner = 1;
        game.collectorFlash.innerOk = false;
        spawnFeedback("HEAVY -> OUTER", drum.centerX, drum.centerY - 140, "#f07c6e");
        playCollectReject();
      }
    }
  }

  // Pairwise circle-circle collision detection and mass-weighted resolution
  for (let i = 0; i < active.length; i += 1) {
    for (let j = i + 1; j < active.length; j += 1) {
      const a = active[i];
      const b = active[j];
      const dx = b.x - a.x;
      const dy = (b.y - 30) - (a.y - 30);
      const dist = Math.hypot(dx, dy);
      const minDist = a.radius + b.radius + 4;

      if (dist > 0.001 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        const totalMass = a.mass + b.mass;
        const aShare = b.mass / totalMass;
        const bShare = a.mass / totalMass;

        a.x -= nx * overlap * aShare;
        a.y -= ny * overlap * aShare * 0.4;
        b.x += nx * overlap * bShare;
        b.y += ny * overlap * bShare * 0.4;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal < 0) {
          const restitution = Math.min(a.restitution, b.restitution);
          const impulse = (-(1 + restitution) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
          a.vx -= (impulse / a.mass) * nx;
          a.vy -= (impulse / a.mass) * ny * 0.4;
          b.vx += (impulse / b.mass) * nx;
          b.vy += (impulse / b.mass) * ny * 0.4;
        }
      }
    }
  }
}

function roundedRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

function drawBackground() {
  const wall = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  wall.addColorStop(0, "#6a4a38");
  wall.addColorStop(0.58, "#463128");
  wall.addColorStop(1, "#291a16");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  ctx.fillStyle = "rgba(34, 20, 15, 0.35)";
  for (let row = 0; row < 10; row += 1) {
    const y = 78 + row * 52;
    const offset = row % 2 === 0 ? 0 : -80;
    ctx.fillRect(0, y, VIEW_WIDTH, 5);
    for (let x = offset; x < VIEW_WIDTH; x += 160) {
      ctx.fillStyle = "rgba(34, 20, 15, 0.48)";
      ctx.fillRect(x + 155, y - 48, 5, 48);
      ctx.fillStyle = "rgba(154, 104, 78, 0.12)";
      ctx.fillRect(x + 8, y - 40, 136, 3);
      ctx.fillStyle = "rgba(34, 20, 15, 0.35)";
    }
  }

  ctx.fillStyle = "#1b1310";
  ctx.fillRect(0, 0, VIEW_WIDTH, 66);
  ctx.fillStyle = "#34241d";
  ctx.fillRect(0, 66, VIEW_WIDTH, 12);
  ctx.fillStyle = "#17100e";
  ctx.fillRect(0, 78, VIEW_WIDTH, 16);

  const topBeam = ctx.createLinearGradient(0, 0, 0, 94);
  topBeam.addColorStop(0, "#8a7968");
  topBeam.addColorStop(0.18, "#4b4038");
  topBeam.addColorStop(1, "#1b1613");
  ctx.fillStyle = topBeam;
  ctx.fillRect(84, 70, 1112, 20);
  ctx.fillStyle = "rgba(210, 190, 160, 0.28)";
  ctx.fillRect(84, 70, 1112, 3);

  ctx.fillStyle = "#201712";
  ctx.fillRect(0, 620, VIEW_WIDTH, 100);

  const floor = ctx.createLinearGradient(0, 620, 0, 720);
  floor.addColorStop(0, "#60473a");
  floor.addColorStop(0.12, "#3b2b23");
  floor.addColorStop(1, "#1d1613");
  ctx.fillStyle = floor;
  ctx.fillRect(0, 620, VIEW_WIDTH, 100);

  ctx.fillStyle = "rgba(15, 10, 8, 0.48)";
  for (let y = 636; y < 720; y += 28) {
    ctx.fillRect(0, y, VIEW_WIDTH, 3);
  }
  for (let x = 40; x < VIEW_WIDTH; x += 128) {
    ctx.fillRect(x, 620, 3, 100);
  }

  ctx.fillStyle = "#17100e";
  ctx.fillRect(24, 78, 30, 542);
  ctx.fillRect(1226, 78, 30, 542);
  ctx.fillStyle = "#786052";
  ctx.fillRect(30, 84, 8, 530);
  ctx.fillRect(1242, 84, 8, 530);

  ctx.fillStyle = "#5d493d";
  ctx.fillRect(54, 584, 174, 22);
  ctx.fillRect(1052, 584, 174, 22);
  ctx.fillStyle = "#2b201b";
  ctx.fillRect(54, 606, 174, 14);
  ctx.fillRect(1052, 606, 174, 14);

  ctx.fillStyle = "#17100e";
  ctx.fillRect(62, 620, 16, 46);
  ctx.fillRect(204, 620, 16, 46);
  ctx.fillRect(1060, 620, 16, 46);
  ctx.fillRect(1202, 620, 16, 46);

  ctx.strokeStyle = "#2a2420";
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(54, 92);
  ctx.lineTo(54, 180);
  ctx.quadraticCurveTo(54, 204, 78, 204);
  ctx.lineTo(215, 204);
  ctx.stroke();
  ctx.strokeStyle = "#81715f";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(54, 88);
  ctx.lineTo(54, 178);
  ctx.quadraticCurveTo(54, 198, 78, 198);
  ctx.lineTo(215, 198);
  ctx.stroke();

  ctx.strokeStyle = "#2a2420";
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.moveTo(1226, 92);
  ctx.lineTo(1226, 164);
  ctx.quadraticCurveTo(1226, 188, 1202, 188);
  ctx.lineTo(1080, 188);
  ctx.stroke();
  ctx.strokeStyle = "#81715f";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(1226, 88);
  ctx.lineTo(1226, 162);
  ctx.quadraticCurveTo(1226, 182, 1202, 182);
  ctx.lineTo(1080, 182);
  ctx.stroke();

  for (const lampX of [220, 1060]) {
    ctx.fillStyle = "#17100e";
    ctx.fillRect(lampX - 3, 70, 6, 34);
    ctx.fillStyle = "#9b8976";
    ctx.beginPath();
    ctx.arc(lampX, 106, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b2521";
    ctx.beginPath();
    ctx.arc(lampX, 106, 11, 0, Math.PI * 2);
    ctx.fill();

    const lampGlow = ctx.createRadialGradient(lampX, 112, 4, lampX, 112, 96);
    lampGlow.addColorStop(0, "rgba(255, 156, 70, 0.20)");
    lampGlow.addColorStop(1, "rgba(255, 115, 40, 0)");
    ctx.fillStyle = lampGlow;
    ctx.beginPath();
    ctx.arc(lampX, 112, 96, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = "#34271f";
  ctx.fillRect(92, 520, 90, 42);
  ctx.fillStyle = "#736052";
  ctx.fillRect(92, 520, 90, 8);
  ctx.fillStyle = "#1e1713";
  ctx.fillRect(102, 528, 70, 34);
  ctx.fillStyle = "#2f2924";
  ctx.beginPath();
  ctx.arc(137, 545, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#7e6d5e";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(137, 533);
  ctx.lineTo(137, 557);
  ctx.moveTo(125, 545);
  ctx.lineTo(149, 545);
  ctx.stroke();

  ctx.fillStyle = "#34271f";
  ctx.fillRect(1098, 520, 90, 42);
  ctx.fillStyle = "#736052";
  ctx.fillRect(1098, 520, 90, 8);
  ctx.fillStyle = "#1e1713";
  ctx.fillRect(1108, 528, 70, 34);
}

function drawKiln() {
  ctx.save();
  ctx.translate(640, 390);

  ctx.fillStyle = "rgba(255, 112, 38, 0.14)";
  ctx.beginPath();
  ctx.ellipse(0, 92, 330, 250, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-410, 230);
  ctx.lineTo(-410, -28);
  ctx.quadraticCurveTo(-410, -210, -230, -210);
  ctx.lineTo(230, -210);
  ctx.quadraticCurveTo(410, -210, 410, -28);
  ctx.lineTo(410, 230);
  ctx.closePath();
  const outer = ctx.createLinearGradient(0, -210, 0, 230);
  outer.addColorStop(0, "#8f725d");
  outer.addColorStop(0.45, "#65493b");
  outer.addColorStop(1, "#3e2c25");
  ctx.fillStyle = outer;
  ctx.fill();

  ctx.lineWidth = 18;
  ctx.strokeStyle = "#251915";
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-350, 206);
  ctx.lineTo(-350, -18);
  ctx.quadraticCurveTo(-350, -160, -210, -160);
  ctx.lineTo(210, -160);
  ctx.quadraticCurveTo(350, -160, 350, -18);
  ctx.lineTo(350, 206);
  ctx.closePath();
  ctx.fillStyle = `rgba(238, 91, 35, ${game.kilnGlow * 0.22})`;
  ctx.fill();

  const glow = ctx.createRadialGradient(0, 50, 20, 0, 50, 290);
  glow.addColorStop(0, `rgba(255, 180, 70, ${game.kilnGlow})`);
  glow.addColorStop(0.42, "rgba(201, 74, 30, 0.82)");
  glow.addColorStop(1, "rgba(76, 32, 23, 0.15)");
  ctx.fillStyle = glow;
  ctx.fill();

  ctx.strokeStyle = "rgba(38, 22, 17, 0.8)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-350, 125);
  ctx.lineTo(350, 125);
  ctx.moveTo(-350, 32);
  ctx.lineTo(350, 32);
  ctx.moveTo(-350, -64);
  ctx.lineTo(350, -64);
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-350, 206);
  ctx.lineTo(-350, -18);
  ctx.quadraticCurveTo(-350, -160, -210, -160);
  ctx.lineTo(210, -160);
  ctx.quadraticCurveTo(350, -160, 350, -18);
  ctx.lineTo(350, 206);
  ctx.closePath();
  ctx.clip();

  ctx.strokeStyle = "rgba(92, 47, 34, 0.42)";
  ctx.lineWidth = 4;
  for (let y = -130; y < 210; y += 46) {
    ctx.beginPath();
    ctx.moveTo(-350, y);
    ctx.lineTo(350, y);
    ctx.stroke();
  }
  for (let row = 0; row < 8; row += 1) {
    const y = -108 + row * 46;
    const offset = row % 2 === 0 ? -52 : 0;
    for (let x = offset - 300; x < 350; x += 104) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 46);
      ctx.stroke();
    }
  }

  ctx.fillStyle = "rgba(255, 180, 72, 0.52)";
  for (let index = 0; index < 18; index += 1) {
    const x = -260 + ((index * 97) % 520);
    const y = 170 - ((index * 53) % 210);
    const pulse = 2 + Math.abs(Math.sin(game.time * 2.4 + index)) * 4;
    ctx.beginPath();
    ctx.arc(x, y, pulse, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = "#312923";
  ctx.fillRect(-320, -176, 640, 18);
  ctx.fillStyle = "#8a7968";
  ctx.fillRect(-320, -176, 640, 5);
  ctx.fillStyle = "#1b1714";
  ctx.fillRect(-278, -220, 556, 44);
  ctx.fillStyle = "#756458";
  ctx.fillRect(-278, -220, 556, 7);
  ctx.fillStyle = "#1d1a17";
  ctx.fillRect(-238, -252, 476, 32);
  ctx.fillStyle = "#8a7968";
  ctx.fillRect(-238, -252, 476, 5);

  ctx.fillStyle = "#c3b39f";
  for (let rivet = -300; rivet <= 300; rivet += 50) {
    ctx.beginPath();
    ctx.arc(rivet, -167, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = "#8a7968";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-410, 30);
  ctx.lineTo(-410, 205);
  ctx.moveTo(410, 30);
  ctx.lineTo(410, 205);
  ctx.stroke();

  ctx.restore();

  ctx.fillStyle = "#1d1512";
  ctx.fillRect(182, 582, 916, 34);
  ctx.fillStyle = "#7a6252";
  ctx.fillRect(182, 582, 916, 8);
}

function drawCentrifuge() {
  // Outer collector rings for HEAVY ores (left and right sides)
  const spinGlow = clamp(Math.abs(game.drum.angularSpeed) / game.drum.maxSpeed, 0, 1);
  const outerRings = [
    { side: "left", x: game.drum.outerRingLeftX },
    { side: "right", x: game.drum.outerRingRightX },
  ];
  for (const ring of outerRings) {
    const flash = game.collectorFlash[ring.side];
    const ok = game.collectorFlash[`${ring.side}Ok`];
    ctx.save();
    ctx.translate(ring.x, 578);
    if (flash > 0) {
      ctx.fillStyle = ok
        ? `rgba(116, 219, 146, ${0.22 + flash * 0.4})`
        : `rgba(240, 124, 110, ${0.22 + flash * 0.4})`;
      ctx.strokeStyle = ok ? "#74db92" : "#f07c6e";
    } else {
      ctx.fillStyle = `rgba(127, 138, 150, ${0.14 + spinGlow * 0.16})`;
      ctx.strokeStyle = `rgba(194, 204, 214, ${0.42 + spinGlow * 0.4})`;
    }
    ctx.lineWidth = flash > 0 ? 4.5 : 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 62, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = flash > 0 ? (ok ? "#a8f0bc" : "#ffb0a6") : "#c2ccd6";
    ctx.font = "700 9px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("HEAVY RING", 0, -24);
    ctx.textAlign = "left";
    ctx.restore();
  }

  // Inner core collector ring flash for LIGHT ores
  if (game.collectorFlash.inner > 0) {
    const ok = game.collectorFlash.innerOk;
    ctx.save();
    ctx.translate(game.drum.centerX, game.drum.centerY);
    ctx.strokeStyle = ok
      ? `rgba(116, 219, 146, ${game.collectorFlash.inner * 0.9})`
      : `rgba(240, 124, 110, ${game.collectorFlash.inner * 0.9})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, game.drum.innerZoneRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Connected multi-node centrifuge assembly (Level 1: 2 nodes, Level 2: 3 nodes)
  if (game.centrifugeNodes.length >= 2) {
    const first = game.centrifugeNodes[0];
    const last = game.centrifugeNodes[game.centrifugeNodes.length - 1];

    // Connecting industrial transfer pipe across all nodes
    ctx.save();
    ctx.fillStyle = "#2b211c";
    ctx.fillRect(first.x, first.y - 16, last.x - first.x, 32);
    ctx.fillStyle = "#8a7562";
    ctx.fillRect(first.x, first.y - 10, last.x - first.x, 7);
    ctx.fillStyle = "#4d3d33";
    ctx.fillRect(first.x, first.y + 4, last.x - first.x, 8);
    ctx.restore();

    for (const node of game.centrifugeNodes) {
      const playerNear = Math.abs(game.playerPosition.x - node.x) <= 120;
      const isComplete = game.collectedOres >= game.targetOres || node.completed;
      const isActive = playerNear || node.activated;

      ctx.save();
      ctx.translate(node.x, node.y + 18);

      ctx.fillStyle = "#201915";
      ctx.fillRect(-(node.radius + 12), 42, (node.radius + 12) * 2, 44);
      ctx.fillStyle = isComplete ? "#67ad76" : isActive ? "#d9a75f" : "#9d8875";
      ctx.fillRect(-(node.radius + 12), 42, (node.radius + 12) * 2, 8);

      ctx.fillStyle = "#b5a697";
      ctx.beginPath();
      ctx.arc(0, -18, node.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isComplete ? "#74db92" : isActive ? "#f4da8a" : "#45372f";
      ctx.lineWidth = isActive || isComplete ? 7 : 6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, -18, node.radius * 0.72, 0, Math.PI * 2);
      ctx.fillStyle = "#4b3a31";
      ctx.fill();
      ctx.strokeStyle = "#d7cbbb";
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.save();
      ctx.translate(0, -18);
      ctx.rotate(game.drum.angle * (node.id % 2 === 0 ? 1 : -1));
      ctx.strokeStyle = "#bcaea1";
      ctx.lineWidth = Math.max(8, node.radius * 0.13);
      ctx.lineCap = "round";
      for (let i = 0; i < 4; i += 1) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(node.radius * 0.52, 0);
        ctx.stroke();
      }
      ctx.restore();

      ctx.fillStyle = "#d9d0c2";
      ctx.beginPath();
      ctx.arc(0, -18, Math.max(18, node.radius * 0.25), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isComplete ? "#67ad76" : isActive ? "#e69a45" : "#b46c3f";
      ctx.beginPath();
      ctx.arc(0, -18, Math.max(10, node.radius * 0.14), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isComplete ? "#a8f0bc" : isActive ? "#f7e3a8" : "#e8d8bf";
      ctx.font = "700 10px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(isComplete ? `${node.label} ✓` : node.label, 0, 68);
      ctx.textAlign = "left";
      ctx.restore();
    }
    return;
  }

  ctx.save();
  ctx.translate(640, 506);

  ctx.fillStyle = "#201915";
  ctx.fillRect(-232, 48, 464, 60);
  ctx.fillStyle = "#9d8875";
  ctx.fillRect(-232, 48, 464, 12);
  ctx.fillStyle = "#4a3a32";
  ctx.fillRect(-198, 60, 396, 48);

  ctx.fillStyle = "#b5a697";
  ctx.beginPath();
  ctx.arc(0, -18, 122, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#45372f";
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -18, 92, 0, Math.PI * 2);
  ctx.fillStyle = "#4b3a31";
  ctx.fill();
  ctx.strokeStyle = "#d7cbbb";
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.save();
  ctx.translate(0, -18);
  ctx.rotate(game.drum.angle);
  ctx.strokeStyle = "#bcaea1";
  ctx.lineWidth = 16;
  ctx.lineCap = "round";
  for (let index = 0; index < 4; index += 1) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(66, 0);
    ctx.stroke();
  }
  ctx.restore();

  if (game.drum.direction !== 0) {
    const dir = game.drum.direction;
    const speedRatio = clamp(Math.abs(game.drum.angularSpeed) / game.drum.maxSpeed, 0, 1);
    ctx.save();
    ctx.translate(0, -18);
    ctx.strokeStyle = `rgba(255, 198, 108, ${0.28 + speedRatio * 0.55})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    const arcStart = game.drum.angle;
    const arcEnd = arcStart + dir * (0.5 + speedRatio * 1.4);
    ctx.arc(0, 0, 136, Math.min(arcStart, arcEnd), Math.max(arcStart, arcEnd));
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = "#d9d0c2";
  ctx.beginPath();
  ctx.arc(0, -18, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#b46c3f";
  ctx.beginPath();
  ctx.arc(0, -18, 20, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  if (
    game.pointer.hoverTarget === "drum" &&
    game.state === GameState.PLAYING
  ) {
    ctx.save();
    ctx.translate(640, 488);
    ctx.strokeStyle = "rgba(255, 210, 124, 0.92)";
    ctx.lineWidth = 5;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, 132, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(844, 548);
  ctx.fillStyle = "#211714";
  ctx.fillRect(-28, -18, 56, 58);
  ctx.fillStyle = "#9b8977";
  ctx.fillRect(-24, -14, 48, 50);
  ctx.fillStyle = game.centrifuge.activated ? "#67ad76" : "#cf7a45";
  ctx.beginPath();
  ctx.arc(0, 4, 10, 0, Math.PI * 2);
  ctx.fill();
  if (
    game.pointer.hoverTarget === "centrifuge" &&
    game.state === GameState.PLAYING
  ) {
    ctx.strokeStyle = "#f4da8a";
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(-31, -21, 62, 64);
  }
  ctx.fillStyle = "#d7cbbb";
  ctx.font = "700 9px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("CONTROL", 0, 30);
  ctx.textAlign = "left";
  ctx.restore();
}

function drawPottery() {
  const pieces = [
    { x: 285, y: 575, width: 74, height: 45, color: "#b86f45" },
    { x: 376, y: 591, width: 58, height: 34, color: "#d19a68" },
    { x: 865, y: 584, width: 66, height: 40, color: "#8f5038" },
    { x: 948, y: 570, width: 82, height: 51, color: "#bd8053" },
  ];

  for (const piece of pieces) {
    ctx.fillStyle = "#33241e";
    ctx.beginPath();
    ctx.ellipse(piece.x, piece.y + piece.height / 2, piece.width / 2 + 5, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = piece.color;
    ctx.beginPath();
    ctx.moveTo(piece.x - piece.width / 2, piece.y - piece.height / 2);
    ctx.quadraticCurveTo(piece.x - piece.width * 0.42, piece.y + piece.height / 2, piece.x, piece.y + piece.height / 2);
    ctx.quadraticCurveTo(piece.x + piece.width * 0.42, piece.y + piece.height / 2, piece.x + piece.width / 2, piece.y - piece.height / 2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 220, 170, 0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(piece.x - piece.width * 0.38, piece.y - piece.height * 0.28);
    ctx.quadraticCurveTo(piece.x, piece.y - piece.height * 0.1, piece.x + piece.width * 0.38, piece.y - piece.height * 0.28);
    ctx.stroke();
  }
}

function drawWorkshopDetails() {
  ctx.fillStyle = "#251b16";
  ctx.fillRect(88, 232, 112, 12);
  ctx.fillRect(1080, 232, 112, 12);
  ctx.fillStyle = "#5d4d40";
  ctx.fillRect(88, 232, 112, 4);
  ctx.fillRect(1080, 232, 112, 4);

  const shelves = [
    { x: 98, y: 244 },
    { x: 1090, y: 244 },
  ];

  for (const shelf of shelves) {
    ctx.fillStyle = "#1b1512";
    ctx.fillRect(shelf.x, shelf.y, 8, 330);
    ctx.fillRect(shelf.x + 84, shelf.y, 8, 330);

    ctx.fillStyle = "#5e4b3d";
    ctx.fillRect(shelf.x - 8, shelf.y + 88, 108, 10);
    ctx.fillRect(shelf.x - 8, shelf.y + 176, 108, 10);

    ctx.fillStyle = "#8e5537";
    ctx.beginPath();
    ctx.moveTo(shelf.x + 12, shelf.y + 70);
    ctx.lineTo(shelf.x + 16, shelf.y + 38);
    ctx.quadraticCurveTo(shelf.x + 50, shelf.y + 24, shelf.x + 84, shelf.y + 38);
    ctx.lineTo(shelf.x + 88, shelf.y + 70);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(236, 190, 130, 0.28)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#b18a62";
    ctx.fillRect(shelf.x + 20, shelf.y + 126, 16, 38);
    ctx.fillRect(shelf.x + 46, shelf.y + 118, 24, 46);
    ctx.fillStyle = "#c7a47d";
    ctx.fillRect(shelf.x + 24, shelf.y + 126, 8, 5);
    ctx.fillRect(shelf.x + 50, shelf.y + 118, 16, 5);
  }

  ctx.strokeStyle = "#2b2521";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(270, 78);
  ctx.lineTo(270, 174);
  ctx.moveTo(1010, 78);
  ctx.lineTo(1010, 174);
  ctx.stroke();

  for (const x of [270, 1010]) {
    ctx.fillStyle = "#786858";
    ctx.beginPath();
    ctx.arc(x, 174, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#b8784c";
    ctx.beginPath();
    ctx.moveTo(x - 12, 174);
    ctx.quadraticCurveTo(x - 18, 208, x, 216);
    ctx.quadraticCurveTo(x + 18, 208, x + 12, 174);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = "#4e4035";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(430, 78);
  ctx.lineTo(430, 112);
  ctx.moveTo(850, 78);
  ctx.lineTo(850, 112);
  ctx.stroke();

  ctx.fillStyle = "#a86f43";
  ctx.fillRect(410, 112, 40, 8);
  ctx.fillRect(830, 112, 40, 8);
  ctx.fillStyle = "#d0b18a";
  ctx.beginPath();
  ctx.arc(430, 132, 18, 0, Math.PI * 2);
  ctx.arc(850, 132, 18, 0, Math.PI * 2);
  ctx.fill();
}

function drawOreShape(context, ore) {
  const r = ore.radius;
  context.beginPath();
  if (ore.shape === "shard") {
    context.moveTo(0, -r * 1.15);
    context.lineTo(r * 0.72, -r * 0.15);
    context.lineTo(r * 0.28, r * 0.95);
    context.lineTo(-r * 0.65, r * 0.35);
    context.lineTo(-r * 0.55, -r * 0.55);
  } else if (ore.shape === "pebble") {
    context.ellipse(0, 0, r * 0.95, r * 0.76, 0, 0, Math.PI * 2);
  } else if (ore.shape === "crystal") {
    context.moveTo(0, -r * 1.1);
    context.lineTo(r * 0.85, -r * 0.35);
    context.lineTo(r * 0.62, r * 0.85);
    context.lineTo(-r * 0.62, r * 0.85);
    context.lineTo(-r * 0.85, -r * 0.35);
  } else if (ore.shape === "hex") {
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
  } else {
    context.moveTo(-r * 0.85, r * 0.45);
    context.lineTo(-r * 0.65, -r * 0.65);
    context.lineTo(r * 0.15, -r * 0.92);
    context.lineTo(r * 0.9, -r * 0.25);
    context.lineTo(r * 0.78, r * 0.68);
    context.lineTo(-r * 0.18, r * 0.88);
  }
  context.closePath();
}

function drawOresAndPlayer() {
  if (game.state === GameState.TITLE || game.state === GameState.LEVEL_SELECTION) {
    return;
  }

  for (const ore of game.oreNodes) {
    if (ore.collected) {
      continue;
    }

    ctx.save();
    ctx.translate(ore.x, ore.y - 30);
    ctx.fillStyle = "#201712";
    ctx.beginPath();
    ctx.ellipse(0, ore.radius + 3, ore.radius + 2, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(ore.angle);
    ctx.fillStyle = ore.color;
    drawOreShape(ctx, ore);
    ctx.fill();
    ctx.strokeStyle = ore.strokeColor;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Compact visual identification badge (type + density)
    ctx.fillStyle = ore.weightClass === "LIGHT" ? "rgba(232, 216, 166, 0.92)" : "rgba(38, 30, 26, 0.9)";
    roundedRect(ctx, -20, -ore.radius - 20, 40, 14, 4);
    ctx.fill();
    ctx.fillStyle = ore.weightClass === "LIGHT" ? "#261c14" : "#f0d7b8";
    ctx.font = "700 8px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${ore.label} ${ore.density.toFixed(1)}`, 0, -ore.radius - 10);
    ctx.textAlign = "left";

    if (ore.separated) {
      ctx.strokeStyle = "rgba(116, 219, 146, 0.92)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, ore.radius + 9, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ore.affectedByDrum) {
      ctx.strokeStyle = "rgba(255, 178, 86, 0.72)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, ore.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (
      game.pointer.hoverTarget === "ore" &&
      Math.hypot(
        game.pointer.x - ore.x,
        game.pointer.y - (ore.y - 30),
      ) <= 34
    ) {
      ctx.strokeStyle = "rgba(255, 224, 150, 0.95)";
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, ore.radius + 11, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (game.state === GameState.PLAYING || game.state === GameState.PAUSED) {
    ctx.save();
    ctx.translate(game.playerPosition.x, game.playerPosition.y - game.player.jumpOffset);

    const walking = game.player.animationState === "walk";
    const collecting = game.player.animationState === "collect";
    const interacting = game.player.animationState === "interact";
    const legSwing = walking ? Math.sin(game.player.animationTime * 12) * 5 : 0;
    const armReach = collecting || interacting ? -10 : 0;

    ctx.fillStyle = "#2b1c17";
    ctx.beginPath();
    ctx.ellipse(0, 18, 22, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.scale(game.player.direction, 1);

    ctx.fillStyle = "#5a3d31";
    ctx.fillRect(-10, 21 + legSwing, 8, 13);
    ctx.fillRect(3, 21 - legSwing, 8, 13);
    ctx.fillStyle = "#211714";
    ctx.fillRect(-13, 31 + legSwing, 12, 5);
    ctx.fillRect(2, 31 - legSwing, 12, 5);

    ctx.fillStyle = "#a86f43";
    ctx.fillRect(-11, -2, 22, 28);
    ctx.fillStyle = "#d8c5a1";
    ctx.fillRect(-14, -2, 28, 7);
    ctx.fillStyle = "#704936";
    ctx.fillRect(-9, 9, 18, 17);
    ctx.fillStyle = "#d8c5a1";
    ctx.fillRect(-7, 12, 14, 3);
    ctx.fillRect(-7, 21, 14, 3);
    ctx.fillStyle = "#b7794a";
    ctx.beginPath();
    ctx.moveTo(-6, 26);
    ctx.lineTo(-2, 34);
    ctx.lineTo(3, 34);
    ctx.lineTo(6, 26);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#d1c1a7";
    ctx.beginPath();
    ctx.arc(0, -15, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#4a3428";
    ctx.beginPath();
    ctx.arc(0, -18, 13, Math.PI, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#d39a52";
    ctx.beginPath();
    ctx.arc(0, -25, 15, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f0c98a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-17, -25);
    ctx.lineTo(17, -25);
    ctx.stroke();

    ctx.strokeStyle = "#d1c1a7";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-14, 3);
    ctx.lineTo(-21, 16 + armReach);
    ctx.moveTo(14, 3);
    ctx.lineTo(21, 16 - armReach);
    ctx.stroke();

    ctx.restore();

    if (game.player.carriedOre) {
      ctx.fillStyle = "#d7a04b";
      ctx.beginPath();
      ctx.moveTo(-5 + game.player.direction * 23, -2);
      ctx.lineTo(2 + game.player.direction * 23, -12);
      ctx.lineTo(10 + game.player.direction * 23, -2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#f4da8a";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.restore();

    const target = getInteractionTarget();
    if (game.state === GameState.PLAYING && target) {
      const label = target === "ore"
        ? "E / SPACE  COLLECT ORE"
        : game.collectedOres >= game.targetOres
          ? "E / SPACE  ACTIVATE CENTRIFUGE"
          : `E / SPACE  NEED ${game.targetOres - game.collectedOres} MORE ORE`;
      ctx.fillStyle = "rgba(20, 14, 12, 0.88)";
      roundedRect(ctx, 460, 672, 360, 34, 6);
      ctx.fill();
      ctx.fillStyle = "#f1dfc1";
      ctx.font = "700 16px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, 640, 695);
      ctx.textAlign = "left";
    }
    return;
  }

  /*
    ctx.fillStyle = "#d1c1a7";
    ctx.beginPath();
    ctx.arc(0, -12, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#7c9b85";
    ctx.fillRect(-10, 0, 20, 24);
    ctx.fillStyle = "#5d4538";
    ctx.fillRect(-12, 24, 8, 10);
    ctx.fillRect(4, 24, 8, 10);
    ctx.restore();
  */
  }
}

function drawPanel(title, subtitle, lines) {
  ctx.fillStyle = "rgba(12, 8, 7, 0.82)";
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  ctx.fillStyle = "#241914";
  roundedRect(ctx, 390, 175, 500, 370, 16);
  ctx.fill();
  ctx.strokeStyle = "#9b765c";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#f1dfc1";
  ctx.font = "700 48px Georgia, serif";
  ctx.fillText(title, 640, 250);

  ctx.fillStyle = "#c9a47e";
  ctx.font = "600 18px Arial, sans-serif";
  ctx.fillText(subtitle, 640, 290);

  ctx.fillStyle = "#ead8bc";
  ctx.font = "20px Arial, sans-serif";
  lines.forEach((line, index) => {
    ctx.fillText(line, 640, 350 + index * 38);
  });
  ctx.textAlign = "left";
}

function drawStateScreen() {
  if (game.state === GameState.TITLE) {
    drawPanel(
      "G0711",
      "CERAMIC CENTRIFUGE",
      ["Press ENTER to select a level"],
    );
  } else if (game.state === GameState.LEVEL_SELECTION) {
    drawPanel(
      "KILN CHAMBERS",
      "SELECT A LEVEL",
      [
        "1  -  Clay Intake",
        "2  -  Firing Chamber",
        "3  -  Glaze Mastery",
        "Press 1, 2, or 3",
      ],
    );
  } else if (game.state === GameState.PAUSED) {
    drawPanel("PAUSED", "KILN OPERATIONS SUSPENDED", [
      "P / ESC - Resume",
      "R - Restart level",
      "L - Level selection",
    ]);
  } else if (game.state === GameState.VICTORY) {
    drawPanel("VICTORY", "ALL ORES SEPARATED", [
      `Level: ${LEVELS[game.currentLevel].name}`,
      `Time Left: ${Math.ceil(game.remainingTime)}s  |  Score: ${game.score}`,
      "R - Restart  |  L - Level selection",
    ]);
  } else if (game.state === GameState.DEFEAT) {
    drawPanel("DEFEAT", game.defeatReason || "TIME EXPIRED", [
      `Separated: ${game.collectedOres} / ${game.targetOres}`,
      `Score: ${game.score}`,
      "R - Restart  |  L - Level selection",
    ]);
  }
}

function drawHud() {
  if (game.state === GameState.TITLE || game.state === GameState.LEVEL_SELECTION) {
    return;
  }

  ctx.fillStyle = "rgba(22, 15, 12, 0.84)";
  roundedRect(ctx, 34, 26, 264, 44, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(176, 134, 96, 0.6)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#f1dfc1";
  ctx.font = "700 18px Georgia, serif";
  ctx.fillText("G0711  |  CERAMIC CENTRIFUGE", 50, 54);

  // Top-right progress panel with bar
  ctx.fillStyle = "rgba(22, 15, 12, 0.84)";
  roundedRect(ctx, 976, 26, 270, 56, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(176, 134, 96, 0.6)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#e8c391";
  ctx.font = "700 15px Arial, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(
    `LEVEL ${game.currentLevel + 1}  •  ${game.collectedOres}/${game.targetOres} SEPARATED`,
    1228,
    49,
  );
  ctx.textAlign = "left";
  const progress = game.targetOres > 0 ? clamp(game.collectedOres / game.targetOres, 0, 1) : 0;
  ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
  roundedRect(ctx, 994, 60, 234, 10, 5);
  ctx.fill();
  ctx.fillStyle = progress >= 1 ? "#74db92" : "#e39c52";
  if (progress > 0) {
    roundedRect(ctx, 994, 60, Math.max(10, 234 * progress), 10, 5);
    ctx.fill();
  }

  // Left stats panel: Score, Time (warns red <= 15s), Drum
  ctx.fillStyle = "rgba(22, 15, 12, 0.84)";
  roundedRect(ctx, 34, 82, 236, 98, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(176, 134, 96, 0.5)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#f1dfc1";
  ctx.font = "700 16px Arial, sans-serif";
  ctx.fillText(`SCORE  ${game.score}`, 50, 112);
  ctx.fillStyle = game.remainingTime <= 15 ? "#ff8b78" : "#f1dfc1";
  ctx.fillText(`TIME   ${Math.ceil(game.remainingTime)}s`, 50, 138);
  const drumDirLabel = game.drum.direction > 0 ? "CW" : game.drum.direction < 0 ? "CCW" : "IDLE";
  ctx.fillStyle = "#d9b58a";
  ctx.font = "600 14px Arial, sans-serif";
  ctx.fillText(`DRUM   ${drumDirLabel}  ${Math.abs(game.drum.angularSpeed).toFixed(2)} rad/s`, 50, 164);

  // Right node status panel
  if (game.centrifugeNodes.length > 0) {
    ctx.fillStyle = "rgba(22, 15, 12, 0.84)";
    roundedRect(ctx, 1020, 94, 226, 44, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(176, 134, 96, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#c9a47e";
    ctx.font = "700 11px Arial, sans-serif";
    ctx.fillText("NODES", 1034, 120);
    game.centrifugeNodes.forEach((node, idx) => {
      const pillX = 1084 + idx * 52;
      const done = game.collectedOres >= game.targetOres || node.completed;
      const near = Math.abs(game.playerPosition.x - node.x) <= 120;
      ctx.fillStyle = done ? "#3b7d4c" : near ? "#c9853b" : "#4a382e";
      roundedRect(ctx, pillX, 104, 44, 24, 5);
      ctx.fill();
      ctx.fillStyle = done ? "#c8f7d4" : near ? "#fff3d6" : "#d7c5b2";
      ctx.font = "700 11px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(node.label.replace("NODE ", ""), pillX + 22, 120);
      ctx.textAlign = "left";
    });
  }

  // Active hazard warning badge (thermal cracks)
  const crackActive = game.thermalCracks.enabled && game.thermalCracks.cracks.some((c) => c.phase === "active");
  const crackWarn = game.thermalCracks.enabled && game.thermalCracks.cracks.some((c) => c.phase === "warning");
  if (crackActive || crackWarn) {
    ctx.fillStyle = crackActive ? "rgba(140, 38, 18, 0.88)" : "rgba(110, 62, 18, 0.86)";
    roundedRect(ctx, 515, 26, 250, 32, 7);
    ctx.fill();
    ctx.strokeStyle = crackActive ? "#ff926b" : "#ffd27a";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fff2e2";
    ctx.font = "700 13px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(crackActive ? "HAZARD: ACTIVE THERMAL CRACKS" : "WARNING: FLOOR HEATING", 640, 47);
    ctx.textAlign = "left";
  }
}

function render() {
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.save();
  if (game.shakeTime > 0 && game.shakeMag > 0) {
    const sx = (Math.random() - 0.5) * 2 * game.shakeMag;
    const sy = (Math.random() - 0.5) * 2 * game.shakeMag;
    ctx.translate(sx, sy);
  }
  drawBackground();
  drawKiln();
  drawThermalCracks();
  drawWorkshopDetails();
  drawPottery();
  drawCentrifuge();
  drawOresAndPlayer();
  drawWind();

  // Lightweight sparks & glowing particles
  for (const p of game.particles) {
    ctx.save();
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Floating collector feedback texts
  for (const item of game.feedbackTexts) {
    ctx.save();
    ctx.globalAlpha = clamp(item.life / item.maxLife, 0, 1);
    ctx.font = "700 16px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#160f0c";
    ctx.fillText(item.text, item.x + 1, item.y + 1);
    ctx.fillStyle = item.color;
    ctx.fillText(item.text, item.x, item.y);
    ctx.restore();
  }

  ctx.restore();
  drawHud();
  drawTutorial();
  drawStateScreen();
}

function animationLoop(timestamp) {
  if (!game.lastTimestamp) {
    game.lastTimestamp = timestamp;
  }

  const deltaSeconds = clamp((timestamp - game.lastTimestamp) / 1000, 0, 0.05);
  game.lastTimestamp = timestamp;

  if (game.running) {
    update(deltaSeconds);
  }

  render();
  window.requestAnimationFrame(animationLoop);
}

window.addEventListener("resize", resizeCanvas);
window.addEventListener("keydown", (event) => {
  if (
    ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "KeyE", "KeyQ", "KeyF"].includes(event.code)
  ) {
    event.preventDefault();
  }

  game.keys.add(event.code);

  if (game.state === GameState.TITLE) {
    if (event.code === "Enter") {
      setGameState(GameState.LEVEL_SELECTION);
    }
    return;
  }

  if ((event.code === "ArrowUp" || event.code === "KeyW") && !event.repeat) {
    jump();
  }

  if (game.state === GameState.LEVEL_SELECTION) {
    const levelByKey = {
      Digit1: 0,
      Digit2: 1,
      Digit3: 2,
      Numpad1: 0,
      Numpad2: 1,
      Numpad3: 2,
    };

    if (levelByKey[event.code] !== undefined) {
      startLevel(levelByKey[event.code]);
    }
    return;
  }

  if (game.state === GameState.PLAYING) {
    if (event.code === "Escape" || event.code === "KeyP") {
      setGameState(GameState.PAUSED);
    } else if (event.code === "KeyE" || event.code === "Space") {
      interact();
    }
    return;
  }

  if (game.state === GameState.PAUSED) {
    if (event.code === "Escape" || event.code === "KeyP") {
      setGameState(GameState.PLAYING);
    } else if (event.code === "KeyR") {
      restartLevel();
    } else if (event.code === "KeyL") {
      returnToLevelSelection();
    }
    return;
  }

  if (game.state === GameState.VICTORY || game.state === GameState.DEFEAT) {
    if (event.code === "KeyR") {
      restartLevel();
    } else if (event.code === "KeyL" || event.code === "Escape") {
      returnToLevelSelection();
    }
  }
});

window.addEventListener("keyup", (event) => {
  game.keys.delete(event.code);
});

function getCanvasPointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW_WIDTH,
    y: ((event.clientY - rect.top) / rect.height) * VIEW_HEIGHT,
  };
}

function getPointerTarget(x, y) {
  if (game.state !== GameState.PLAYING) {
    return null;
  }

  for (const ore of game.oreNodes) {
    if (!ore.collected && Math.hypot(x - ore.x, y - (ore.y - 30)) <= 34) {
      return { type: "ore", ore };
    }
  }

  if (Math.hypot(x - 640, y - 488) <= 122) {
    return { type: "drum" };
  }

  if (x >= 816 && x <= 872 && y >= 530 && y <= 606) {
    return { type: "centrifuge" };
  }

  return null;
}

canvas.addEventListener("pointermove", (event) => {
  const position = getCanvasPointerPosition(event);
  game.pointer.x = position.x;
  game.pointer.y = position.y;
  game.pointer.inside = true;

  if (game.drum.dragging && game.state === GameState.PLAYING) {
    const angle = Math.atan2(position.y - game.drum.centerY, position.x - game.drum.centerX);
    const delta = normalizeAngleDelta(angle - game.drum.lastPointerAngle);
    game.drum.angle += delta;
    game.drum.angularSpeed = clamp(delta * 42, -game.drum.maxSpeed, game.drum.maxSpeed);
    game.drum.direction = Math.abs(game.drum.angularSpeed) > 0.02 ? Math.sign(game.drum.angularSpeed) : 0;
    game.drum.lastPointerAngle = angle;
    canvas.style.cursor = "grabbing";
    return;
  }

  const target = getPointerTarget(position.x, position.y);
  game.pointer.hoverTarget = target ? target.type : null;
  canvas.style.cursor = target ? "pointer" : "default";
});

canvas.addEventListener("pointerup", () => {
  game.drum.dragging = false;
});

canvas.addEventListener("pointercancel", () => {
  game.drum.dragging = false;
});

canvas.addEventListener("wheel", (event) => {
  if (game.state !== GameState.PLAYING) {
    return;
  }
  const position = getCanvasPointerPosition(event);
  if (Math.hypot(position.x - game.drum.centerX, position.y - game.drum.centerY) <= game.drum.radius + 20) {
    event.preventDefault();
    const impulse = Math.sign(event.deltaY) * 0.65;
    game.drum.angularSpeed = clamp(
      game.drum.angularSpeed + impulse,
      -game.drum.maxSpeed,
      game.drum.maxSpeed,
    );
  }
}, { passive: false });

canvas.addEventListener("pointerleave", () => {
  game.pointer.inside = false;
  game.pointer.hoverTarget = null;
  game.drum.dragging = false;
  canvas.style.cursor = "default";
});

canvas.addEventListener("pointerdown", (event) => {
  const position = getCanvasPointerPosition(event);
  game.pointer.x = position.x;
  game.pointer.y = position.y;

  if (game.state === GameState.TITLE) {
    setGameState(GameState.LEVEL_SELECTION);
    return;
  }

  if (game.state === GameState.LEVEL_SELECTION) {
    if (position.x >= 390 && position.x <= 890 && position.y >= 320 && position.y <= 490) {
      const row = Math.floor((position.y - 320) / 38);
      if (row >= 0 && row < 3) {
        startLevel(row);
      }
    }
    return;
  }

  if (game.state === GameState.PLAYING) {
    const target = getPointerTarget(position.x, position.y);
    if (target?.type === "ore") {
      const dx = target.ore.x - game.playerPosition.x;
      const dy = target.ore.y - game.playerPosition.y;
      if (Math.hypot(dx, dy) <= 110) {
        target.ore.collected = true;
        game.collectedOres += 1;
        game.score += 100;
        game.player.carriedOre = true;
        game.player.animationState = "collect";
        game.player.animationTime = 0.35;
        if (game.collectedOres >= game.targetOres) {
          completeVictory();
        }
      } else {
        game.player.animationState = "interact";
        game.player.animationTime = 0.25;
      }
      return;
    }

    if (target?.type === "drum") {
      game.drum.dragging = true;
      game.drum.lastPointerAngle = Math.atan2(
        position.y - game.drum.centerY,
        position.x - game.drum.centerX,
      );
      canvas.style.cursor = "grabbing";
      return;
    }

    if (target?.type === "centrifuge") {
      if (game.collectedOres >= game.targetOres) {
        game.centrifuge.activated = true;
        game.centrifuge.state = "complete";
        completeVictory();
      } else {
        game.centrifuge.activated = true;
        game.centrifuge.state = "waiting";
        game.player.animationState = "interact";
        game.player.animationTime = 0.45;
      }
    }
    return;
  }

  if (game.state === GameState.PAUSED) {
    if (position.x >= 390 && position.x <= 890 && position.y >= 390 && position.y <= 430) {
      setGameState(GameState.PLAYING);
    } else if (position.x >= 390 && position.x <= 890 && position.y >= 428 && position.y <= 468) {
      restartLevel();
    } else if (position.x >= 390 && position.x <= 890 && position.y >= 466 && position.y <= 506) {
      returnToLevelSelection();
    }
  }

  if (game.state === GameState.VICTORY || game.state === GameState.DEFEAT) {
    if (position.x >= 390 && position.x <= 890 && position.y >= 390 && position.y <= 430) {
      restartLevel();
    } else if (position.x >= 390 && position.x <= 890 && position.y >= 428 && position.y <= 468) {
      returnToLevelSelection();
    }
  }
});

resizeCanvas();
window.requestAnimationFrame(animationLoop);
