// 3-Inning Baseball Match Engine (Fair Random Rosters, BSO Rules, Steal/Pickoff, Pitch/Swing Stances, CPU AI)

export const MAX_INNINGS = 3;

export const SWING_STANCES = {
  bunt:   { id: 'bunt',   label: '短打',     windowMult: 1.45, powerMult: 0.32, aimBonus: 0.22 },
  normal: { id: 'normal', label: '正常',     windowMult: 0.96, powerMult: 0.95, aimBonus: 0.0 },
  power:  { id: 'power',  label: '全力一擊', windowMult: 0.64, powerMult: 1.15, aimBonus: -0.08 },
};

export const PITCH_OPTIONS = {
  fast_strike:   { id: 'fast_strike',   category: 'fast',     label: '快速好球',   speedKmh: [148, 162], drop: 0.14, curveX: 0.04, zone: 'strike' },
  slow_strike:   { id: 'slow_strike',   category: 'slow',     label: '慢速好球',   speedKmh: [110, 125], drop: 0.42, curveX: -0.12, zone: 'strike' },
  fast_ball:     { id: 'fast_ball',     category: 'fast',     label: '快速壞球',   speedKmh: [148, 162], drop: 0.14, curveX: 0.05, zone: 'ball' },
  slow_ball:     { id: 'slow_ball',     category: 'slow',     label: '慢速壞球',   speedKmh: [110, 125], drop: 0.46, curveX: -0.14, zone: 'ball' },
  fast_breaking: { id: 'fast_breaking', category: 'breaking', label: '快速變化球', speedKmh: [134, 146], drop: 0.56, curveX: 0.44, zone: 'random' },
  slow_breaking: { id: 'slow_breaking', category: 'breaking', label: '慢速變化球', speedKmh: [114, 128], drop: 0.78, curveX: 0.50, zone: 'random' },
};

const FIRST_NAMES = ['翔太', '大樹', '冠宇', '子豪', '柏融', '智勝', '家正', '傑憲', '念庭', '宗哲', '峻岳', '若熙', '古林', '安可', '立農', '承飛', '威晨', '岳東'];

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

