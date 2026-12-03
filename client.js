// 3D 網路棒球對戰 (3局制 · VS 電腦 / PC ↔ iPad 網路 P2P)
// Built on OpenGame's vendored Three.js, VisualKit, VfxKit, GameFeel + PeerJS WebRTC.

import * as THREE from './vendor/three.module.min.js';
import { createVfxDirector, VfxPreset, TrailRibbon } from './vendor/VfxKit.js';
import { FeedbackController } from './vendor/GameFeel.js';
import { buildStadium, wallDistanceAtAngle } from './stadium.js';
import { StadiumAudio } from './audio.js';
import {
  SWING_STANCES,
  createInitialMatch,
  getBattingSide,
  getPitchingSide,
  getCurrentBatter,
  getCurrentPitcher,
  generatePitchSpec,
  applyPitchNoSwing,
  applySwingMiss,
  applyFoulBall,
  applyFairBall,
  resolveStealAttempt,
  resolvePickoffAttempt,
  cpuChoosePitch,
  cpuChooseBatPlan,
} from './rules.js';
import { OnlineMatch } from './net.js';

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

// DOM References
const canvas = document.getElementById('game');
const elAwayName = document.getElementById('hud-away-name');
const elAwayScore = document.getElementById('hud-away-score');
const elHomeName = document.getElementById('hud-home-name');
const elHomeScore = document.getElementById('hud-home-score');
const elInning = document.getElementById('hud-inning');
const elRole = document.getElementById('hud-role');
const elFair = document.getElementById('hud-fair');
const elDotsB = document.getElementById('dots-b').children;
const elDotsS = document.getElementById('dots-s').children;
const elDotsO = document.getElementById('dots-o').children;
const elAwayBox = document.querySelector('.team-score.away');
const elHomeBox = document.querySelector('.team-score.home');

const elMute = document.getElementById('mute');
const elBtnMenu = document.getElementById('btn-menu');
const elHudCharBtn = document.getElementById('hud-char-btn');

const elDiamondPanel = document.getElementById('diamond-panel');
const elDiamondTitle = document.getElementById('diamond-title');
const elDiamondStatus = document.getElementById('diamond-status');
const elBaseBtns = [
  document.getElementById('base-btn-0'),
  document.getElementById('base-btn-1'),
  document.getElementById('base-btn-2'),
];
const elBaseRunners = [
  document.getElementById('base-runner-0'),
  document.getElementById('base-runner-1'),
  document.getElementById('base-runner-2'),
];

const elRadar = document.getElementById('radar-panel');
const elMatchupBatter = document.getElementById('matchup-batter');
const elMatchupStats = document.getElementById('matchup-stats');
const elRadarType = document.getElementById('radar-type');
const elRadarSpeed = document.getElementById('radar-speed');

const elActionDock = document.getElementById('action-dock');
const elBatControls = document.getElementById('bat-controls');
const elPitchControls = document.getElementById('pitch-controls');
const elWaitBanner = document.getElementById('wait-banner');
const elStanceBtns = {
  bunt: document.getElementById('stance-bunt'),
  normal: document.getElementById('stance-normal'),
  power: document.getElementById('stance-power'),
};
const elBtnSwing = document.getElementById('btn-swing');
const elBtnPitchStrike = document.getElementById('btn-pitch-strike');
const elBtnPitchBall = document.getElementById('btn-pitch-ball');

const elCallout = document.getElementById('callout');
const elCalloutMain = document.getElementById('callout-main');
const elCalloutSub = document.getElementById('callout-sub');

const elCard = document.getElementById('card');
const elCardBadge = document.getElementById('card-badge');
const elCardTitle = document.getElementById('card-title');
const elCardSub = document.getElementById('card-sub');
const elResultGrid = document.getElementById('result-grid');
const elResAwayLabel = document.getElementById('res-away-label');
const elResAwayScore = document.getElementById('res-away-score');
const elResHomeLabel = document.getElementById('res-home-label');
const elResHomeScore = document.getElementById('res-home-score');

const elModeCpu = document.getElementById('mode-cpu');
const elModeOnline = document.getElementById('mode-online');
const elCharGundam = document.getElementById('char-gundam');
const elCharKid = document.getElementById('char-kid');
const elCpuPanel = document.getElementById('cpu-panel');
const elOnlinePanel = document.getElementById('online-panel');
const elStart = document.getElementById('start');
const elBtnHost = document.getElementById('btn-host');
const elHostRoomBox = document.getElementById('host-room-box');
const elHostRoomCode = document.getElementById('host-room-code');
const elBtnCopyLink = document.getElementById('btn-copy-link');
const elInputRoomCode = document.getElementById('input-room-code');
const elBtnJoin = document.getElementById('btn-join');
const elNetStatus = document.getElementById('net-status');

// 3D Renderer & Scene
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

// Runtime State
const state = {
  phase: 'title', // 'title' | 'playing' | 'ended'
  playMode: 'cpu', // 'cpu' | 'online'
  localSide: 'away', // 'away' (Host / Player in CPU) | 'home' (Guest in Online)
  myModel: 'gundam', // 'gundam' | 'kid'
  match: createInitialMatch('gundam', 'kid'),

  subState: 'await_pitch', // 'await_pitch' | 'windup' | 'pitching' | 'ball_in_flight' | 'pickoff_throw' | 'result_pause'
  stance: 'normal', // 'bunt' | 'normal' | 'power'
  armedStealBase: -1, // -1 or 0 (1B->2B) or 1 (2B->3B)
  remoteStealBase: -1,

  aimX: 0,
  aimY: 0,
  keys: new Set(),
  tick: 0,
  fps: 60,
  hitStopTimer: 0,
  calloutTimer: 0,
  fireworksTimer: 0,
  crowdCheerTimer: 0,

  pitch: null,
  batted: null,
  pickoff: null,
  cpuBatPlan: null,
  cpuSwingFired: false,
  swingTimer: 0,
  swingActive: false,
  swingSwungThisPitch: false,
  stateTimer: 0,

  camPos: BASE_CAM_POS.clone(),
  camLook: BASE_CAM_LOOK.clone(),
};

function isLocalBatting() {
  return getBattingSide(state.match) === state.localSide;
}

function isLocalPitching() {
  return getPitchingSide(state.match) === state.localSide;
}

function isAuthoritative() {
  return state.playMode === 'cpu' || state.localSide === 'away';
}

