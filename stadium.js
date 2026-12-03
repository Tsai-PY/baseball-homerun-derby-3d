// 3D Championship Baseball Stadium, Pitcher, Batter, Baseball & Dynamic Jumbotron
// Uses OpenGame's vendored Three.js and VisualKit.js (zero CDN).

import * as THREE from './vendor/three.module.min.js';
import {
  MaterialPreset,
  createMaterial,
  createRoundedBox,
  createSunLight,
  createFillLight,
  createSkyGradient,
  createDistantRange,
  createCloudLayer,
} from './vendor/VisualKit.js';

export function wallDistanceAtAngle(angleRad) {
  // angleRad = 0 is dead center (-Z); ±PI/4 are left/right foul poles
  const clamped = Math.min(Math.PI * 0.25, Math.abs(angleRad));
  return 100 + 16 * Math.cos(clamped * 2);
}

function createTurfTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  // Alternating mowed stripes
  const stripes = 16;
  const sw = c.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2b7a3d' : '#236833';
    ctx.fillRect(i * sw, 0, sw, c.height);
  }
  // Subtle cross-cut pattern
  ctx.globalAlpha = 0.12;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3a9b4f' : '#1b5127';
    ctx.fillRect(0, i * sw, c.width, sw);
  }
  // Fine turf grain
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 4500; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#a7f3d0' : '#052e16';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDirtTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a4693f';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3000; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(138,83,46,0.35)' : 'rgba(196,142,96,0.28)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBaseballTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 128);
  // Subtle leather shade
  ctx.fillStyle = '#e2e8f0';
  for (let i = 0; i < 400; i++) {
    ctx.fillRect(Math.random() * 256, Math.random() * 128, 2, 2);
  }
  // Red stitched seams
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = 0; x <= 256; x += 4) {
    const y = 32 + Math.sin((x / 256) * Math.PI * 4) * 18;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.beginPath();
  for (let x = 0; x <= 256; x += 4) {
    const y = 96 - Math.sin((x / 256) * Math.PI * 4) * 18;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWallBannerTexture(label) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#112546';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, 14, 512, 114);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 54px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 74);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildStadium(scene) {
  // Twilight championship sky + distant range + clouds
  scene.fog = new THREE.FogExp2(0x162442, 0.0022);
  scene.add(createSkyGradient({
    topColor: 0x0b1630,
    horizonColor: 0x2a4575,
    bottomColor: 0x162442,
    sunDirection: [0.35, 0.22, -1],
  }));
  scene.add(createDistantRange({ radius: 185, color: 0x13203b }));
  const clouds = createCloudLayer({ count: 10, altitude: 58, radius: 150 });
  scene.add(clouds);

  // Stadium lighting (key directional + warm rim + hemisphere fill)
  const sun = createSunLight({ radius: 65, intensity: 2.1, color: 0xfff3dd });
  sun.position.set(28, 52, 24);
  scene.add(sun);
  scene.add(createFillLight({ intensity: 0.52, skyColor: 0x8cb8ff, groundColor: 0x22442b }));

  const rim = new THREE.DirectionalLight(0x60a5fa, 0.85);
  rim.position.set(-30, 36, -60);
  scene.add(rim);

  // Outfield grass plane
  const turfTex = createTurfTexture();
  const fieldMat = new THREE.MeshStandardMaterial({
    map: turfTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const fieldGeo = new THREE.CircleGeometry(155, 64);
  fieldGeo.rotateX(-Math.PI / 2);
  const field = new THREE.Mesh(fieldGeo, fieldMat);
  field.receiveShadow = true;
  scene.add(field);

  // Infield dirt fan + pitcher's mound + home plate circle
  const dirtTex = createDirtTexture();
  const dirtMat = new THREE.MeshStandardMaterial({
    map: dirtTex,
    roughness: 0.94,
    metalness: 0.01,
  });

  // Infield diamond sector (fan from home plate out to ~30m)
  const infieldArc = new THREE.CircleGeometry(30.5, 48, Math.PI * 0.25, Math.PI * 0.5);
  infieldArc.rotateX(-Math.PI / 2);
  const infieldMesh = new THREE.Mesh(infieldArc, dirtMat);
  infieldMesh.position.y = 0.018;
  infieldMesh.receiveShadow = true;
  scene.add(infieldMesh);

  // Inner grass diamond cutout
  const innerGrassGeo = new THREE.PlaneGeometry(24.5, 24.5);
  innerGrassGeo.rotateX(-Math.PI / 2);
  innerGrassGeo.rotateY(Math.PI / 4);
  const innerGrass = new THREE.Mesh(innerGrassGeo, fieldMat);
  innerGrass.position.set(0, 0.028, -19.2);
  innerGrass.receiveShadow = true;
  scene.add(innerGrass);

  // Home plate dirt circle
  const homeDirt = new THREE.Mesh(new THREE.CircleGeometry(4.2, 32), dirtMat);
  homeDirt.rotation.x = -Math.PI / 2;
  homeDirt.position.set(0, 0.022, 0.3);
  scene.add(homeDirt);

  // Pitcher's mound
  const mound = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.0, 0.32, 24), dirtMat);
  mound.position.set(0, 0.14, -18.44);
  mound.receiveShadow = true;
  scene.add(mound);

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const rubber = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.16), whiteMat);
  rubber.position.set(0, 0.31, -18.44);
  scene.add(rubber);

  // Home plate pentagon
  const plateShape = new THREE.Shape();
  plateShape.moveTo(-0.22, 0.22);
  plateShape.lineTo(0.22, 0.22);
  plateShape.lineTo(0.22, 0);
  plateShape.lineTo(0, -0.22);
  plateShape.lineTo(-0.22, 0);
  plateShape.closePath();
  const plateGeo = new THREE.ShapeGeometry(plateShape);
  plateGeo.rotateX(-Math.PI / 2);
  const homePlate = new THREE.Mesh(plateGeo, whiteMat);
  homePlate.position.set(0, 0.036, 0);
  scene.add(homePlate);

  // Batter's boxes (chalk outlines)
  const chalkMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  [-1.05, 1.05].forEach((bx) => {
    const boxEdges = [
      [0.06, 1.85, bx - 0.55, 0],
      [0.06, 1.85, bx + 0.55, 0],
      [1.16, 0.06, bx, -0.92],
      [1.16, 0.06, bx, 0.92],
    ];
    boxEdges.forEach(([w, d, x, z]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.015, d), chalkMat);
      m.position.set(x, 0.035, z);
      scene.add(m);
    });
  });

  // 1st, 2nd, 3rd bases + 3D Base Runners
  const baseCoords = [
    [19.3, -19.3],
    [0, -38.6],
    [-19.3, -19.3],
  ];
  const baseRunners = [];
  const runnerShirtMats = [];
  baseCoords.forEach(([bx, bz]) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.55), whiteMat);
    base.position.set(bx, 0.05, bz);
    base.rotation.y = Math.PI / 4;
    scene.add(base);

    // Stylized 3D Runner standing near the base (visible when occupied!)
    const runner = new THREE.Group();
    const rShirt = new THREE.MeshStandardMaterial({ color: 0xff5a00, roughness: 0.6 });
    runnerShirtMats.push(rShirt);
    const rPants = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const rHead = new THREE.MeshStandardMaterial({ color: 0xf2c29b, roughness: 0.6 });
    const rBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.65, 6, 8), rShirt);
    rBody.position.y = 1.15;
    const rLegs = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.55, 6, 8), rPants);
    rLegs.position.y = 0.5;
    const rCap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), rHead);
    rCap.position.y = 1.78;
    const rRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.82, 20),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide }),
    );
    rRing.rotation.x = -Math.PI / 2;
    rRing.position.y = 0.08;
    runner.add(rLegs, rBody, rCap, rRing);
    runner.position.set(bx, 0.04, bz);
    runner.visible = false;
    scene.add(runner);
    baseRunners.push(runner);
  });

  function updateBases(bases, battingModel = 'gundam') {
    const hex = battingModel === 'gundam' ? 0x2563eb : 0xff5a00;
    for (let i = 0; i < 3; i++) {
      baseRunners[i].visible = Boolean(bases && bases[i]);
      runnerShirtMats[i].color.setHex(hex);
    }
  }

  // Foul lines + Towering Yellow Foul Poles
  const foulPoleMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0x854d0e,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  [-1, 1].forEach((side) => {
    const len = 101;
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, len), chalkMat);
    line.position.set(side * len * 0.5 * Math.SQRT1_2, 0.036, -len * 0.5 * Math.SQRT1_2);
    line.rotation.y = -side * (Math.PI / 4);
    scene.add(line);

    const poleX = side * 100 * Math.SQRT1_2;
    const poleZ = -100 * Math.SQRT1_2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 18, 12), foulPoleMat);
    pole.position.set(poleX, 9, poleZ);
    scene.add(pole);
  });

  // Curved Outfield Home Run Wall (segmented with distance markers)
  const wallSegments = 24;
  const wallHeight = 3.4;
  const wallMarkers = {
    2: '100M · 330FT',
    7: '110M · 360FT',
    12: '116M · 380FT',
    17: '110M · 360FT',
    21: '100M · 330FT',
  };
  const plainWallMat = createMaterial(MaterialPreset.METAL, { color: 0x112546, roughness: 0.55 });
  const topRailMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0x713f12,
    emissiveIntensity: 0.25,
    roughness: 0.35,
  });

  const railGeo = new THREE.BoxGeometry(1, 0.28, 0.92);
  const railInst = new THREE.InstancedMesh(railGeo, topRailMat, wallSegments);
  const railDummy = new THREE.Object3D();

  for (let i = 0; i < wallSegments; i++) {
    const t0 = -Math.PI * 0.28 + (i / wallSegments) * (Math.PI * 0.56);
    const t1 = -Math.PI * 0.28 + ((i + 1) / wallSegments) * (Math.PI * 0.56);
    const r0 = wallDistanceAtAngle(t0);
    const r1 = wallDistanceAtAngle(t1);
    const p0 = new THREE.Vector3(Math.sin(t0) * r0, 0, -Math.cos(t0) * r0);
    const p1 = new THREE.Vector3(Math.sin(t1) * r1, 0, -Math.cos(t1) * r1);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const segLen = p0.distanceTo(p1) + 0.3;

    const mat = wallMarkers[i]
      ? new THREE.MeshStandardMaterial({ map: createWallBannerTexture(wallMarkers[i]), roughness: 0.55 })
      : plainWallMat;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(segLen, wallHeight, 0.8), mat);
    wall.position.set(mid.x, wallHeight * 0.5, mid.z);
    wall.lookAt(0, wallHeight * 0.5, 0);
    scene.add(wall);

    railDummy.position.set(mid.x, wallHeight + 0.12, mid.z);
    railDummy.lookAt(0, wallHeight + 0.12, 0);
    railDummy.scale.set(segLen, 1, 1);
    railDummy.updateMatrix();
    railInst.setMatrixAt(i, railDummy.matrix);
  }
  railInst.instanceMatrix.needsUpdate = true;
  scene.add(railInst);

  // Outfield Bleachers (tiered concrete stands behind the wall — 1 InstancedMesh!)
  const standMat = createMaterial(MaterialPreset.STONE, { color: 0x1e293b, roughness: 0.82 });
  const deckGeo = new THREE.BoxGeometry(1, 1.9, 3.6);
  const deckInst = new THREE.InstancedMesh(deckGeo, standMat, 4 * 16);
  const deckDummy = new THREE.Object3D();
  let deckIdx = 0;
  const crowdPositions = [];
  for (let tier = 0; tier < 4; tier++) {
    const extraR = 5.5 + tier * 3.8;
    const tierY = 3.2 + tier * 2.1;
    for (let i = 0; i < 16; i++) {
      const a0 = -Math.PI * 0.27 + (i / 16) * (Math.PI * 0.54);
      const a1 = -Math.PI * 0.27 + ((i + 1) / 16) * (Math.PI * 0.54);
      const am = (a0 + a1) * 0.5;
      const r = wallDistanceAtAngle(am) + extraR;
      const w = (Math.PI * 0.54 / 16) * r + 0.4;
      deckDummy.position.set(Math.sin(am) * r, tierY, -Math.cos(am) * r);
      deckDummy.lookAt(0, tierY, 0);
      deckDummy.scale.set(w, 1, 1);
      deckDummy.updateMatrix();
      deckInst.setMatrixAt(deckIdx++, deckDummy.matrix);

      // Populate spectator dots along the bleachers
      for (let s = -2; s <= 2; s++) {
        const sa = am + s * 0.015;
        crowdPositions.push(new THREE.Vector3(Math.sin(sa) * (r - 0.6), tierY + 1.35, -Math.cos(sa) * (r - 0.6)));
      }
    }
  }
  deckInst.instanceMatrix.needsUpdate = true;
  scene.add(deckInst);

  // Instanced Crowd Spectators (1 draw call!)
  const crowdGeo = new THREE.BoxGeometry(0.65, 1.15, 0.55);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  const crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdPositions.length);
  const palette = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xf8fafc, 0xec4899, 0x38bdf8];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  crowdPositions.forEach((pos, idx) => {
    dummy.position.copy(pos);
    dummy.lookAt(0, pos.y, 0);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(idx, dummy.matrix);
    color.setHex(palette[idx % palette.length]);
    crowdMesh.setColorAt(idx, color);
  });
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  scene.add(crowdMesh);

  // 4 Towering Stadium Floodlight Pylons
  const pylonMat = createMaterial(MaterialPreset.METAL, { color: 0x334155 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const pylonAngles = [-0.62, -0.22, 0.22, 0.62];
  pylonAngles.forEach((ang) => {
    const r = wallDistanceAtAngle(ang) + 22;
    const px = Math.sin(ang) * r;
    const pz = -Math.cos(ang) * r;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 36, 10), pylonMat);
    pole.position.set(px, 18, pz);
    scene.add(pole);

    const bank = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.2, 1.2), lampMat);
    bank.position.set(px, 36, pz);
    bank.lookAt(0, 6, 0);
    scene.add(bank);
  });

  // Center Field Giant Dynamic LED Jumbotron
  const jumboCanvas = document.createElement('canvas');
  jumboCanvas.width = 512;
  jumboCanvas.height = 256;
  const jumboCtx = jumboCanvas.getContext('2d');
  const jumboTex = new THREE.CanvasTexture(jumboCanvas);
  jumboTex.colorSpace = THREE.SRGBColorSpace;

  function updateJumbotron(title, subtitle, accent = '#fde047') {
    jumboCtx.fillStyle = '#090f1f';
    jumboCtx.fillRect(0, 0, 512, 256);
    jumboCtx.strokeStyle = accent;
    jumboCtx.lineWidth = 10;
    jumboCtx.strokeRect(10, 10, 492, 236);
    jumboCtx.fillStyle = accent;
    jumboCtx.font = '900 58px "Segoe UI", sans-serif';
    jumboCtx.textAlign = 'center';
    jumboCtx.textBaseline = 'middle';
    jumboCtx.fillText(title, 256, 104);
    jumboCtx.fillStyle = '#f8fafc';
    jumboCtx.font = 'bold 34px "Segoe UI", sans-serif';
    jumboCtx.fillText(subtitle, 256, 178);
    jumboTex.needsUpdate = true;
  }
  updateJumbotron('HOME RUN DERBY', 'READY TO SWING', '#fde047');

  const jumboFrame = createRoundedBox({
    width: 30,
    height: 15,
    depth: 1.8,
    radius: 0.35,
    material: pylonMat,
  });
  jumboFrame.position.set(0, 21, -134);
  scene.add(jumboFrame);

  const jumboScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(28.2, 13.4),
    new THREE.MeshBasicMaterial({ map: jumboTex }),
  );
  jumboScreen.position.set(0, 21, -133.0);
  scene.add(jumboScreen);

  // Articulated 3D Pitcher on Mound
  const pitcher = buildPitcher();
  pitcher.root.position.set(0, 0.3, -18.44);
  scene.add(pitcher.root);

  // Articulated 3D Batter in Right-Handed Box
  const batter = buildBatter();
  batter.root.position.set(-0.96, 0.03, 0.12);
  scene.add(batter.root);

  // 3D Strike Zone Wireframe + Dynamic Target Ring
  const strikeZone = buildStrikeZone();
  scene.add(strikeZone.root);

  // 3D Baseball
  const ballGeo = new THREE.SphereGeometry(0.115, 20, 20);
  const ballMat = new THREE.MeshStandardMaterial({
    map: createBaseballTexture(),
    roughness: 0.38,
    metalness: 0.05,
    emissive: 0xffffff,
    emissiveIntensity: 0.14,
  });
  const ball = new THREE.Mesh(ballGeo, ballMat);
  ball.castShadow = true;
  ball.visible = false;
  scene.add(ball);

  // Ball ground shadow marker
  const ballShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }),
  );
  ballShadow.rotation.x = -Math.PI / 2;
  ballShadow.position.y = 0.05;
  ballShadow.visible = false;
  scene.add(ballShadow);

  return {
    clouds,
    crowdMesh,
    crowdPositions,
    pitcher,
    batter,
    strikeZone,
    ball,
    ballShadow,
    baseRunners,
    baseCoords,
    updateBases,
    updateJumbotron,
  };
}