function randInt(min, max) {
  return Math.floor(randRange(min, max + 1));
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates two 9-batter rosters + ace pitchers with randomized individual archetypes
 * while guaranteeing FAIRNESS: both teams have the EXACT same total stat budget!
 */
export function generateFairTeams(awayModel = 'gundam', homeModel = 'kid') {
  // 9 balanced archetype templates (sum of POW+CON+SPD = 210 per slot, total = 1890 per team)
  const templates = [
    { role: '快腿開路', pow: 55, con: 75, spd: 85 },
    { role: '巧打助攻', pow: 60, con: 82, spd: 73 },
    { role: '全能核心', pow: 80, con: 78, spd: 67 },
    { role: '不動四棒', pow: 90, con: 70, spd: 55 },
    { role: '長打重砲', pow: 85, con: 68, spd: 62 },
    { role: '關鍵安打', pow: 70, con: 76, spd: 69 },
    { role: '速度威脅', pow: 62, con: 70, spd: 83 },
    { role: '鐵捕強肩', pow: 72, con: 68, spd: 60 },
    { role: '九棒伏兵', pow: 58, con: 73, spd: 79 },
  ];

  // Apply paired zero-sum random perturbations so each match feels fresh yet 100% fair
  const names = shuffle(FIRST_NAMES);

  function buildLineup(nameOffset) {
    const order = shuffle(templates);
    const batters = order.map((tpl, idx) => {
      const targetSum = tpl.pow + tpl.con + tpl.spd;
      const d1 = randInt(-5, 5);
      const d2 = randInt(-5, 5);
      const pow = Math.max(50, Math.min(95, tpl.pow + d1));
      const con = Math.max(50, Math.min(95, tpl.con + d2));
      const spd = targetSum - pow - con;
      return {
        id: `b${idx + 1}`,
        order: idx + 1,
        name: names[(nameOffset + idx) % names.length],
        role: tpl.role,
        pow,
        con,
        spd,
      };
    });
    const pDelta = randInt(-5, 5);
    const pitcher = {
      name: `${names[(nameOffset + 7) % names.length]}(投)`,
      vel: 78 + pDelta,   // 球威
      ctrl: 78 - pDelta,  // 控球 (zero-sum = 156)
    };
    const totalRating = batters.reduce((s, b) => s + b.pow + b.con + b.spd, 0) + pitcher.vel + pitcher.ctrl;
    return { batters, pitcher, totalRating };
  }

  const away = buildLineup(0);
  const home = buildLineup(9);

  return {
    away: {
      name: awayModel === 'gundam' ? '鋼彈戰隊' : 'OWL 客隊',
      model: awayModel,
      ...away,
      batterIdx: 0,
    },
    home: {
      name: homeModel === 'kid' ? 'OWL 少年隊' : '鋼彈主隊',
      model: homeModel,
      ...home,
      batterIdx: 0,
    },
  };
}

export function createInitialMatch(awayModel = 'gundam', homeModel = 'kid') {
  const teams = generateFairTeams(awayModel, homeModel);
  return {
    inning: 1,
    half: 'top', // 'top' = away bats / home pitches; 'bottom' = home bats / away pitches
    outs: 0,
    balls: 0,
    strikes: 0,
    bases: [null, null, null], // [1B, 2B, 3B] -> null or batter object
    score: { away: 0, home: 0 },
    inningScores: { away: [0, 0, 0], home: [0, 0, 0] },
    teams,
    winner: null, // null | 'away' | 'home' | 'draw'
    finished: false,
    lastEvent: '比賽開始！3局決勝負',
  };
}

export function getBattingSide(match) {
  return match.half === 'top' ? 'away' : 'home';
}

export function getPitchingSide(match) {
  return match.half === 'top' ? 'home' : 'away';
}

export function getCurrentBatter(match) {
  const side = getBattingSide(match);
  const team = match.teams[side];
  return team.batters[team.batterIdx % team.batters.length];
}

export function getCurrentPitcher(match) {
  const side = getPitchingSide(match);
  return match.teams[side].pitcher;
}

/**
 * Generates a pitch from the 6 pitcher options:
 * fast_strike, slow_strike, fast_ball, slow_ball, fast_breaking (random S/B), slow_breaking (random S/B).
 */
export function generatePitchSpec(pitchType, pitcher, pitchSpeedScale = 1.0) {
  const opt = PITCH_OPTIONS[pitchType] || PITCH_OPTIONS.fast_strike;

  const velBonus = ((pitcher?.vel ?? 78) - 75) * 0.35;
  const speedKmh = (randRange(opt.speedKmh[0], opt.speedKmh[1]) + velBonus) * pitchSpeedScale;
  const speedMps = speedKmh / 3.6;
  const duration = 18.44 / speedMps;

  // Breaking balls randomly become Strike or Ball (slightly weighted by pitcher control)
  let isStrike;
  if (opt.zone === 'strike') isStrike = true;
  else if (opt.zone === 'ball') isStrike = false;
  else {
    const ctrlBias = ((pitcher?.ctrl ?? 78) - 75) * 0.006;
    isStrike = Math.random() < (0.52 + ctrlBias);
  }

  let targetX;
  let targetY;

  if (isStrike) {
    // Inside strike zone: x in [-0.27, 0.27], y in [0.78, 1.32]
    targetX = randRange(-0.27, 0.27);
    targetY = randRange(0.78, 1.32);
  } else {
    // Outside strike zone (chase pitch!)
    const side = Math.floor(Math.random() * 4);
    if (side === 0) { // High
      targetX = randRange(-0.28, 0.28);
      targetY = randRange(1.48, 1.62);
    } else if (side === 1) { // Low in dirt
      targetX = randRange(-0.28, 0.28);
      targetY = randRange(0.46, 0.62);
    } else if (side === 2) { // Outside right
      targetX = randRange(0.40, 0.52);
      targetY = randRange(0.75, 1.35);
    } else { // Inside left
      targetX = randRange(-0.52, -0.40);
      targetY = randRange(0.75, 1.35);
    }
  }

  return {
    pitchType: opt.id,
    zoneChoice: isStrike ? 'strike' : 'ball',
    isStrike,
    category: opt.category,
    name: opt.zone === 'random' ? `${opt.label} (${isStrike ? '好球' : '壞球'})` : opt.label,
    shortName: opt.label,
    speedKmh,
    duration,
    startX: -0.25,
    startY: 1.78,
    startZ: -17.6,
    targetX,
    targetY,
    targetZ: 0,
    drop: opt.drop,
    curveX: opt.curveX * (Math.random() < 0.5 ? 1 : -1),
  };
}

function advanceBatter(match) {
  const side = getBattingSide(match);
  match.teams[side].batterIdx = (match.teams[side].batterIdx + 1) % match.teams[side].batters.length;
  match.balls = 0;
  match.strikes = 0;
}

function addRuns(match, runs) {
  if (runs <= 0) return;
  const side = getBattingSide(match);
  match.score[side] += runs;
  const idx = Math.min(MAX_INNINGS - 1, match.inning - 1);
  match.inningScores[side][idx] = (match.inningScores[side][idx] || 0) + runs;
}

function checkWalkOff(match) {
  if (match.inning >= MAX_INNINGS && match.half === 'bottom' && match.score.home > match.score.away) {
    match.finished = true;
    match.winner = 'home';
    return true;
  }
  return false;
}

export function recordOut(match, reason) {
  match.outs += 1;
  match.lastEvent = reason;
  if (match.outs >= 3) {
    return endHalfInning(match);
  }
  return { halfChanged: false, gameEnded: false };
}

export function endHalfInning(match) {
  match.outs = 0;
  match.balls = 0;
  match.strikes = 0;
  match.bases = [null, null, null];

  if (match.half === 'top') {
    // If end of 3rd top and Home is already leading, Home wins immediately!
    if (match.inning >= MAX_INNINGS && match.score.home > match.score.away) {
      match.finished = true;
      match.winner = 'home';
      match.lastEvent = '三局上結束，主隊領先提前獲勝！';
      return { halfChanged: true, gameEnded: true };
    }
    match.half = 'bottom';
    match.lastEvent = `攻守交換！進入第 ${match.inning} 局下`;
    return { halfChanged: true, gameEnded: false };
  }

  // End of bottom half
  if (match.inning >= MAX_INNINGS) {
    match.finished = true;
    if (match.score.away > match.score.home) match.winner = 'away';
    else if (match.score.home > match.score.away) match.winner = 'home';
    else match.winner = 'draw';
    match.lastEvent = '三局正規賽結束！';
    return { halfChanged: true, gameEnded: true };
  }

  match.inning += 1;
  match.half = 'top';
  match.lastEvent = `攻守交換！進入第 ${match.inning} 局上`;
  return { halfChanged: true, gameEnded: false };
}

export function applyPitchNoSwing(match, isStrike) {
  if (isStrike) {
    match.strikes += 1;
    if (match.strikes >= 3) {
      advanceBatter(match);
      const res = recordOut(match, '三振出局！(未出棒)');
      return { outcome: 'strikeout', title: '三振出局！', sub: '好球進壘', ...res };
    }
    return { outcome: 'strike', title: '好球 STRIKE', sub: `球數 ${match.balls} 壞 ${match.strikes} 好`, halfChanged: false, gameEnded: false };
  }

  match.balls += 1;
  if (match.balls >= 4) {
    const batter = getCurrentBatter(match);
    let runs = 0;
    // Force advance runners
    if (match.bases[0]) {
      if (match.bases[1]) {
        if (match.bases[2]) runs += 1;
        match.bases[2] = match.bases[1];
      }
      match.bases[1] = match.bases[0];
    }
    match.bases[0] = batter;
    addRuns(match, runs);
    advanceBatter(match);
    const walkOff = checkWalkOff(match);
    return {
      outcome: 'walk',
      title: runs > 0 ? '擠回致勝分！四壞保送' : '四壞球保送 WALK',
      sub: runs > 0 ? `滿壘擠回 +${runs} 分！` : '打者安全上一壘',
      runs,
      halfChanged: false,
      gameEnded: walkOff,
    };
  }
  return { outcome: 'ball', title: '壞球 BALL', sub: `球數 ${match.balls} 壞 ${match.strikes} 好`, halfChanged: false, gameEnded: false };
}

export function applySwingMiss(match, detail = '揮棒落空') {
  match.strikes += 1;
  if (match.strikes >= 3) {
    advanceBatter(match);
    const res = recordOut(match, '揮空三振出局！');
    return { outcome: 'strikeout', title: '三振出局！', sub: detail, ...res };
  }
  return { outcome: 'strike', title: '揮空 STRIKE', sub: `${detail} · ${match.balls}壞 ${match.strikes}好`, halfChanged: false, gameEnded: false };
}

export function applyFoulBall(match, distMeters) {
  if (match.strikes < 2) match.strikes += 1;
  return {
    outcome: 'foul',
    title: '界外球 FOUL',
    sub: `${Math.round(distMeters)}m · ${match.balls}壞 ${match.strikes}好`,
    halfChanged: false,
    gameEnded: false,
  };
}

/**
 * Applies a fair hit (single / double / triple / homerun / bunt_hit / groundout / flyout / sac_bunt)
 */
export function applyFairBall(match, hitType, distMeters) {
  const batter = getCurrentBatter(match);
  let runs = 0;

  if (hitType === 'homerun') {
    runs = 1 + match.bases.filter(Boolean).length;
    match.bases = [null, null, null];
    addRuns(match, runs);
    advanceBatter(match);
    const walkOff = checkWalkOff(match);
    return { outcome: 'homerun', runs, title: runs === 4 ? '滿貫全壘打!!' : (runs > 1 ? `${runs} 分全壘打!!` : '陽春全壘打!!'), halfChanged: false, gameEnded: walkOff };
  }

  if (hitType === 'triple' || hitType === 'double' || hitType === 'single') {
    const adv = hitType === 'triple' ? 3 : (hitType === 'double' ? 2 : 1);
    const nextBases = [null, null, null];
    for (let i = 2; i >= 0; i--) {
      const r = match.bases[i];
      if (!r) continue;
      // Fast runners (spd >= 78) take an extra base on single/double from 2B!
      const extra = (adv === 1 && i === 1 && r.spd >= 80) ? 1 : 0;
      const dest = i + adv + extra;
      if (dest >= 3) runs += 1;
      else nextBases[dest] = r;
    }
    nextBases[adv - 1] = batter;
    match.bases = nextBases;
    addRuns(match, runs);
    advanceBatter(match);
    const walkOff = checkWalkOff(match);
    const label = hitType === 'triple' ? '三壘安打 TRIPLE!' : (hitType === 'double' ? '二壘安打 DOUBLE!' : '一壘安打 SINGLE!');
    return { outcome: hitType, runs, title: label, halfChanged: false, gameEnded: walkOff };
  }

  if (hitType === 'sac_bunt') {
    // Batter is out at 1B, but all runners advance 1 base!
    const nextBases = [null, null, null];
    for (let i = 2; i >= 0; i--) {
      if (!match.bases[i]) continue;
      if (i === 2) runs += 1;
      else nextBases[i + 1] = match.bases[i];
    }
    match.bases = nextBases;
    advanceBatter(match);
    const res = recordOut(match, '觸擊犧牲打成功！');
    if (!res.halfChanged && runs > 0) addRuns(match, runs);
    const walkOff = !res.gameEnded && checkWalkOff(match);
    return { outcome: 'sac_bunt', runs: res.halfChanged ? 0 : runs, title: '犧牲觸擊推進！', halfChanged: res.halfChanged, gameEnded: res.gameEnded || walkOff };
  }

  // Flyout or Groundout
  advanceBatter(match);
  const label = hitType === 'flyout' ? '外野飛球接殺 OUT' : '內野滾地刺殺 OUT';
  const res = recordOut(match, label);
  return { outcome: hitType, runs: 0, title: label, halfChanged: res.halfChanged, gameEnded: res.gameEnded };
}

/**
 * Resolves a Steal attempt when batting team clicks a base (baseIdx 0=1B->2B, 1=2B->3B)
 */
export function resolveStealAttempt(match, baseIdx, pitchSpec) {
  if (baseIdx < 0 || baseIdx > 1) return null;
  const runner = match.bases[baseIdx];
  if (!runner || match.bases[baseIdx + 1]) return null; // Target base must be empty

  // Fastball makes catching steal easier; slow/breaking ball favors runner!
  const pitchFactor = pitchSpec?.category === 'fast' ? -0.10 : 0.08;
  const successProb = Math.max(0.28, Math.min(0.88, 0.50 + (runner.spd - 70) * 0.012 + pitchFactor));
  const safe = Math.random() < successProb;

  if (safe) {
    match.bases[baseIdx + 1] = runner;
    match.bases[baseIdx] = null;
    return {
      safe: true,
      fromBase: baseIdx + 1,
      toBase: baseIdx + 2,
      runnerName: runner.name,
      halfChanged: false,
      gameEnded: false,
    };
  }

  match.bases[baseIdx] = null;
  const res = recordOut(match, `${runner.name} 盜壘遭阻殺出局！`);
  return {
    safe: false,
    fromBase: baseIdx + 1,
    toBase: baseIdx + 2,
    runnerName: runner.name,
    ...res,
  };
}

/**
 * Resolves a Pickoff throw when pitching team clicks an occupied base (0=1B, 1=2B, 2=3B)
 */
export function resolvePickoffAttempt(match, baseIdx, opponentStealing = false) {
  if (baseIdx < 0 || baseIdx > 2) return null;
  const runner = match.bases[baseIdx];
  if (!runner) return null;

  const pitcher = getCurrentPitcher(match);
  // If opponent queued a steal on this base, pickoff catch probability jumps dramatically!
  let outProb = 0.22 + ((pitcher?.ctrl ?? 78) - runner.spd) * 0.005;
  if (opponentStealing) outProb += 0.42;
  outProb = Math.max(0.12, Math.min(0.82, outProb));

  const isOut = Math.random() < outProb;
  if (isOut) {
    match.bases[baseIdx] = null;
    const res = recordOut(match, `漂亮牽制！${runner.name} 離壘遭牽制出局！`);
    return { out: true, base: baseIdx + 1, runnerName: runner.name, ...res };
  }
  return { out: false, base: baseIdx + 1, runnerName: runner.name, halfChanged: false, gameEnded: false };
}

/** CPU AI Helpers */
export function cpuChoosePitch(match) {
  // Occasionally attempt pickoff if fast runner on 1B/2B
  if (match.bases[0] && match.bases[0].spd >= 76 && Math.random() < 0.18) {
    return { action: 'pickoff', baseIdx: 0 };
  }
  if (match.bases[1] && match.bases[1].spd >= 78 && Math.random() < 0.14) {
    return { action: 'pickoff', baseIdx: 1 };
  }
  // Strategic selection across all 6 pitch options based on BSO count
  if (match.balls >= 3) {
    const strikes = ['fast_strike', 'slow_strike', 'fast_breaking'];
    return { action: 'pitch', pitchType: strikes[Math.floor(Math.random() * strikes.length)] };
  }
  if (match.strikes === 2 && match.balls < 2) {
    const chase = ['fast_ball', 'slow_ball', 'fast_breaking', 'slow_breaking'];
    return { action: 'pitch', pitchType: chase[Math.floor(Math.random() * chase.length)] };
  }
  const allPitches = ['fast_strike', 'slow_strike', 'fast_ball', 'slow_ball', 'fast_breaking', 'slow_breaking'];
  return { action: 'pitch', pitchType: allPitches[Math.floor(Math.random() * allPitches.length)] };
}

export function cpuChooseBatPlan(match, pitchSpec) {
  const batter = getCurrentBatter(match);
  // Steal decision for CPU runner
  let stealBaseIdx = -1;
  if (match.bases[0] && !match.bases[1] && match.bases[0].spd >= 76 && Math.random() < 0.25) {
    stealBaseIdx = 0;
  } else if (match.bases[1] && !match.bases[2] && match.bases[1].spd >= 80 && Math.random() < 0.16) {
    stealBaseIdx = 1;
  }

  // Stance decision
  let stance = 'normal';
  if ((match.bases[0] || match.bases[1]) && match.outs < 2 && batter.pow < 66 && Math.random() < 0.35) {
    stance = 'bunt';
  } else if (batter.pow >= 80 && match.strikes < 2 && Math.random() < 0.38) {
    stance = 'power';
  }

  // Swing decision: usually swings at Strikes, sometimes chases Balls/Breaking
  const swingProb = pitchSpec.isStrike
    ? 0.80 + (batter.con - 70) * 0.004
    : (match.strikes === 2 ? 0.34 : 0.22) - (batter.con - 70) * 0.004;
  const willSwing = Math.random() < Math.max(0.12, Math.min(0.94, swingProb));

  // Realistic timing error (ms) so CPU batting average stays balanced
  const skillSpread = Math.max(68, 165 - (batter.con - 60) * 1.4);
  const timingErrMs = (Math.random() - 0.5) * 2 * skillSpread;

  return { stealBaseIdx, stance, willSwing, timingErrMs };
}
