// 全壘打大賽 3D · Home Run Derby — Main Client
// Built natively for OpenGame with vendored Three.js, VisualKit, VfxKit, GameFeel.

import * as THREE from './vendor/three.module.min.js';
import { createVfxDirector, VfxPreset, TrailRibbon } from './vendor/VfxKit.js';
import { FeedbackController } from './vendor/GameFeel.js';
import { buildStadium, wallDistanceAtAngle } from './stadium.js';
import { StadiumAudio } from './audio.js';

const PITCH_TYPES = [
  { id: 'fastball', name: '四縫線直球', speedKmh: [150, 162], drop: 0.16, curveX: 0.0 },
  { id: 'curve',    name: '大幅度曲球', speedKmh: [122, 132], drop: 0.68, curveX: 0.24 },
  { id: 'slider',   name: '犀利滑球',   speedKmh: [135, 146], drop: 0.34, curveX: 0.46 },
  { id: 'changeup', name: '變速球',     speedKmh: [126, 136], drop: 0.48, curveX: -0.16 },
  { id: 'splitter', name: '快速指叉球', speedKmh: [140, 149], drop: 0.72, curveX: 0.06 },
];

const DEFAULT_TUNING = {
  pitchSpeedScale: 1.0,
  sweetSpotWindowMs: 115,
  powerBoost: 1.05,
  aimAssist: 0.45,
  cameraFollow: true,
};

const tuning = { ...DEFAULT_TUNING };
fetch('./tuning.json')
  .then((r) => (r.ok ? r.json() : null))
  .then((cfg) => {
    if (cfg && Array.isArray(cfg.params)) {
      for (const p of cfg.params) {
        if (p.id in tuning && p.value !== undefined) tuning[p.id] = p.value;
      }
    }
  })
  .catch(() => {});

// DOM Elements
const canvas = document.getElementById('game');
const elHr = document.getElementById('hud-hr');
const elScore = document.getElementById('hud-score');
const elBalls = document.getElementById('hud-balls');
const elCombo = document.getElementById('hud-combo');
const elComboWrap = document.getElementById('hud-combo-wrap');
const elBest = document.getElementById('hud-best');
const elMute = document.getElementById('mute');
const elRadar = document.getElementById('radar-panel');
const elRadarType = document.getElementById('radar-type');
const elRadarSpeed = document.getElementById('radar-speed');
const elCallout = document.getElementById('callout');
const elCalloutMain = document.getElementById('callout-main');
const elCalloutSub = document.getElementById('callout-sub');
const elHint = document.getElementById('controls-hint');
const elCard = document.getElementById('card');
const elCardBadge = document.getElementById('card-badge');
const elCardTitle = document.getElementById('card-title');
const elCardSub = document.getElementById('card-sub');
const elResultGrid = document.getElementById('result-grid');
const elResHr = document.getElementById('res-hr');
const elResScore = document.getElementById('res-score');
const elResBest = document.getElementById('res-best');
const elResRank = document.getElementById('res-rank');
const elStart = document.getElementById('start');
const elModeDerby = document.getElementById('mode-derby');
const elModePractice = document.getElementById('mode-practice');
const elCharGundam = document.getElementById('char-gundam');
const elCharKid = document.getElementById('char-kid');
const elHudCharBtn = document.getElementById('hud-char-btn');

// Renderer & Scene
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 420);
const BASE_CAM_POS = new THREE.Vector3(0.28, 1.98, 5.15);
const BASE_CAM_LOOK = new THREE.Vector3(0, 1.12, -18.44);
camera.position.copy(BASE_CAM_POS);
camera.lookAt(BASE_CAM_LOOK);

// Stadium, VFX, Audio, Feedback
const stadium = buildStadium(scene);
const audio = new StadiumAudio();
const feedback = new FeedbackController();

const vfx = createVfxDirector({
  presets: {
    sparks: VfxPreset.BULLET_IMPACT,
    burst: VfxPreset.MELEE_IMPACT,
    dust: VfxPreset.IMPACT_DUST,
    ring: VfxPreset.SHOCK_RING,
  },
});
scene.add(vfx.container);

const ballTrail = new TrailRibbon({ segments: 24, width: 0.22, color: 0xfde047 });
scene.add(ballTrail.object3D);