// WebRTC Online Manager
const net = new OnlineMatch({
  onStatus(kind, text) {
    elNetStatus.textContent = text;
    elNetStatus.style.color = kind === 'error' || kind === 'disconnected' ? '#f87171' : (kind === 'connected' ? '#4ade80' : '#38bdf8');
    if (kind === 'connected') {
      if (net.role === 'host') {
        // Host waits briefly for guest hello with guestModel, or starts match
        net.send({ type: 'host_ready', hostModel: state.myModel });
      } else {
        net.send({ type: 'guest_hello', guestModel: state.myModel });
      }
    }
  },
  onMessage(msg) {
    handleNetMessage(msg);
  },
  onDisconnect() {
    if (state.phase === 'playing') {
      showCallout('對手已斷線', '可返回大廳重新建立房間', 'miss', 4.0);
    }
  },
});

function handleNetMessage(msg) {
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'guest_hello' && net.role === 'host') {
    const guestModel = msg.guestModel === 'gundam' ? 'gundam' : 'kid';
    const awayModel = state.myModel;
    state.localSide = 'away';
    state.playMode = 'online';
    state.match = createInitialMatch(awayModel, guestModel);
    net.send({ type: 'match_start', match: state.match });
    enterPlayingState();
    return;
  }

  if (msg.type === 'match_start' && net.role === 'guest') {
    state.localSide = 'home';
    state.playMode = 'online';
    state.match = msg.match;
    enterPlayingState();
    return;
  }

  if (msg.type === 'state_sync') {
    state.match = msg.match;
    syncVisualsFromMatch();
    if (state.match.finished) endMatch();
    return;
  }

  if (msg.type === 'steal_arm') {
    state.remoteStealBase = typeof msg.baseIdx === 'number' ? msg.baseIdx : -1;
    return;
  }

  if (msg.type === 'pitch_intent' && isAuthoritative()) {
    if (state.subState === 'await_pitch') {
      launchPitch(msg.zoneChoice === 'ball' ? 'ball' : 'strike');
    }
    return;
  }

  if (msg.type === 'pitch_throw') {
    beginPitchAnimation(msg.pitchSpec);
    return;
  }

  if (msg.type === 'pickoff_intent' && isAuthoritative()) {
    if (state.subState === 'await_pitch') {
      executePickoff(msg.baseIdx);
    }
    return;
  }

  if (msg.type === 'pickoff_anim') {
    startPickoffAnimation(msg.baseIdx, msg.result, msg.match);
    return;
  }

  if (msg.type === 'swing_exec') {
    applySyncedSwing(msg.payload);
    return;
  }

  if (msg.type === 'pitch_resolved') {
    state.match = msg.match;
    showCallout(msg.title, msg.sub, msg.variant || 'miss', 1.6);
    stadium.updateJumbotron(msg.title, msg.sub, msg.variant === 'hr' ? '#fde047' : '#38bdf8');
    if (msg.sound === 'mitt') audio.playCatcherMittPop();
    else if (msg.sound === 'miss') audio.playSwingMiss();
    else if (msg.sound === 'walk') audio.playSafeOutChime(true);
    finishPlayPause(1.35);
    syncVisualsFromMatch();
    if (state.match.finished) endMatch();
  }
}

// UI Mode & Character Selectors
function setLobbyMode(mode) {
  state.playMode = mode === 'online' ? 'online' : 'cpu';
  elModeCpu.classList.toggle('active', state.playMode === 'cpu');
  elModeOnline.classList.toggle('active', state.playMode === 'online');
  elCpuPanel.classList.toggle('hidden', state.playMode !== 'cpu');
  elOnlinePanel.classList.toggle('hidden', state.playMode !== 'online');
}

function setMyModel(key) {
  state.myModel = key === 'kid' ? 'kid' : 'gundam';
  elCharGundam.classList.toggle('active', state.myModel === 'gundam');
  elCharKid.classList.toggle('active', state.myModel === 'kid');
  elHudCharBtn.textContent = state.myModel === 'gundam' ? '🤖 鋼彈' : '👦 小打者';
  if (state.match?.teams?.[state.localSide]) {
    state.match.teams[state.localSide].model = state.myModel;
    if (isLocalBatting()) stadium.batter.setCharacter(state.myModel);
  } else {
    stadium.batter.setCharacter(state.myModel);
  }
  try { window.localStorage.setItem('hrd_character', state.myModel); } catch {}
}

function setStance(stanceId) {
  if (!SWING_STANCES[stanceId]) return;
  state.stance = stanceId;
  Object.entries(elStanceBtns).forEach(([k, btn]) => {
    btn.classList.toggle('active', k === stanceId);
  });
}

function showCallout(main, sub, variant = 'hr', duration = 1.9) {
  elCalloutMain.textContent = main;
  elCalloutSub.textContent = sub;
  elCallout.className = `callout callout-${variant}`;
  void elCallout.offsetWidth;
  state.calloutTimer = duration;
}