function buildPitcher() {
  const root = new THREE.Group();
  const jerseyMat = createMaterial(MaterialPreset.CLOTH, { color: 0x1d4ed8 });
  const pantsMat = createMaterial(MaterialPreset.CLOTH, { color: 0xf1f5f9 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.65 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });

  const body = new THREE.Group();
  root.add(body);

  // Legs
  const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.55, 6, 10), pantsMat);
  leftLeg.position.set(-0.16, 0.44, 0);
  body.add(leftLeg);
  const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.55, 6, 10), pantsMat);
  rightLeg.position.set(0.16, 0.44, 0);
  body.add(rightLeg);

  // Torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 8, 12), jerseyMat);
  torso.position.set(0, 1.12, 0);
  body.add(torso);

  // Head + Cap
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 14), skinMat);
  head.position.set(0, 1.66, 0);
  body.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
  cap.position.set(0, 1.7, 0);
  body.add(cap);
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.2), capMat);
  brim.position.set(0, 1.72, 0.16);
  body.add(brim);

  // Throwing arm pivot
  const armPivot = new THREE.Group();
  armPivot.position.set(-0.3, 1.38, 0);
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.46, 6, 10), jerseyMat);
  arm.position.set(0, -0.22, 0);
  armPivot.add(arm);
  body.add(armPivot);

  // Glove arm
  const gloveArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.42, 6, 10), jerseyMat);
  gloveArm.position.set(0.28, 1.18, 0.15);
  gloveArm.rotation.x = -0.6;
  body.add(gloveArm);

  return { root, body, armPivot, leftLeg };
}