// Game State
const state = {
  phase: 'title', // 'title' | 'playing' | 'ended'
  result: null,   // null | 'win' | 'loss'
  mode: 'derby',  // 'derby' (10 balls) | 'practice' (endless)
  subState: 'idle', // 'idle' | 'windup' | 'pitching' | 'ball_in_flight' | 'result_pause'
  score: 0,
  homeRuns: 0,
  ballsLeft: 10,
  totalPitches: 0,
  combo: 0,
  maxDistance: 0,
  aimX: 0, // [-0.36, 0.36]
  aimY: 0, // [-0.36, 0.36]
  keys: new Set(),
  tick: 0,
  fps: 60,
  hitStopTimer: 0,
  calloutTimer: 0,
  fireworksTimer: 0,
  crowdCheerTimer: 0,

  // Active pitch
  pitch: null,
  // Active batted ball
  batted: null,
  // Swing animation
  swingTimer: 0,
  swingActive: false,
  swingSwungThisPitch: false,
  stateTimer: 0,

  // Camera interpolation
  camPos: BASE_CAM_POS.clone(),
  camLook: BASE_CAM_LOOK.clone(),
};

function updateHud() {
  elHr.textContent = String(state.homeRuns);
  elScore.textContent = state.score.toLocaleString('en-US');
  elBalls.textContent = state.mode === 'practice' ? '∞' : String(state.ballsLeft);
  const mult = Math.min(5, 1 + state.combo);
  elCombo.textContent = `x${mult}`;
  elComboWrap.classList.toggle('fever', state.combo >= 2);
  elBest.textContent = `${Math.round(state.maxDistance)}m`;
}

function showCallout(main, sub, variant = 'hr', duration = 1.9) {
  elCalloutMain.textContent = main;
  elCalloutSub.textContent = sub;
  elCallout.className = `callout callout-${variant}`;
  // Restart pop animation cleanly
  void elCallout.offsetWidth;
  state.calloutTimer = duration;
}

function setMode(mode) {
  state.mode = mode === 'practice' ? 'practice' : 'derby';
  elModeDerby.classList.toggle('active', state.mode === 'derby');
  elModePractice.classList.toggle('active', state.mode === 'practice');
}

function setCharacter(charKey) {
  const key = charKey === 'kid' ? 'kid' : 'gundam';
  state.character = key;
  stadium.batter.setCharacter(key);
  elCharGundam.classList.toggle('active', key === 'gundam');
  elCharKid.classList.toggle('active', key === 'kid');
  elHudCharBtn.textContent = key === 'gundam' ? '🤖 鋼彈' : '👦 小打者';
  try { window.localStorage.setItem('hrd_character', key); } catch {}
}

// Restore saved character preference if available
try {
  const saved = window.localStorage.getItem('hrd_character');
  setCharacter(saved === 'kid' ? 'kid' : 'gundam');
} catch {
  setCharacter('gundam');
}

function startGame() {
  audio.unlock();
  audio.startBgm();
  state.phase = 'playing';
  state.result = null;
  state.score = 0;
  state.homeRuns = 0;
  state.ballsLeft = 10;
  state.totalPitches = 0;
  state.combo = 0;
  state.maxDistance = 0;
  state.subState = 'idle';
  state.stateTimer = 0.65;
  state.pitch = null;
  state.batted = null;
  state.swingActive = false;
  state.swingSwungThisPitch = false;
  state.camPos.copy(BASE_CAM_POS);
  state.camLook.copy(BASE_CAM_LOOK);

  elCard.classList.add('hidden');
  elRadar.classList.remove('hidden');
  elHint.classList.remove('hidden');
  elCallout.classList.add('hidden');
  stadium.ball.visible = false;
  stadium.ballShadow.visible = false;
  stadium.strikeZone.pitchMarker.visible = false;
  stadium.updateJumbotron('PLAY BALL!', state.mode === 'derby' ? '10 BALLS DERBY' : 'FREE PRACTICE', '#38bdf8');
  updateHud();
}