function syncVisualsFromMatch() {
  const m = state.match;
  const battingSide = getBattingSide(m);
  const battingModel = m.teams[battingSide].model;

  // Update 3D Batter Model & 3D Base Runners
  stadium.batter.setCharacter(battingModel);
  stadium.updateBases(m.bases, battingModel);

  // Top Scoreboard
  elAwayName.textContent = `${m.teams.away.model === 'gundam' ? '🤖' : '👦'} ${m.teams.away.name}`;
  elHomeName.textContent = `${m.teams.home.model === 'gundam' ? '🤖' : '👦'} ${m.teams.home.name}`;
  elAwayScore.textContent = String(m.score.away);
  elHomeScore.textContent = String(m.score.home);
  elAwayBox.classList.toggle('batting', battingSide === 'away');
  elHomeBox.classList.toggle('batting', battingSide === 'home');

  elInning.textContent = `${m.inning}局${m.half === 'top' ? '上' : '下'}`;
  elRole.textContent = isLocalBatting() ? '⚔️ 我方進攻' : '🛡️ 我方防守';
  elFair.textContent = `⚖️ 總評 ${m.teams.away.totalRating} vs ${m.teams.home.totalRating}`;

  // BSO Dots
  for (let i = 0; i < 3; i++) elDotsB[i].classList.toggle('on', i < m.balls);
  for (let i = 0; i < 2; i++) elDotsS[i].classList.toggle('on', i < m.strikes);
  for (let i = 0; i < 2; i++) elDotsO[i].classList.toggle('on', i < m.outs);

  // Interactive Base Diamond
  const localOffense = isLocalBatting();
  elDiamondTitle.textContent = localOffense ? '👆 點擊壘包：盜壘' : '👆 點擊壘包：牽制';
  for (let i = 0; i < 3; i++) {
    const runner = m.bases[i];
    elBaseBtns[i].classList.toggle('occupied', Boolean(runner));
    elBaseBtns[i].classList.toggle('armed', localOffense && state.armedStealBase === i);
    elBaseRunners[i].textContent = runner ? `${runner.name}(速${runner.spd})` : '空壘';
  }
  elDiamondStatus.textContent = (localOffense && state.armedStealBase >= 0)
    ? `🏃 ${state.armedStealBase + 1}壘跑者盜壘預備！`
    : '';

  // Batter / Pitcher Stats Card
  const batter = getCurrentBatter(m);
  const pitcher = getCurrentPitcher(m);
  elMatchupBatter.textContent = `第${batter.order}棒 ${batter.name} · ${batter.role}`;
  elMatchupStats.textContent = `力${batter.pow} 巧${batter.con} 速${batter.spd} | 投 威${pitcher.vel} 控${pitcher.ctrl}`;

  // Action Dock visibility (Batting vs Pitching)
  if (state.phase === 'playing') {
    elActionDock.classList.remove('hidden');
    if (localOffense) {
      elBatControls.classList.remove('hidden');
      elPitchControls.classList.add('hidden');
      elWaitBanner.classList.add('hidden');
    } else {
      elBatControls.classList.add('hidden');
      const canPitch = state.subState === 'await_pitch';
      elPitchControls.classList.toggle('hidden', !canPitch);
      elBtnPitchStrike.disabled = !canPitch;
      elBtnPitchBall.disabled = !canPitch;
      elWaitBanner.classList.toggle('hidden', canPitch);
      elWaitBanner.textContent = state.subState === 'pickoff_throw' ? '牽制球出手！' : '球路飛行中...';
    }
  } else {
    elActionDock.classList.add('hidden');
  }
}

function enterPlayingState() {
  audio.unlock();
  audio.startBgm();
  state.phase = 'playing';
  state.subState = 'await_pitch';
  state.stateTimer = 0.8;
  state.armedStealBase = -1;
  state.remoteStealBase = -1;
  state.pitch = null;
  state.batted = null;
  state.pickoff = null;
  state.swingActive = false;
  state.swingSwungThisPitch = false;
  state.camPos.copy(BASE_CAM_POS);
  state.camLook.copy(BASE_CAM_LOOK);

  elCard.classList.add('hidden');
  elDiamondPanel.classList.remove('hidden');
  elRadar.classList.remove('hidden');
  elCallout.classList.add('hidden');
  stadium.ball.visible = false;
  stadium.ballShadow.visible = false;
  stadium.strikeZone.pitchMarker.visible = false;
  stadium.updateJumbotron('PLAY BALL!', '3-INNING MATCH', '#38bdf8');
  syncVisualsFromMatch();
}

function startCpuMatch() {
  state.playMode = 'cpu';
  state.localSide = 'away';
  const cpuModel = state.myModel === 'gundam' ? 'kid' : 'gundam';
  state.match = createInitialMatch(state.myModel, cpuModel);
  enterPlayingState();
}

function endMatch() {
  state.phase = 'ended';
  state.subState = 'await_pitch';
  stadium.ball.visible = false;
  stadium.ballShadow.visible = false;
  stadium.strikeZone.pitchMarker.visible = false;
  elDiamondPanel.classList.add('hidden');
  elRadar.classList.add('hidden');
  elActionDock.classList.add('hidden');

  const m = state.match;
  const myWon = m.winner === state.localSide;
  const isDraw = m.winner === 'draw';

  elCardBadge.textContent = isDraw ? '🤝 DRAW GAME' : (myWon ? '🏆 VICTORY!' : '⚾ MATCH OVER');
  elCardTitle.textContent = isDraw ? '三局激戰握手言和！' : (myWon ? '恭喜獲得三局勝利！' : '惜敗，再戰一場！');
  elCardSub.textContent = `3 局比數：${m.teams.away.name} ${m.score.away} ： ${m.score.home} ${m.teams.home.name}`;

  elResAwayLabel.textContent = m.teams.away.name;
  elResAwayScore.textContent = String(m.score.away);
  elResHomeLabel.textContent = m.teams.home.name;
  elResHomeScore.textContent = String(m.score.home);
  elResultGrid.classList.remove('hidden');
  elStart.textContent = '⚾ 再打一場 3 局對戰';
  elCard.classList.remove('hidden');

  stadium.updateJumbotron(myWon ? 'VICTORY!' : (isDraw ? 'DRAW' : 'FINAL'), `${m.score.away} - ${m.score.home}`, myWon ? '#fde047' : '#38bdf8');
  if (myWon) audio.playVictoryFanfare();
}

// Pitch Initiation (Local Pitcher or CPU Pitcher)
function requestPitch(zoneChoice) {
  if (state.phase !== 'playing' || state.subState !== 'await_pitch') return;
  audio.unlock();
  if (state.playMode === 'online' && !isAuthoritative()) {
    net.send({ type: 'pitch_intent', zoneChoice });
    elBtnPitchStrike.disabled = true;
    elBtnPitchBall.disabled = true;
    return;
  }
  launchPitch(zoneChoice);
}

function launchPitch(zoneChoice) {
  const pitcher = getCurrentPitcher(state.match);
  const pitchSpec = generatePitchSpec(zoneChoice, pitcher, tuning.pitchSpeedScale);
  if (state.playMode === 'online') {
    net.send({ type: 'pitch_throw', pitchSpec });
  }
  beginPitchAnimation(pitchSpec);
}