function createOwlShirtTexture(isBack) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ff5a00';
  ctx.fillRect(0, 0, 256, 256);

  if (isBack) {
    // Cute cream-white owl emblem + triangles on the back (matching photo!)
    ctx.strokeStyle = '#ffedd5';
    ctx.fillStyle = '#ffedd5';
    ctx.lineWidth = 5;
    // Owl body oval
    ctx.beginPath();
    ctx.ellipse(128, 122, 46, 54, 0, 0, Math.PI * 2);
    ctx.fill();
    // Ear tufts
    ctx.beginPath();
    ctx.moveTo(92, 82); ctx.lineTo(82, 56); ctx.lineTo(112, 74); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(164, 82); ctx.lineTo(174, 56); ctx.lineTo(144, 74); ctx.fill();
    // Eyes
    ctx.fillStyle = '#ff5a00';
    ctx.beginPath(); ctx.arc(110, 108, 14, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(146, 108, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff7ed';
    ctx.beginPath(); ctx.arc(110, 108, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(146, 108, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.arc(110, 108, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(146, 108, 3.5, 0, Math.PI * 2); ctx.fill();
    // Beak
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.moveTo(128, 114); ctx.lineTo(120, 128); ctx.lineTo(136, 128); ctx.closePath(); ctx.fill();
    // Wing arc
    ctx.strokeStyle = '#ff5a00';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(128, 134, 28, 0.25, Math.PI - 0.25); ctx.stroke();
    // Row of small decorative triangles underneath
    ctx.fillStyle = '#ffedd5';
    for (let i = 0; i < 6; i++) {
      const tx = 68 + i * 24;
      ctx.beginPath();
      ctx.moveTo(tx, 194); ctx.lineTo(tx - 8, 210); ctx.lineTo(tx + 8, 210); ctx.closePath(); ctx.fill();
    }
  } else {
    // Front "OWL FAMILY" bold lettering (matching photo!)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 44px "Segoe UI", sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText('OWL', 112, 102);
    ctx.fillStyle = '#b91c1c';
    ctx.fillText('FAMILY', 128, 152);
    // Little stylized owl icon beside OWL
    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(178, 98, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.beginPath(); ctx.arc(172, 95, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(184, 95, 3, 0, Math.PI * 2); ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGundamModel() {
  const group = new THREE.Group();
  const whiteArmor = createMaterial(MaterialPreset.PLASTIC, { color: 0xf1f5f9, roughness: 0.32 });
  const blueArmor = createMaterial(MaterialPreset.PLASTIC, { color: 0x243b8a, roughness: 0.34 });
  const grayArmor = createMaterial(MaterialPreset.METAL, { color: 0x64748b, roughness: 0.42 });
  const darkFrame = createMaterial(MaterialPreset.GUNMETAL, { color: 0x1e293b, roughness: 0.45 });
  const redArmor = createMaterial(MaterialPreset.PLASTIC, { color: 0xb91c1c, roughness: 0.35 });
  const yellowTrim = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3, metalness: 0.15 });
  const eyeGlow = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const thrusterGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 });

  // Mechanical Legs (front/left at z=-0.22, back/right at z=+0.22)
  [-0.22, 0.22].forEach((lz) => {
    const leg = new THREE.Group();
    leg.position.set(0, 0, lz);
    // Red baseball cleat boot
    const foot = createRoundedBox({ width: 0.3, height: 0.14, depth: 0.2, radius: 0.03, material: redArmor });
    foot.position.set(0.05, 0.08, 0);
    leg.add(foot);
    const ankle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.16), grayArmor);
    ankle.position.set(0, 0.2, 0);
    leg.add(ankle);
    // White lower shin armor
    const shin = createRoundedBox({ width: 0.2, height: 0.36, depth: 0.18, radius: 0.03, material: whiteArmor });
    shin.position.set(0, 0.42, 0);
    leg.add(shin);
    // Gray knee guard facing +X
    const knee = createRoundedBox({ width: 0.09, height: 0.16, depth: 0.14, radius: 0.02, material: grayArmor });
    knee.position.set(0.11, 0.56, 0);
    leg.add(knee);
    // White thigh armor
    const thigh = createRoundedBox({ width: 0.19, height: 0.3, depth: 0.18, radius: 0.03, material: whiteArmor });
    thigh.position.set(0, 0.72, 0);
    leg.add(thigh);
    group.add(leg);
  });

  // Waist / Skirt Armor
  const waist = new THREE.Group();
  waist.position.set(0, 0.88, 0);
  const pelvis = createRoundedBox({ width: 0.3, height: 0.18, depth: 0.46, radius: 0.03, material: whiteArmor });
  waist.add(pelvis);
  const vCrest = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.1), redArmor);
  vCrest.position.set(0.15, 0, 0);
  waist.add(vCrest);
  const vYellow = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.06), yellowTrim);
  vYellow.position.set(0.155, 0.02, 0);
  waist.add(vYellow);
  // Side & rear gray skirt plates
  const rearSkirt = createRoundedBox({ width: 0.08, height: 0.2, depth: 0.4, radius: 0.02, material: grayArmor });
  rearSkirt.position.set(-0.17, -0.04, 0);
  waist.add(rearSkirt);
  group.add(waist);

  // Upper Body Pivot (rotates explosively on swing!)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.96, 0);
  group.add(torsoPivot);

  // Red abdomen core
  const abdomen = createRoundedBox({ width: 0.26, height: 0.16, depth: 0.34, radius: 0.03, material: redArmor });
  abdomen.position.set(0, 0.08, 0);
  torsoPivot.add(abdomen);

  // Blue Gundam Chest Armor
  const chest = createRoundedBox({ width: 0.34, height: 0.34, depth: 0.44, radius: 0.04, material: blueArmor });
  chest.position.set(0, 0.32, 0);
  torsoPivot.add(chest);

  // Yellow chest vents (front +X)
  [-0.12, 0.12].forEach((vz) => {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.11), yellowTrim);
    vent.position.set(0.16, 0.34, vz);
    torsoPivot.add(vent);
  });

  // White collar
  const collar = createRoundedBox({ width: 0.26, height: 0.07, depth: 0.3, radius: 0.02, material: whiteArmor });
  collar.position.set(0, 0.51, 0);
  torsoPivot.add(collar);

  // Iconic Gundam Mechanical Backpack (facing -X, very prominent!)
  const pack = createRoundedBox({ width: 0.18, height: 0.3, depth: 0.34, radius: 0.03, material: grayArmor });
  pack.position.set(-0.24, 0.32, 0);
  torsoPivot.add(pack);

  const thrusters = [];
  [-0.085, 0.085].forEach((tz) => {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.12, 10), darkFrame);
    nozzle.position.set(-0.31, 0.18, tz);
    nozzle.rotation.z = -0.35;
    torsoPivot.add(nozzle);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 10), thrusterGlowMat);
    flame.position.set(-0.36, 0.05, tz);
    flame.rotation.z = Math.PI - 0.35;
    torsoPivot.add(flame);
    thrusters.push(flame);
  });

  // Chunky Blue + Gray Shoulder Pauldrons
  [-0.31, 0.31].forEach((sz) => {
    const sh = createRoundedBox({ width: 0.26, height: 0.22, depth: 0.19, radius: 0.03, material: blueArmor });
    sh.position.set(0, 0.44, sz);
    torsoPivot.add(sh);
    const pad = createRoundedBox({ width: 0.22, height: 0.12, depth: 0.08, radius: 0.02, material: grayArmor });
    pad.position.set(-0.02, 0.45, sz + Math.sign(sz) * 0.09);
    torsoPivot.add(pad);
  });

  // Gundam Head with Baseball Cap Brim & V-Fin (turned toward pitcher -Z!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0.02, 0.68, -0.02);
  headGroup.rotation.y = 1.05; // Looking toward pitcher!
  torsoPivot.add(headGroup);

  const helmet = createRoundedBox({ width: 0.24, height: 0.23, depth: 0.24, radius: 0.04, material: blueArmor });
  headGroup.add(helmet);

  // Baseball cap brim
  const brim = createRoundedBox({ width: 0.16, height: 0.035, depth: 0.22, radius: 0.015, material: blueArmor });
  brim.position.set(0.15, 0.02, 0);
  headGroup.add(brim);

  // White faceplate + glowing yellow eyes + red chin
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 0.17), whiteArmor);
  face.position.set(0.11, -0.03, 0);
  headGroup.add(face);
  const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.14), eyeGlow);
  eyes.position.set(0.115, 0.0, 0);
  headGroup.add(eyes);
  const chin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.06), redArmor);
  chin.position.set(0.12, -0.08, 0);
  headGroup.add(chin);

  // Red crest + Iconic Blue V-Fin Antenna!
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.06), redArmor);
  crest.position.set(0.12, 0.1, 0);
  headGroup.add(crest);
  [-1, 1].forEach((side) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.035, 0.22), blueArmor);
    fin.position.set(0.14, 0.14, side * 0.11);
    fin.rotation.x = side * 0.42;
    headGroup.add(fin);
  });

  // Arms + Mecha Silver/Gunmetal Baseball Bat with Gold Grip
  const batPivot = new THREE.Group();
  batPivot.position.set(0.24, 0.42, 0.14);
  torsoPivot.add(batPivot);

  // Left & Right mecha forearms reaching to bat handle
  const armR = createRoundedBox({ width: 0.12, height: 0.3, depth: 0.12, radius: 0.02, material: whiteArmor });
  armR.position.set(-0.08, -0.02, 0.14);
  armR.rotation.x = 0.65;
  batPivot.add(armR);
  const armL = createRoundedBox({ width: 0.12, height: 0.3, depth: 0.12, radius: 0.02, material: whiteArmor });
  armL.position.set(-0.06, -0.04, -0.16);
  armL.rotation.x = -0.65;
  batPivot.add(armL);

  const batGroup = new THREE.Group();
  batPivot.add(batGroup);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.3, 10), darkFrame);
  grip.position.set(0, 0.15, 0);
  batGroup.add(grip);

  const goldRing = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.16, 10), yellowTrim);
  goldRing.position.set(0, 0.36, 0);
  batGroup.add(goldRing);

  const mechaBatMat = createMaterial(MaterialPreset.METAL, { color: 0xcbd5e1, roughness: 0.22, metalness: 0.8 });
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.034, 0.72, 14), mechaBatMat);
  barrel.position.set(0, 0.78, 0);
  batGroup.add(barrel);

  const capTip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.08, 12), darkFrame);
  capTip.position.set(0, 1.16, 0);
  batGroup.add(capTip);

  batPivot.rotation.set(-0.35, -0.55, -0.55);

  return { group, torsoPivot, batPivot, thrusters };
}