function endGame(forcedResult = null) {
  state.phase = 'ended';
  state.subState = 'idle';
  stadium.ball.visible = false;
  stadium.ballShadow.visible = false;
  stadium.strikeZone.pitchMarker.visible = false;
  elRadar.classList.add('hidden');
  elHint.classList.add('hidden');

  const won = forcedResult
    ? forcedResult === 'win'
    : (state.homeRuns >= 3 || state.score >= 1500);
  state.result = won ? 'win' : 'loss';

  let rank = 'C';
  if (state.homeRuns >= 8 || state.score >= 5000) rank = 'MVP';
  else if (state.homeRuns >= 5 || state.score >= 3000) rank = 'S';
  else if (won) rank = 'A';
  else if (state.homeRuns >= 1) rank = 'B';

  elCardBadge.textContent = won ? '🏆 DERBY CHAMPION' : '⚾ GAME OVER';
  elCardTitle.textContent = won ? '恭喜奪得全壘打王！' : '比賽結束，再接再厲！';
  elCardSub.textContent = won
    ? `太神啦！你轟出 ${state.homeRuns} 支全壘打，最遠飛行 ${Math.round(state.maxDistance)} 公尺！`
    : '目標 3 支全壘打或 1,500 分即可奪冠，抓準縮小的藍圈時機揮棒！';

  elResHr.textContent = String(state.homeRuns);
  elResScore.textContent = state.score.toLocaleString('en-US');
  elResBest.textContent = `${Math.round(state.maxDistance)}m`;
  elResRank.textContent = rank;
  elResultGrid.classList.remove('hidden');
  elStart.textContent = '再打一場 (空白鍵)';
  elCard.classList.remove('hidden');

  stadium.updateJumbotron(won ? 'CHAMPION!' : 'FINAL SCORE', `${state.homeRuns} HR · ${state.score} PTS`, won ? '#fde047' : '#f87171');
  if (won) audio.playVictoryFanfare();
}

function scheduleNextPitch() {
  if (state.mode === 'derby' && state.ballsLeft <= 0) {
    endGame();
    return;
  }
  state.subState = 'windup';
  state.stateTimer = 0.85;
  state.swingSwungThisPitch = false;
  state.batted = null;

  // Pick pitch type (first 2 pitches are friendlier fastballs/changeups for onboarding!)
  const pool = state.totalPitches < 2 ? [PITCH_TYPES[0], PITCH_TYPES[3]] : PITCH_TYPES;
  const spec = pool[Math.floor(Math.random() * pool.length)];
  const rawKmh = spec.speedKmh[0] + Math.random() * (spec.speedKmh[1] - spec.speedKmh[0]);
  const speedKmh = rawKmh * tuning.pitchSpeedScale;
  const speedMps = speedKmh / 3.6;
  const duration = 18.44 / speedMps; // ~0.41s to 0.56s

  const targetX = (Math.random() - 0.5) * 0.44;
  const targetY = 0.86 + Math.random() * 0.36;

  state.pitch = {
    spec,
    speedKmh,
    duration,
    elapsed: 0,
    startX: -0.25,
    startY: 1.78,
    startZ: -17.6,
    targetX,
    targetY,
    targetZ: 0,
    drop: spec.drop,
    curveX: spec.curveX * (Math.random() < 0.5 ? 1 : -1),
  };

  elRadarType.textContent = spec.name;
  elRadarSpeed.textContent = `${Math.round(speedKmh)} km/h`;
  stadium.strikeZone.pitchMarker.position.set(targetX, targetY - 1.05, 0.03);
  stadium.strikeZone.pitchMarker.visible = true;
  stadium.strikeZone.timingRing.scale.setScalar(2.6);
}

function releasePitch() {
  state.subState = 'pitching';
  state.totalPitches++;
  stadium.ball.visible = true;
  stadium.ballShadow.visible = true;
  ballTrail.clear?.();
  audio.playPitchWhoosh();
}