function beginPitchAnimation(pitchSpec) {
  state.pitch = { ...pitchSpec, elapsed: 0 };
  state.subState = 'windup';
  state.stateTimer = 0.72;
  state.swingSwungThisPitch = false;
  state.batted = null;
  state.cpuSwingFired = false;

  // If CPU is batting, plan CPU's stance/steal/swing now
  if (state.playMode === 'cpu' && !isLocalBatting()) {
    state.cpuBatPlan = cpuChooseBatPlan(state.match, pitchSpec);
    if (state.cpuBatPlan.stealBaseIdx >= 0) {
      state.remoteStealBase = state.cpuBatPlan.stealBaseIdx;
    }
  } else {
    state.cpuBatPlan = null;
  }

  // Hide pitch target marker & pitch-type spoiler from the batter so pitcher has fair advantage!
  const batterView = isLocalBatting();
  if (batterView) {
    elRadarType.textContent = '投球來襲！';
    elRadarSpeed.textContent = '??? km/h';
    stadium.strikeZone.pitchMarker.visible = false;
  } else {
    elRadarType.textContent = pitchSpec.name;
    elRadarSpeed.textContent = `${Math.round(pitchSpec.speedKmh)} km/h`;
    stadium.strikeZone.pitchMarker.position.set(pitchSpec.targetX, pitchSpec.targetY - 1.05, 0.03);
    stadium.strikeZone.pitchMarker.visible = true;
    stadium.strikeZone.timingRing.scale.setScalar(2.6);
  }
  syncVisualsFromMatch();
}

function releasePitch() {
  state.subState = 'pitching';
  stadium.ball.visible = true;
  stadium.ballShadow.visible = true;
  ballTrail.clear?.();
  audio.playPitchWhoosh();
}

// Base Click Handler (Steal on Offense / Pickoff on Defense!)
function handleBaseClick(baseIdx) {
  if (state.phase !== 'playing') return;
  audio.unlock();

  if (isLocalBatting()) {
    // OFFENSE -> STEAL!
    if (baseIdx > 1) {
      showCallout('三壘無法盜本壘', '請點一壘或二壘發動盜壘', 'miss', 1.1);
      return;
    }
    if (!state.match.bases[baseIdx]) {
      showCallout('該壘包無跑者', '請點有跑者的壘包', 'miss', 1.0);
      return;
    }
    if (state.match.bases[baseIdx + 1]) {
      showCallout('前方壘包已有人', '無法盜壘', 'miss', 1.0);
      return;
    }
    state.armedStealBase = (state.armedStealBase === baseIdx) ? -1 : baseIdx;
    if (state.playMode === 'online') {
      net.send({ type: 'steal_arm', baseIdx: state.armedStealBase });
    }
    audio.playSafeOutChime(true);
    syncVisualsFromMatch();
  } else {
    // DEFENSE -> PICKOFF THROW!
    if (state.subState !== 'await_pitch') return;
    if (!state.match.bases[baseIdx]) {
      showCallout('空壘無需牽制', '請點有跑者的壘包牽制', 'miss', 1.0);
      return;
    }
    if (state.playMode === 'online' && !isAuthoritative()) {
      net.send({ type: 'pickoff_intent', baseIdx });
      return;
    }
    executePickoff(baseIdx);
  }
}

function executePickoff(baseIdx) {
  const oppStealing = (state.remoteStealBase === baseIdx) || (state.armedStealBase === baseIdx);
  const result = resolvePickoffAttempt(state.match, baseIdx, oppStealing);
  if (!result) return;
  if (result.out) {
    state.armedStealBase = -1;
    state.remoteStealBase = -1;
  }
  if (state.playMode === 'online') {
    net.send({ type: 'pickoff_anim', baseIdx, result, match: state.match });
  }
  startPickoffAnimation(baseIdx, result, state.match);
}

function startPickoffAnimation(baseIdx, result, updatedMatch) {
  const [tx, tz] = stadium.baseCoords[baseIdx];
  state.pickoff = {
    start: new THREE.Vector3(0, 1.5, -18.44),
    end: new THREE.Vector3(tx, 1.0, tz),
    elapsed: 0,
    duration: 0.34,
    result,
    updatedMatch,
  };
  state.subState = 'pickoff_throw';
  stadium.ball.visible = true;
  stadium.ballShadow.visible = true;
  audio.playPitchWhoosh();
  syncVisualsFromMatch();
}

// Batting Swing Execution
function triggerLocalSwing(forcePerfect = false) {
  if (state.phase !== 'playing' || !isLocalBatting()) return;
  audio.unlock();

  state.swingActive = true;
  state.swingTimer = 0;

  if (state.subState !== 'pitching' || state.swingSwungThisPitch || !state.pitch) {
    audio.playSwingMiss();
    return;
  }

  state.swingSwungThisPitch = true;
  const p = state.pitch;
  const batter = getCurrentBatter(state.match);
  const stanceCfg = SWING_STANCES[state.stance] || SWING_STANCES.normal;

  const timeDeltaMs = (p.elapsed - p.duration) * 1000;
  const absMs = forcePerfect ? 6 : Math.abs(timeDeltaMs);

  const cursorWorldX = state.aimX;
  const cursorWorldY = 1.05 + state.aimY;
  const rawDist = Math.hypot(cursorWorldX - p.targetX, cursorWorldY - p.targetY);
  const effectiveAssist = Math.min(0.85, tuning.aimAssist + stanceCfg.aimBonus);
  const aimErr = forcePerfect ? 0.02 : rawDist * (1 - effectiveAssist);

  const conBonus = (batter.con - 70) * 1.1;
  const sweetMs = (tuning.sweetSpotWindowMs + conBonus) * stanceCfg.windowMult;
  const maxContactMs = sweetMs * 2.15;

  // Check Steal resolution on this pitch first if batting had armed steal and swings/misses
  if (absMs > maxContactMs || aimErr > 0.46) {
    const reason = absMs > maxContactMs ? (timeDeltaMs < 0 ? '太早揮棒' : '太晚揮棒') : '偏離球心';
    resolveMissAndOptionalSteal(reason);
    return;
  }

  // Contact!
  const timingQuality = Math.max(0, 1 - absMs / maxContactMs);
  const aimQuality = Math.max(0, 1 - aimErr / 0.46);
  const quality = forcePerfect ? 0.98 : Math.min(1, timingQuality * 0.68 + aimQuality * 0.32);

  const powFactor = 0.88 + (batter.pow - 65) * 0.006;
  const timingSign = forcePerfect ? (Math.random() - 0.5) * 0.25 : (timeDeltaMs / maxContactMs);
  const sprayAngle = THREE.MathUtils.clamp(timingSign * 0.92, -0.95, 0.95);

  let exitMps;
  let launchDeg;
  if (state.stance === 'bunt') {
    exitMps = 13 + quality * 9; // Soft infield bunt!
    launchDeg = 6 + Math.random() * 8;
  } else {
    exitMps = (26 + quality * 24) * stanceCfg.powerMult * powFactor * tuning.powerBoost;
    launchDeg = forcePerfect
      ? 30 + Math.random() * 4
      : THREE.MathUtils.clamp(11 + quality * 24 + (cursorWorldY - p.targetY) * -26, 4, 52);
  }

  const payload = {
    stance: state.stance,
    quality,
    exitMps,
    launchDeg,
    sprayAngle,
    pos: [stadium.ball.position.x, stadium.ball.position.y, stadium.ball.position.z],
  };

  if (state.playMode === 'online') {
    net.send({ type: 'swing_exec', payload });
  }
  applySyncedSwing(payload);
}