function buildKidModel() {
  const group = new THREE.Group();
  const orangeMat = createMaterial(MaterialPreset.CLOTH, { color: 0xff5a00, roughness: 0.72 });
  const frontShirtMat = new THREE.MeshStandardMaterial({ map: createOwlShirtTexture(false), roughness: 0.72 });
  const backShirtMat = new THREE.MeshStandardMaterial({ map: createOwlShirtTexture(true), roughness: 0.72 });
  const pantsMat = createMaterial(MaterialPreset.CLOTH, { color: 0x1e293b, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2c29b, roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const batMat = createMaterial(MaterialPreset.WOOD, { color: 0xd97706, roughness: 0.34 });

  // Youthful agile proportions (slightly shorter than Gundam!)
  group.scale.setScalar(0.88);

  // Dark Navy Pants + Sneakers
  [-0.19, 0.19].forEach((lz) => {
    const leg = new THREE.Group();
    leg.position.set(0, 0, lz);
    const sole = createRoundedBox({ width: 0.25, height: 0.05, depth: 0.15, radius: 0.015, material: soleMat });
    sole.position.set(0.04, 0.03, 0);
    leg.add(sole);
    const shoe = createRoundedBox({ width: 0.23, height: 0.09, depth: 0.14, radius: 0.025, material: shoeMat });
    shoe.position.set(0.03, 0.09, 0);
    leg.add(shoe);
    const pant = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.5, 6, 10), pantsMat);
    pant.position.set(0, 0.44, 0);
    leg.add(pant);
    group.add(leg);
  });

  // Upper Body Pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.76, 0);
  group.add(torsoPivot);

  // Vivid Orange OWL FAMILY T-shirt (box with front/back/camera-side textured materials!)
  const shirtMats = [
    frontShirtMat, // +X (chest facing home plate: OWL FAMILY)
    backShirtMat,  // -X (back: cream Owl emblem!)
    orangeMat,     // +Y
    orangeMat,     // -Y
    backShirtMat,  // +Z (camera-facing side: cream Owl emblem clearly visible!)
    orangeMat,     // -Z
  ];
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.58, 0.42), shirtMats);
  torso.position.set(0, 0.3, 0);
  torsoPivot.add(torso);

  // Short orange sleeves
  [-0.27, 0.27].forEach((sz) => {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.2, 10), orangeMat);
    sleeve.position.set(0, 0.46, sz);
    sleeve.rotation.x = Math.sign(sz) * 0.45;
    torsoPivot.add(sleeve);
  });

  // Neck + Expressive Head + Cute Spiky Black Hair (looking toward pitcher!)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.1, 10), skinMat);
  neck.position.set(0, 0.62, 0);
  torsoPivot.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0.02, 0.78, -0.02);
  headGroup.rotation.y = 1.05;
  torsoPivot.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.195, 16, 16), skinMat);
  headGroup.add(head);

  // Ears
  [-0.19, 0.19].forEach((ez) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), skinMat);
    ear.position.set(0, -0.01, ez);
    headGroup.add(ear);
  });

  // Eyes & cheerful mouth (facing +X of headGroup)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  [-0.065, 0.065].forEach((ez) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), eyeMat);
    eye.position.set(0.18, 0.025, ez);
    headGroup.add(eye);
  });
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), new THREE.MeshBasicMaterial({ color: 0xe11d48 }));
  mouth.position.set(0.185, -0.055, 0);
  headGroup.add(mouth);

  // Short Spiky Black Hair cap + top/back tufts
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.205, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat,
  );
  hairCap.position.set(-0.015, 0.02, 0);
  hairCap.rotation.z = 0.25;
  headGroup.add(hairCap);

  // Back hair cover
  const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), hairMat);
  backHair.position.set(-0.05, 0.01, 0);
  headGroup.add(backHair);

  // Spiky top hair tufts
  const spikes = [
    [0.06, 0.21, 0, 0.2],
    [0.0, 0.22, -0.07, -0.15],
    [0.0, 0.22, 0.07, 0.15],
    [-0.07, 0.21, 0, -0.25],
    [0.11, 0.18, 0.05, 0.35],
    [0.11, 0.18, -0.05, -0.35],
  ];
  spikes.forEach(([sx, sy, sz, tilt]) => {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.11, 6), hairMat);
    tuft.position.set(sx, sy, sz);
    tuft.rotation.z = tilt;
    headGroup.add(tuft);
  });

  // Arms + Classic Maple Baseball Bat
  const batPivot = new THREE.Group();
  batPivot.position.set(0.22, 0.44, 0.14);
  torsoPivot.add(batPivot);

  const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.26, 6, 8), skinMat);
  armR.position.set(-0.06, -0.02, 0.12);
  armR.rotation.x = 0.65;
  batPivot.add(armR);
  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.26, 6, 8), skinMat);
  armL.position.set(-0.05, -0.04, -0.14);
  armL.rotation.x = -0.65;
  batPivot.add(armL);

  const batGroup = new THREE.Group();
  batPivot.add(batGroup);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.031, 0.44, 10), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
  handle.position.set(0, 0.22, 0);
  batGroup.add(handle);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.029, 0.72, 12), batMat);
  barrel.position.set(0, 0.74, 0);
  batGroup.add(barrel);

  batPivot.rotation.set(-0.35, -0.55, -0.55);

  return { group, torsoPivot, batPivot, thrusters: [] };
}