function triggerSwing(forcePerfect = false) {
  if (state.phase !== 'playing') return;
  audio.unlock();

  // Visual bat swing always plays
  state.swingActive = true;
  state.swingTimer = 0;

  if (state.subState !== 'pitching' || state.swingSwungThisPitch || !state.pitch) {
    audio.playSwingMiss();
    return;
  }

  state.swingSwungThisPitch = true;
  const p = state.pitch;
  const timeDeltaMs = (p.elapsed - p.duration) * 1000; // negative = early, positive = late, 0 = dead on
  const absMs = forcePerfect ? 8 : Math.abs(timeDeltaMs);

  // Compute aim error with gentle aimAssist
  const cursorWorldX = state.aimX;
  const cursorWorldY = 1.05 + state.aimY;
  const rawDist = Math.hypot(cursorWorldX - p.targetX, cursorWorldY - p.targetY);
  const aimErr = forcePerfect ? 0.02 : rawDist * (1 - tuning.aimAssist);

  const sweetMs = tuning.sweetSpotWindowMs;
  const maxContactMs = sweetMs * 2.15;

  if (absMs > maxContactMs || aimErr > 0.44) {
    // Swing & miss
    audio.playSwingMiss();
    handleStrike('揮空！', absMs > maxContactMs ? (timeDeltaMs < 0 ? '太早揮棒' : '太晚揮棒') : '偏離球心');
    return;
  }

  // Quality score [0..1]
  const timingQuality = Math.max(0, 1 - absMs / maxContactMs);
  const aimQuality = Math.max(0, 1 - aimErr / 0.44);
  const quality = forcePerfect ? 0.98 : Math.min(1, timingQuality * 0.68 + aimQuality * 0.32);

  // Horizontal spray angle based on early (pull left) vs late (push right)
  const timingSign = forcePerfect ? (Math.random() - 0.5) * 0.28 : (timeDeltaMs / maxContactMs);
  const sprayAngle = THREE.MathUtils.clamp(timingSign * 0.92, -0.95, 0.95); // radians; |angle| > PI/4 (0.785) is foul!

  // Exit velocity (m/s) & Launch angle (degrees)
  const exitMps = (27 + quality * 23.5) * tuning.powerBoost; // ~27 to 53 m/s (97 to 190 km/h)
  const launchDeg = forcePerfect
    ? 29 + Math.random() * 5
    : THREE.MathUtils.clamp(12 + quality * 23 + (cursorWorldY - p.targetY) * -28, 4, 52);
  const launchRad = THREE.MathUtils.degToRad(launchDeg);

  const vx = Math.sin(sprayAngle) * Math.cos(launchRad) * exitMps;
  const vy = Math.sin(launchRad) * exitMps;
  const vz = -Math.cos(sprayAngle) * Math.cos(launchRad) * exitMps;

  state.batted = {
    pos: stadium.ball.position.clone(),
    vel: new THREE.Vector3(vx, vy, vz),
    exitKmh: exitMps * 3.6,
    sprayAngle,
    quality,
    isFoul: Math.abs(sprayAngle) > Math.PI * 0.255,
    resolved: false,
    flightTime: 0,
    maxHeight: stadium.ball.position.y,
  };

  state.subState = 'ball_in_flight';
  stadium.strikeZone.pitchMarker.visible = false;

  // Juice: Physically modeled bat crack SFX (wood vs metal alloy!), VFX sparks, Hit-stop & Camera shake!
  const batType = state.character === 'gundam' ? 'metal' : 'wood';
  audio.playBatCrack(quality, batType);
  vfx.play('sparks', { position: [stadium.ball.position.x, stadium.ball.position.y, stadium.ball.position.z], count: quality > 0.72 ? 22 : 10 });
  if (quality > 0.78) {
    vfx.play('ring', { position: [stadium.ball.position.x, stadium.ball.position.y, stadium.ball.position.z], count: 1 });
    state.hitStopTimer = 0.055;
    feedback.trigger({ strength: 0.22, duration: 0.24, fovKick: 4.5 });
    if (!state.batted.isFoul) audio.playNoDoubterGasp();
  } else {
    feedback.trigger({ strength: 0.09, duration: 0.12, fovKick: 1.5 });
  }
}

function handleStrike(title, sub) {
  state.combo = 0;
  if (state.mode === 'derby') state.ballsLeft = Math.max(0, state.ballsLeft - 1);
  showCallout(title, sub, 'miss', 1.35);
  stadium.updateJumbotron('STRIKE!', sub, '#f87171');
  stadium.strikeZone.pitchMarker.visible = false;
  stadium.ball.visible = false;
  stadium.ballShadow.visible = false;
  state.subState = 'result_pause';
  state.stateTimer = 1.25;
  updateHud();
}