function executeCpuSwing(plan) {
  if (!state.pitch || state.swingSwungThisPitch) return;
  state.swingActive = true;
  state.swingTimer = 0;
  state.swingSwungThisPitch = true;

  const batter = getCurrentBatter(state.match);
  const stanceCfg = SWING_STANCES[plan.stance] || SWING_STANCES.normal;
  const absMs = Math.abs(plan.timingErrMs);
  const maxContactMs = (tuning.sweetSpotWindowMs + (batter.con - 70) * 1.1) * stanceCfg.windowMult * 2.1;

  if (absMs > maxContactMs) {
    resolveMissAndOptionalSteal('電腦揮空');
    return;
  }

  const quality = Math.max(0.25, Math.min(0.96, 1 - absMs / maxContactMs));
  const powFactor = 0.88 + (batter.pow - 65) * 0.006;
  const sprayAngle = THREE.MathUtils.clamp((plan.timingErrMs / maxContactMs) * 0.88, -0.92, 0.92);
  const exitMps = plan.stance === 'bunt'
    ? 13 + quality * 8
    : (25 + quality * 23) * stanceCfg.powerMult * powFactor * tuning.powerBoost;
  const launchDeg = plan.stance === 'bunt' ? 8 : THREE.MathUtils.clamp(12 + quality * 22, 6, 46);

  applySyncedSwing({
    stance: plan.stance,
    quality,
    exitMps,
    launchDeg,
    sprayAngle,
    pos: [stadium.ball.position.x, stadium.ball.position.y, stadium.ball.position.z],
  });
}

function applySyncedSwing(payload) {
  state.swingActive = true;
  state.swingTimer = 0;
  state.armedStealBase = -1;
  state.remoteStealBase = -1;

  const launchRad = THREE.MathUtils.degToRad(payload.launchDeg);
  const vx = Math.sin(payload.sprayAngle) * Math.cos(launchRad) * payload.exitMps;
  const vy = Math.sin(launchRad) * payload.exitMps;
  const vz = -Math.cos(payload.sprayAngle) * Math.cos(launchRad) * payload.exitMps;

  state.batted = {
    stance: payload.stance,
    pos: new THREE.Vector3(...payload.pos),
    vel: new THREE.Vector3(vx, vy, vz),
    exitKmh: payload.exitMps * 3.6,
    sprayAngle: payload.sprayAngle,
    quality: payload.quality,
    isFoul: Math.abs(payload.sprayAngle) > Math.PI * 0.255,
    resolved: false,
    flightTime: 0,
  };

  state.subState = 'ball_in_flight';
  stadium.strikeZone.pitchMarker.visible = false;

  const battingModel = state.match.teams[getBattingSide(state.match)].model;
  audio.playBatCrack(payload.quality, battingModel === 'gundam' ? 'metal' : 'wood');
  vfx.play('sparks', { position: payload.pos, count: payload.quality > 0.72 ? 22 : 10 });
  if (payload.quality > 0.78 && payload.stance !== 'bunt') {
    vfx.play('ring', { position: payload.pos, count: 1 });
    state.hitStopTimer = 0.055;
    feedback.trigger({ strength: 0.22, duration: 0.24, fovKick: 4.5 });
    if (!state.batted.isFoul) audio.playNoDoubterGasp();
  } else {
    feedback.trigger({ strength: 0.08, duration: 0.12, fovKick: 1.4 });
  }
}

function resolveMissAndOptionalSteal(reason) {
  audio.playSwingMiss();
  if (!isAuthoritative()) return; // Guest waits for host's authoritative pitch_resolved

  const stealBase = isLocalBatting() ? state.armedStealBase : state.remoteStealBase;
  state.armedStealBase = -1;
  state.remoteStealBase = -1;

  const res = applySwingMiss(state.match, reason);
  let title = res.title;
  let sub = res.sub;

  if (!res.halfChanged && !res.gameEnded && stealBase >= 0) {
    const sRes = resolveStealAttempt(state.match, stealBase, state.pitch);
    if (sRes) {
      title = sRes.safe ? `盜壘成功 SAFE! (${sRes.toBase}B)` : '盜壘遭阻殺 OUT!';
      sub = `${sRes.runnerName} · ${res.sub}`;
      audio.playSafeOutChime(sRes.safe);
    }
  }

  broadcastPitchResolution(title, sub, 'miss', 'miss');
}

function resolveNoSwingAndOptionalSteal() {
  audio.playCatcherMittPop();
  if (!isAuthoritative()) return;

  const stealBase = isLocalBatting() ? state.armedStealBase : state.remoteStealBase;
  state.armedStealBase = -1;
  state.remoteStealBase = -1;

  const res = applyPitchNoSwing(state.match, state.pitch.isStrike);
  let title = res.title;
  let sub = res.sub;
  let variant = res.outcome === 'walk' ? 'hit' : 'miss';

  if (!res.halfChanged && !res.gameEnded && res.outcome !== 'walk' && stealBase >= 0) {
    const sRes = resolveStealAttempt(state.match, stealBase, state.pitch);
    if (sRes) {
      title = sRes.safe ? `🏃 盜壘成功 SAFE! (${sRes.toBase}B)` : '🚫 盜壘遭阻殺 OUT!';
      sub = `${sRes.runnerName} · ${res.sub}`;
      variant = sRes.safe ? 'hit' : 'miss';
      audio.playSafeOutChime(sRes.safe);
    }
  } else if (res.outcome === 'walk') {
    audio.playSafeOutChime(true);
  }

  broadcastPitchResolution(title, sub, variant, res.outcome === 'walk' ? 'walk' : 'mitt');
}

function broadcastPitchResolution(title, sub, variant, sound) {
  if (state.playMode === 'online') {
    net.send({ type: 'pitch_resolved', match: state.match, title, sub, variant, sound });
  }
  showCallout(title, sub, variant, 1.6);
  stadium.updateJumbotron(title, sub, variant === 'hit' ? '#38bdf8' : '#f87171');
  finishPlayPause(1.35);
  syncVisualsFromMatch();
  if (state.match.finished) endMatch();
}