function buildBatter() {
  const root = new THREE.Group();
  const models = {
    gundam: buildGundamModel(),
    kid: buildKidModel(),
  };
  root.add(models.gundam.group, models.kid.group);

  let activeKey = 'gundam';
  models.gundam.group.visible = true;
  models.kid.group.visible = false;

  const api = {
    root,
    models,
    get activeKey() { return activeKey; },
    get torsoPivot() { return models[activeKey].torsoPivot; },
    get batPivot() { return models[activeKey].batPivot; },
    get thrusters() { return models[activeKey].thrusters; },
    setCharacter(key) {
      activeKey = key === 'kid' ? 'kid' : 'gundam';
      models.gundam.group.visible = activeKey === 'gundam';
      models.kid.group.visible = activeKey === 'kid';
      // Reset pose cleanly on switch
      models[activeKey].torsoPivot.rotation.y = 0;
      models[activeKey].batPivot.rotation.set(-0.35, -0.55, -0.55);
      return activeKey;
    },
  };
  return api;
}

function buildStrikeZone() {
  const root = new THREE.Group();
  root.position.set(0, 1.05, 0);

  // Subtle translucent strike zone frame
  const w = 0.72;
  const h = 0.76;
  const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, 0.02));
  const frameMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48 });
  const frame = new THREE.LineSegments(frameGeo, frameMat);
  root.add(frame);

  // Player aim reticle (sweet spot cursor)
  const reticle = new THREE.Group();
  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.14, 0.175, 28),
    new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
  );
  const centerDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.035, 16),
    new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide }),
  );
  reticle.add(outerRing, centerDot);
  reticle.position.z = 0.04;
  root.add(reticle);

  // Incoming pitch target + shrinking timing ring
  const pitchMarker = new THREE.Group();
  const innerTarget = new THREE.Mesh(
    new THREE.CircleGeometry(0.085, 20),
    new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.45 }),
  );
  const timingRing = new THREE.Mesh(
    new THREE.RingGeometry(0.13, 0.16, 28),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  );
  pitchMarker.add(innerTarget, timingRing);
  pitchMarker.position.z = 0.03;
  pitchMarker.visible = false;
  root.add(pitchMarker);

  return { root, reticle, pitchMarker, timingRing, outerRing };
}