function resolveBattedBall(distMeters, clearedWall) {
  const b = state.batted;
  if (!b || b.resolved) return;
  b.resolved = true;

  if (b.isFoul) {
    state.combo = 0;
    if (state.mode === 'derby') state.ballsLeft = Math.max(0, state.ballsLeft - 1);
    showCallout('界外球 FOUL', `${Math.round(distMeters)}m · 差一點！`, 'miss', 1.5);
    stadium.updateJumbotron('FOUL BALL', `${Math.round(distMeters)}M`, '#f87171');
  } else if (clearedWall) {
    state.homeRuns++;
    state.combo++;
    const mult = Math.min(5, 1 + state.combo);
    const pts = Math.round(distMeters * 5 * mult);
    state.score += pts;
    if (distMeters > state.maxDistance) state.maxDistance = distMeters;

    // Bonus ball on every 3-combo streak in Derby mode!
    let bonusMsg = '';
    if (state.mode === 'derby') {
      if (state.combo % 3 === 0) {
        bonusMsg = ' · 🔥獎勵+1球!';
      } else {
        state.ballsLeft = Math.max(0, state.ballsLeft - 1);
      }
    }

    const isMonster = distMeters >= 135;
    const label = isMonster ? '特大號全壘打!!' : 'HOME RUN!';
    showCallout(label, `${Math.round(distMeters)}m · 擊球初速 ${Math.round(b.exitKmh)} km/h (+${pts})${bonusMsg}`, 'hr', 2.6);
    stadium.updateJumbotron('HOME RUN!!', `${Math.round(distMeters)}M · +${pts} PTS`, '#fde047');
    audio.playHomeRunCheer(isMonster);
    state.fireworksTimer = isMonster ? 2.8 : 2.2;
    state.crowdCheerTimer = isMonster ? 3.4 : 2.8;
  } else {
    state.combo = 0;
    const pts = Math.round(distMeters * 2);
    state.score += pts;
    if (distMeters > state.maxDistance) state.maxDistance = distMeters;
    if (state.mode === 'derby') state.ballsLeft = Math.max(0, state.ballsLeft - 1);
    const label = distMeters >= 85 ? '深遠飛球！' : '安打落點';
    showCallout(label, `${Math.round(distMeters)}m · 未過全壘打牆 (+${pts})`, 'hit', 1.6);
    stadium.updateJumbotron('BASE HIT', `${Math.round(distMeters)}M`, '#38bdf8');
  }

  state.subState = 'result_pause';
  state.stateTimer = clearedWall ? 2.1 : 1.35;
  updateHud();
}

// Input Listeners
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

canvas.addEventListener('pointermove', (e) => {
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = -((e.clientY / window.innerHeight) * 2 - 1);
  state.aimX = THREE.MathUtils.clamp(nx * 0.42, -0.34, 0.34);
  state.aimY = THREE.MathUtils.clamp(ny * 0.42, -0.34, 0.34);
});

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = -((e.clientY / window.innerHeight) * 2 - 1);
  state.aimX = THREE.MathUtils.clamp(nx * 0.42, -0.34, 0.34);
  state.aimY = THREE.MathUtils.clamp(ny * 0.42, -0.34, 0.34);
  if (state.phase === 'playing') triggerSwing(false);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase !== 'playing') startGame();
    else triggerSwing(false);
  } else if (e.key === 'r' || e.key === 'R') {
    startGame();
  } else if (e.key === 'c' || e.key === 'C') {
    setCharacter(state.character === 'gundam' ? 'kid' : 'gundam');
  } else if (e.key === 'm' || e.key === 'M') {
    const muted = audio.toggleMute();
    elMute.textContent = muted ? '🔇' : '🔊';
  } else {
    state.keys.add(e.key);
  }
});

window.addEventListener('keyup', (e) => {
  state.keys.delete(e.key);
});

elStart.addEventListener('click', () => startGame());
elModeDerby.addEventListener('click', () => setMode('derby'));
elModePractice.addEventListener('click', () => setMode('practice'));
elCharGundam.addEventListener('click', () => setCharacter('gundam'));
elCharKid.addEventListener('click', () => setCharacter('kid'));
elHudCharBtn.addEventListener('click', () => {
  setCharacter(state.character === 'gundam' ? 'kid' : 'gundam');
});
elMute.addEventListener('click', () => {
  audio.unlock();
  const muted = audio.toggleMute();
  elMute.textContent = muted ? '🔇' : '🔊';
});