function resolveBattedBall(distMeters, clearedWall) {
  const b = state.batted;
  if (!b || b.resolved) return;
  b.resolved = true;

  if (!isAuthoritative()) {
    // Guest waits for host's authoritative state_sync, but still enjoys HR fireworks locally!
    if (!b.isFoul && clearedWall) {
      audio.playHomeRunCheer(distMeters >= 135);
      state.fireworksTimer = 2.4;
      state.crowdCheerTimer = 3.0;
    }
    finishPlayPause(clearedWall ? 2.4 : 1.5);
    return;
  }

  let title = '';
  let sub = '';
  let variant = 'hit';

  if (b.isFoul) {
    const res = applyFoulBall(state.match, distMeters);
    title = res.title;
    sub = res.sub;
    variant = 'miss';
  } else if (clearedWall) {
    const res = applyFairBall(state.match, 'homerun', distMeters);
    const isMonster = distMeters >= 135;
    title = res.title;
    sub = `${Math.round(distMeters)}m · ${Math.round(b.exitKmh)} km/h (+${res.runs}分)`;
    variant = 'hr';
    audio.playHomeRunCheer(isMonster);
    state.fireworksTimer = isMonster ? 2.8 : 2.2;
    state.crowdCheerTimer = isMonster ? 3.4 : 2.8;
  } else {
    // Determine Hit vs Out realistically using distance, stance, and batter speed!
    const batter = getCurrentBatter(state.match);
    let hitType = 'groundout';
    if (b.stance === 'bunt') {
      const hasRunners = state.match.bases.some(Boolean);
      const beatThrowProb = 0.25 + (batter.spd - 65) * 0.015;
      if (Math.random() < beatThrowProb) hitType = 'single';
      else hitType = (hasRunners && state.match.outs < 2) ? 'sac_bunt' : 'groundout';
    } else if (distMeters >= 88) {
      hitType = Math.random() < 0.72 ? 'triple' : 'flyout';
    } else if (distMeters >= 66) {
      hitType = Math.random() < 0.68 ? 'double' : 'flyout';
    } else if (distMeters >= 34) {
      hitType = Math.random() < (0.58 + (batter.con - 70) * 0.008) ? 'single' : 'flyout';
    } else {
      hitType = Math.random() < (0.28 + (batter.spd - 70) * 0.01) ? 'single' : 'groundout';
    }

    const res = applyFairBall(state.match, hitType, distMeters);
    title = res.title;
    sub = `${Math.round(distMeters)}m${res.runs > 0 ? ` · 得分 +${res.runs}！` : ''}`;
    variant = (hitType === 'flyout' || hitType === 'groundout') ? 'miss' : 'hit';
    audio.playSafeOutChime(variant === 'hit');
  }

  if (state.playMode === 'online') {
    net.send({ type: 'state_sync', match: state.match });
    net.send({ type: 'pitch_resolved', match: state.match, title, sub, variant, sound: '' });
  }

  showCallout(title, sub, variant, clearedWall ? 2.5 : 1.7);
  stadium.updateJumbotron(title, sub, variant === 'hr' ? '#fde047' : (variant === 'hit' ? '#38bdf8' : '#f87171'));
  finishPlayPause(clearedWall ? 2.4 : 1.5);
  syncVisualsFromMatch();
  if (state.match.finished) endMatch();
}

function finishPlayPause(duration) {
  // Reveal actual pitch type & speed on radar after the pitch completes
  if (state.pitch) {
    elRadarType.textContent = state.pitch.name;
    elRadarSpeed.textContent = `${Math.round(state.pitch.speedKmh)} km/h`;
  }
  stadium.strikeZone.pitchMarker.visible = false;
  stadium.ball.visible = false;
  stadium.ballShadow.visible = false;
  state.subState = 'result_pause';
  state.stateTimer = duration;
}

// Event Listeners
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
  if (state.phase === 'playing' && isLocalBatting()) {
    triggerLocalSwing(false);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase !== 'playing' && state.playMode === 'cpu') startCpuMatch();
    else if (state.phase === 'playing' && isLocalBatting()) triggerLocalSwing(false);
  } else if (e.key === '1') {
    if (isLocalBatting()) setStance('bunt');
    else requestPitch('strike');
  } else if (e.key === '2') {
    if (isLocalBatting()) setStance('normal');
    else requestPitch('ball');
  } else if (e.key === '3') {
    if (isLocalBatting()) setStance('power');
  } else if ((e.key === 'a' || e.key === 'A') && state.phase === 'playing' && isLocalPitching()) {
    requestPitch('strike');
  } else if ((e.key === 'd' || e.key === 'D') && state.phase === 'playing' && isLocalPitching()) {
    requestPitch('ball');
  } else if (e.key === 'c' || e.key === 'C') {
    setMyModel(state.myModel === 'gundam' ? 'kid' : 'gundam');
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

elModeCpu.addEventListener('click', () => setLobbyMode('cpu'));
elModeOnline.addEventListener('click', () => setLobbyMode('online'));
elCharGundam.addEventListener('click', () => setMyModel('gundam'));
elCharKid.addEventListener('click', () => setMyModel('kid'));
elHudCharBtn.addEventListener('click', () => setMyModel(state.myModel === 'gundam' ? 'kid' : 'gundam'));
elStart.addEventListener('click', () => startCpuMatch());

elBtnMenu.addEventListener('click', () => {
  state.phase = 'title';
  elCard.classList.remove('hidden');
  elActionDock.classList.add('hidden');
  elDiamondPanel.classList.add('hidden');
  elRadar.classList.add('hidden');
});

elMute.addEventListener('click', () => {
  audio.unlock();
  const muted = audio.toggleMute();
  elMute.textContent = muted ? '🔇' : '🔊';
});

elBaseBtns.forEach((btn, idx) => {
  btn.addEventListener('click', () => handleBaseClick(idx));
});

Object.entries(elStanceBtns).forEach(([k, btn]) => {
  btn.addEventListener('click', () => setStance(k));
});

elBtnSwing.addEventListener('click', () => triggerLocalSwing(false));
elBtnPitchStrike.addEventListener('click', () => requestPitch('strike'));
elBtnPitchBall.addEventListener('click', () => requestPitch('ball'));

// Online Room Controls (PC <-> iPad)
elBtnHost.addEventListener('click', async () => {
  audio.unlock();
  elBtnHost.disabled = true;
  try {
    const code = await net.hostRoom();
    elHostRoomCode.textContent = code;
    elHostRoomBox.classList.remove('hidden');
  } catch {}
  elBtnHost.disabled = false;
});

elBtnCopyLink.addEventListener('click', () => {
  const code = elHostRoomCode.textContent.trim();
  const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
  navigator.clipboard?.writeText(url).then(() => {
    elBtnCopyLink.textContent = '✅ 已複製！';
    setTimeout(() => { elBtnCopyLink.textContent = '📋 複製連結'; }, 1800);
  }).catch(() => {
    elNetStatus.textContent = `邀請連結：${url}`;
  });
});

elBtnJoin.addEventListener('click', async () => {
  audio.unlock();
  const code = elInputRoomCode.value.trim();
  if (!code) {
    elNetStatus.textContent = '請先輸入 4 碼房號';
    return;
  }
  elBtnJoin.disabled = true;
  try {
    await net.joinRoom(code);
  } catch {}
  elBtnJoin.disabled = false;
});

// Auto-fill ?room=XXXX when opened on iPad via invite link!
const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom) {
  setLobbyMode('online');
  elInputRoomCode.value = urlRoom.replace(/\D/g, '').slice(0, 6);
  elNetStatus.textContent = `已偵測到房間 ${elInputRoomCode.value}，點擊「加入對戰」立即連線！`;
}