// Main Animation Loop
let lastTime = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(1 / 30, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  state.tick++;

  fpsAccum += rawDt;
  fpsFrames++;
  if (fpsAccum >= 0.5) {
    state.fps = Math.round(fpsFrames / fpsAccum);
    fpsAccum = 0;
    fpsFrames = 0;
  }

  // Hit-stop freeze frame for juicy HR contact
  if (state.hitStopTimer > 0) {
    state.hitStopTimer -= rawDt;
    renderer.render(scene, camera);
    return;
  }

  const dt = rawDt;

  // Keyboard aim movement
  const aimSpeed = 1.15;
  if (state.keys.has('ArrowLeft') || state.keys.has('a') || state.keys.has('A')) state.aimX -= aimSpeed * dt;
  if (state.keys.has('ArrowRight') || state.keys.has('d') || state.keys.has('D')) state.aimX += aimSpeed * dt;
  if (state.keys.has('ArrowUp') || state.keys.has('w') || state.keys.has('W')) state.aimY += aimSpeed * dt;
  if (state.keys.has('ArrowDown') || state.keys.has('s') || state.keys.has('S')) state.aimY -= aimSpeed * dt;
  state.aimX = THREE.MathUtils.clamp(state.aimX, -0.34, 0.34);
  state.aimY = THREE.MathUtils.clamp(state.aimY, -0.34, 0.34);
  stadium.strikeZone.reticle.position.set(state.aimX, state.aimY, 0.04);

  // Subtle idle clouds
  stadium.clouds.rotation.y += dt * 0.004;

  // Callout hide timer
  if (state.calloutTimer > 0) {
    state.calloutTimer -= dt;
    if (state.calloutTimer <= 0) elCallout.classList.add('hidden');
  }

  // Fireworks burst during HR celebration
  if (state.fireworksTimer > 0) {
    state.fireworksTimer -= dt;
    if (Math.random() < dt * 7) {
      const fx = (Math.random() - 0.5) * 90;
      const fy = 22 + Math.random() * 24;
      const fz = -112 - Math.random() * 18;
      vfx.play('burst', { position: [fx, fy, fz], count: 16 });
    }
  }

  // Crowd bounce during HR celebration
  if (state.crowdCheerTimer > 0) {
    state.crowdCheerTimer -= dt;
    stadium.crowdMesh.position.y = Math.abs(Math.sin(now * 0.018)) * 0.45;
  } else {
    stadium.crowdMesh.position.y *= 0.85;
  }

  // Batter animation (idle breathing vs explosive swing)
  if (state.swingActive) {
    state.swingTimer += dt;
    const p = Math.min(1, state.swingTimer / 0.34);
    const swingEase = Math.sin(p * Math.PI);
    stadium.batter.torsoPivot.rotation.y = -0.35 + swingEase * 2.15;
    stadium.batter.batPivot.rotation.set(-0.35 + swingEase * 0.5, -0.55 + swingEase * 2.4, -0.55 - swingEase * 0.85);
    if (p >= 1) {
      state.swingActive = false;
      stadium.batter.torsoPivot.rotation.y = 0;
      stadium.batter.batPivot.rotation.set(-0.35, -0.55, -0.55);
    }
  } else {
    stadium.batter.torsoPivot.rotation.y = Math.sin(now * 0.0025) * 0.06;
    stadium.batter.batPivot.rotation.z = -0.55 + Math.sin(now * 0.004) * 0.05;
  }

  // Gundam backpack thruster flare during swings & HR celebration
  if (stadium.batter.thrusters && stadium.batter.thrusters.length) {
    const boost = state.swingActive || state.fireworksTimer > 0;
    const pulseScale = boost ? 1.45 + Math.sin(now * 0.05) * 0.35 : 0.65 + Math.sin(now * 0.015) * 0.12;
    stadium.batter.thrusters.forEach((flame) => {
      flame.scale.set(1, pulseScale, 1);
      flame.material.opacity = boost ? 0.92 : 0.38;
      flame.material.color.setHex(boost ? 0xf97316 : 0x38bdf8);
    });
  }

  // Sub-state machine
  if (state.phase === 'playing') {
    if (state.subState === 'idle') {
      state.stateTimer -= dt;
      if (state.stateTimer <= 0) scheduleNextPitch();
    } else if (state.subState === 'windup') {
      state.stateTimer -= dt;
      const wp = 1 - Math.max(0, state.stateTimer / 0.85);
      // Pitcher windup motion
      stadium.pitcher.armPivot.rotation.x = -wp * Math.PI * 1.1;
      stadium.pitcher.leftLeg.position.y = 0.44 + Math.sin(wp * Math.PI) * 0.32;
      if (state.stateTimer <= 0) releasePitch();
    } else if (state.subState === 'pitching' && state.pitch) {
      const p = state.pitch;
      p.elapsed += dt;
      const t = p.elapsed / p.duration;

      // Pitcher follow-through
      stadium.pitcher.armPivot.rotation.x = THREE.MathUtils.lerp(-Math.PI * 1.1, 0.9, Math.min(1, t * 2.5));
      stadium.pitcher.leftLeg.position.y = 0.44;

      // Realistic curved pitch trajectory
      const x = THREE.MathUtils.lerp(p.startX, p.targetX, t) + Math.sin(t * Math.PI) * p.curveX;
      const y = THREE.MathUtils.lerp(p.startY, p.targetY, t) + Math.sin(t * Math.PI) * 0.35 - t * t * p.drop * 0.35;
      const z = THREE.MathUtils.lerp(p.startZ, p.targetZ, t);

      stadium.ball.position.set(x, Math.max(0.12, y), z);
      stadium.ball.rotation.x += dt * 42;
      stadium.ballShadow.position.set(x, 0.05, z);
      ballTrail.push(stadium.ball.position, camera);

      // Shrinking timing ring approaches 1.0 right at t=1.0!
      const ringScale = Math.max(0.4, 2.6 - t * 1.65);
      stadium.strikeZone.timingRing.scale.setScalar(ringScale);
      const isSweet = Math.abs(p.elapsed - p.duration) * 1000 <= tuning.sweetSpotWindowMs;
      stadium.strikeZone.timingRing.material.color.setHex(isSweet ? 0xfde047 : 0x38bdf8);

      // Ball passed catcher without swing
      if (p.elapsed > p.duration + 0.24) {
        audio.playCatcherMittPop();
        handleStrike('好球！', '未出棒');
      }
    } else if (state.subState === 'ball_in_flight' && state.batted) {
      const b = state.batted;
      b.flightTime += dt;
      // Gravity + subtle aerodynamic drag + backspin lift
      const drag = 0.9965;
      b.vel.multiplyScalar(Math.pow(drag, dt * 60));
      b.vel.y -= 9.55 * dt; // Gravity slightly tuned for majestic HR hangtime
      b.pos.addScaledVector(b.vel, dt);
      if (b.pos.y > b.maxHeight) b.maxHeight = b.pos.y;

      stadium.ball.position.copy(b.pos);
      stadium.ball.rotation.x -= dt * 36;
      stadium.ballShadow.position.set(b.pos.x, 0.05, b.pos.z);
      ballTrail.push(stadium.ball.position, camera);

      const horizDist = Math.hypot(b.pos.x, b.pos.z);
      const horizAngle = Math.atan2(b.pos.x, -b.pos.z);
      const wallDist = wallDistanceAtAngle(horizAngle);

      // Check Home Run wall clearance or landing
      if (!b.isFoul && horizDist >= wallDist && b.pos.y >= 3.4) {
        // Estimate full carry distance
        const carryDist = horizDist + Math.max(4, (b.pos.y - 3.4) * 1.45);
        resolveBattedBall(carryDist, true);
      } else if (b.pos.y <= 0.14 || b.flightTime > 5.8) {
        b.pos.y = 0.14;
        stadium.ball.position.y = 0.14;
        resolveBattedBall(horizDist, false);
      }
    } else if (state.subState === 'result_pause') {
      state.stateTimer -= dt;
      if (state.stateTimer <= 0) {
        scheduleNextPitch();
      }
    }
  } else {
    // Title / End gentle scenic orbit sway
    stadium.pitcher.armPivot.rotation.x = Math.sin(now * 0.002) * 0.12;
  }

  // Camera Choreography (follow soaring ball on HR/deep hit, then glide back)
  let targetCamPos = BASE_CAM_POS.clone();
  let targetCamLook = BASE_CAM_LOOK.clone();

  if (state.phase === 'title') {
    targetCamPos.set(Math.sin(now * 0.00035) * 3.2, 2.55, 6.2);
    targetCamLook.set(0, 2.2, -32);
  } else if (
    tuning.cameraFollow &&
    (state.subState === 'ball_in_flight' || (state.subState === 'result_pause' && state.batted && !state.batted.isFoul))
    && state.batted
  ) {
    const bp = stadium.ball.position;
    targetCamPos.set(
      THREE.MathUtils.clamp(bp.x * 0.12, -4, 4),
      2.6 + Math.min(4.5, bp.y * 0.14),
      5.8 - Math.min(3.0, Math.abs(bp.z) * 0.03),
    );
    targetCamLook.copy(bp);
  }

  const pulse = feedback.update(dt);
  state.camPos.lerp(targetCamPos, Math.min(1, dt * 6.5));
  state.camLook.lerp(targetCamLook, Math.min(1, dt * 8.5));
  camera.position.copy(state.camPos);
  if (pulse && !feedback.reducedMotion) {
    camera.position.x += (pulse.offsetX || 0);
    camera.position.y += (pulse.offsetY || 0);
    camera.fov = 50 + (pulse.fovDelta || 0);
    camera.updateProjectionMatrix();
  }
  camera.lookAt(state.camLook);

  vfx.update(dt, camera);
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

// OpenGame Verification & Live Tuning Contract
window.__omGame = {
  getState() {
    return {
      selfId: 'player-1',
      players: {
        'player-1': {
          connected: true,
          x: Number((state.aimX * 20).toFixed(3)),
          y: Number(((1.05 + state.aimY) * 20).toFixed(3)),
          z: state.homeRuns * 2,
        },
      },
      phase: state.phase,
      result: state.result,
      mode: state.mode,
      character: state.character,
      subState: state.subState,
      score: state.score,
      homeRuns: state.homeRuns,
      ballsLeft: state.ballsLeft,
      combo: state.combo,
      maxDistance: Math.round(state.maxDistance),
    };
  },
  getStats() {
    return {
      fps: state.fps,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      entities: scene.children.length,
      tick: state.tick,
    };
  },
  sendAction(action) {
    if (!action || typeof action !== 'object') return;
    if (action.type === 'start' || action.type === 'restart') {
      startGame();
    } else if (action.type === 'mode') {
      setMode(action.mode);
    } else if (action.type === 'character') {
      setCharacter(action.character);
    } else if (action.type === 'aim') {
      state.aimX = THREE.MathUtils.clamp(Number(action.x) || 0, -0.34, 0.34);
      state.aimY = THREE.MathUtils.clamp(Number(action.y) || 0, -0.34, 0.34);
    } else if (action.type === 'swing') {
      if (state.phase !== 'playing') startGame();
      if (state.subState !== 'pitching') {
        scheduleNextPitch();
        releasePitch();
        state.pitch.elapsed = state.pitch.duration;
        stadium.ball.position.set(state.pitch.targetX, state.pitch.targetY, 0);
      }
      triggerSwing(Boolean(action.perfect));
    } else if (action.type === 'forceWin') {
      state.homeRuns = Math.max(state.homeRuns, 5);
      state.score = Math.max(state.score, 2850);
      state.maxDistance = Math.max(state.maxDistance, 142);
      endGame('win');
    } else if (action.type === 'forceLoss') {
      state.homeRuns = 1;
      state.score = 420;
      state.ballsLeft = 0;
      endGame('loss');
    }
  },
  runSelfTests() {
    const wallCenter = wallDistanceAtAngle(0);
    const wallCorner = wallDistanceAtAngle(Math.PI / 4);
    const okWall = wallCenter === 116 && Math.abs(wallCorner - 100) < 0.01;
    const okScene = scene.children.length > 10 && renderer.info.render.calls < 140;
    return {
      passed: okWall && okScene,
      checks: {
        wallGeometry: okWall,
        sceneRenderBudget: okScene,
        drawCalls: renderer.info.render.calls,
      },
    };
  },
  tuning: {
    get() {
      return { ...tuning };
    },
    set(patch) {
      if (!patch || typeof patch !== 'object') return { ...tuning };
      for (const [k, v] of Object.entries(patch)) {
        if (k in tuning) tuning[k] = v;
      }
      return { ...tuning };
    },
  },
};