// Restore saved character model
try {
  const saved = window.localStorage.getItem('hrd_character');
  setMyModel(saved === 'kid' ? 'kid' : 'gundam');
} catch {
  setMyModel('gundam');
}
syncVisualsFromMatch();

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

  if (state.hitStopTimer > 0) {
    state.hitStopTimer -= rawDt;
    renderer.render(scene, camera);
    return;
  }

  const dt = rawDt;

  // Keyboard aim reticle
  const aimSpeed = 1.15;
  if (state.keys.has('ArrowLeft')) state.aimX -= aimSpeed * dt;
  if (state.keys.has('ArrowRight')) state.aimX += aimSpeed * dt;
  if (state.keys.has('ArrowUp')) state.aimY += aimSpeed * dt;
  if (state.keys.has('ArrowDown')) state.aimY -= aimSpeed * dt;
  state.aimX = THREE.MathUtils.clamp(state.aimX, -0.34, 0.34);
  state.aimY = THREE.MathUtils.clamp(state.aimY, -0.34, 0.34);
  stadium.strikeZone.reticle.position.set(state.aimX, state.aimY, 0.04);
  stadium.strikeZone.reticle.visible = state.phase === 'playing' && isLocalBatting();

  stadium.clouds.rotation.y += dt * 0.004;

  // Base runners gentle lead-off bounce
  stadium.baseRunners.forEach((r, idx) => {
    if (r.visible) r.position.y = 0.04 + Math.abs(Math.sin(now * 0.006 + idx)) * 0.14;
  });

  if (state.calloutTimer > 0) {
    state.calloutTimer -= dt;
    if (state.calloutTimer <= 0) elCallout.classList.add('hidden');
  }

  if (state.fireworksTimer > 0) {
    state.fireworksTimer -= dt;
    if (Math.random() < dt * 7) {
      vfx.play('burst', {
        position: [(Math.random() - 0.5) * 90, 22 + Math.random() * 24, -112 - Math.random() * 18],
        count: 16,
      });
    }
  }

  if (state.crowdCheerTimer > 0) {
    state.crowdCheerTimer -= dt;
    stadium.crowdMesh.position.y = Math.abs(Math.sin(now * 0.018)) * 0.45;
  } else {
    stadium.crowdMesh.position.y *= 0.85;
  }

  // Batter swing animation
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

  // Gundam backpack thruster flare
  if (stadium.batter.thrusters && stadium.batter.thrusters.length) {
    const boost = state.swingActive || state.fireworksTimer > 0;
    const pulseScale = boost ? 1.45 + Math.sin(now * 0.05) * 0.35 : 0.65 + Math.sin(now * 0.015) * 0.12;
    stadium.batter.thrusters.forEach((flame) => {
      flame.scale.set(1, pulseScale, 1);
      flame.material.opacity = boost ? 0.92 : 0.38;
      flame.material.color.setHex(boost ? 0xf97316 : 0x38bdf8);
    });
  }

  // Gameplay State Machine
  if (state.phase === 'playing') {
    if (state.subState === 'await_pitch') {
      // If CPU is pitching, auto-decide pitch or pickoff after brief beat
      if (state.playMode === 'cpu' && isLocalBatting()) {
        state.stateTimer -= dt;
        if (state.stateTimer <= 0) {
          const decision = cpuChoosePitch(state.match);
          if (decision.action === 'pickoff') executePickoff(decision.baseIdx);
          else launchPitch(decision.zoneChoice);
        }
      }
    } else if (state.subState === 'pickoff_throw' && state.pickoff) {
      const pk = state.pickoff;
      pk.elapsed += dt;
      const t = Math.min(1, pk.elapsed / pk.duration);
      stadium.ball.position.lerpVectors(pk.start, pk.end, t);
      stadium.ball.position.y += Math.sin(t * Math.PI) * 1.4;
      stadium.ballShadow.position.set(stadium.ball.position.x, 0.05, stadium.ball.position.z);
      if (t >= 1) {
        state.match = pk.updatedMatch;
        const r = pk.result;
        const title = r.out ? `🔥 牽制出局 OUT! (${r.base}B)` : `安全回壘 SAFE (${r.base}B)`;
        const sub = r.out ? `${r.runnerName} 離壘太遠遭牽制！` : `${r.runnerName} 驚險撲回壘包`;
        audio.playSafeOutChime(!r.out);
        showCallout(title, sub, r.out ? 'hr' : 'hit', 1.5);
        stadium.updateJumbotron(r.out ? 'PICKED OFF!' : 'SAFE!', `${r.base}B`, r.out ? '#fde047' : '#38bdf8');
        state.pickoff = null;
        finishPlayPause(1.3);
        syncVisualsFromMatch();
        if (state.match.finished) endMatch();
      }
    } else if (state.subState === 'windup') {
      state.stateTimer -= dt;
      const wp = 1 - Math.max(0, state.stateTimer / 0.72);
      stadium.pitcher.armPivot.rotation.x = -wp * Math.PI * 1.1;
      stadium.pitcher.leftLeg.position.y = 0.44 + Math.sin(wp * Math.PI) * 0.32;
      if (state.stateTimer <= 0) releasePitch();
    } else if (state.subState === 'pitching' && state.pitch) {
      const p = state.pitch;
      p.elapsed += dt;
      const t = p.elapsed / p.duration;

      stadium.pitcher.armPivot.rotation.x = THREE.MathUtils.lerp(-Math.PI * 1.1, 0.9, Math.min(1, t * 2.5));
      stadium.pitcher.leftLeg.position.y = 0.44;

      const x = THREE.MathUtils.lerp(p.startX, p.targetX, t) + Math.sin(t * Math.PI) * p.curveX;
      const y = THREE.MathUtils.lerp(p.startY, p.targetY, t) + Math.sin(t * Math.PI) * 0.32 - t * t * p.drop * 0.35;
      const z = THREE.MathUtils.lerp(p.startZ, p.targetZ, t);

      stadium.ball.position.set(x, Math.max(0.12, y), z);
      stadium.ball.rotation.x += dt * 42;
      stadium.ballShadow.position.set(x, 0.05, z);
      ballTrail.push(stadium.ball.position, camera);

      if (stadium.strikeZone.pitchMarker.visible) {
        const ringScale = Math.max(0.4, 2.6 - t * 1.65);
        stadium.strikeZone.timingRing.scale.setScalar(ringScale);
        const isSweet = Math.abs(p.elapsed - p.duration) * 1000 <= tuning.sweetSpotWindowMs;
        stadium.strikeZone.timingRing.material.color.setHex(isSweet ? 0xfde047 : (p.isStrike ? 0x38bdf8 : 0xf472b6));
      }

      // CPU Batting Trigger right around plate arrival
      if (state.cpuBatPlan && state.cpuBatPlan.willSwing && !state.cpuSwingFired) {
        const triggerTime = p.duration + state.cpuBatPlan.timingErrMs / 1000;
        if (p.elapsed >= Math.max(p.duration * 0.72, triggerTime)) {
          state.cpuSwingFired = true;
          executeCpuSwing(state.cpuBatPlan);
        }
      }

      if (state.subState === 'pitching' && p.elapsed > p.duration + 0.24) {
        resolveNoSwingAndOptionalSteal();
      }
    } else if (state.subState === 'ball_in_flight' && state.batted) {
      const b = state.batted;
      b.flightTime += dt;
      b.vel.multiplyScalar(Math.pow(0.9965, dt * 60));
      b.vel.y -= 9.55 * dt;
      b.pos.addScaledVector(b.vel, dt);

      stadium.ball.position.copy(b.pos);
      stadium.ball.rotation.x -= dt * 36;
      stadium.ballShadow.position.set(b.pos.x, 0.05, b.pos.z);
      ballTrail.push(stadium.ball.position, camera);

      const horizDist = Math.hypot(b.pos.x, b.pos.z);
      const horizAngle = Math.atan2(b.pos.x, -b.pos.z);
      const wallDist = wallDistanceAtAngle(horizAngle);

      if (!b.isFoul && horizDist >= wallDist && b.pos.y >= 3.4) {
        const carryDist = horizDist + Math.max(4, (b.pos.y - 3.4) * 1.45);
        resolveBattedBall(carryDist, true);
      } else if (b.pos.y <= 0.14 || b.flightTime > 5.6) {
        b.pos.y = 0.14;
        stadium.ball.position.y = 0.14;
        resolveBattedBall(horizDist, false);
      }
    } else if (state.subState === 'result_pause') {
      state.stateTimer -= dt;
      if (state.stateTimer <= 0 && !state.match.finished) {
        state.subState = 'await_pitch';
        state.stateTimer = 0.75;
        syncVisualsFromMatch();
      }
    }
  } else {
    stadium.pitcher.armPivot.rotation.x = Math.sin(now * 0.002) * 0.12;
  }

  // Camera Choreography
  const targetCamPos = BASE_CAM_POS.clone();
  const targetCamLook = BASE_CAM_LOOK.clone();

  if (state.phase === 'title') {
    targetCamPos.set(Math.sin(now * 0.00035) * 3.2, 2.55, 6.2);
    targetCamLook.set(0, 2.2, -32);
  } else if (state.subState === 'pickoff_throw' && state.pickoff) {
    targetCamPos.set(0, 4.5, 4.5);
    targetCamLook.copy(stadium.ball.position);
  } else if (
    tuning.cameraFollow &&
    (state.subState === 'ball_in_flight' || (state.subState === 'result_pause' && state.batted && !state.batted.isFoul)) &&
    state.batted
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
          z: state.match.score.away * 2,
        },
      },
      phase: state.phase,
      playMode: state.playMode,
      inning: state.match.inning,
      half: state.match.half,
      score: state.match.score,
      outs: state.match.outs,
      balls: state.match.balls,
      strikes: state.match.strikes,
      stance: state.stance,
      character: state.myModel,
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
    if (action.type === 'start' || action.type === 'restart') startCpuMatch();
    else if (action.type === 'character') setMyModel(action.character);
    else if (action.type === 'stance') setStance(action.stance);
    else if (action.type === 'pitch') requestPitch(action.zoneChoice || 'strike');
    else if (action.type === 'base') handleBaseClick(Number(action.baseIdx) || 0);
    else if (action.type === 'swing') {
      if (state.phase !== 'playing') startCpuMatch();
      if (state.subState !== 'pitching') {
        launchPitch('strike');
        releasePitch();
        state.pitch.elapsed = state.pitch.duration;
        stadium.ball.position.set(state.pitch.targetX, state.pitch.targetY, 0);
      }
      triggerLocalSwing(Boolean(action.perfect));
    }
  },
  runSelfTests() {
    const m = state.match;
    const fairOk = m.teams.away.totalRating === m.teams.home.totalRating;
    return {
      passed: fairOk && wallDistanceAtAngle(0) === 116,
      checks: {
        fairTeamRatings: fairOk,
        awayTotal: m.teams.away.totalRating,
        homeTotal: m.teams.home.totalRating,
      },
    };
  },
  tuning: {
    get() { return { ...tuning }; },
    set(patch) {
      if (patch && typeof patch === 'object') {
        for (const [k, v] of Object.entries(patch)) {
          if (k in tuning) tuning[k] = v;
        }
      }
      return { ...tuning };
    },
  },
};
