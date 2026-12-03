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

  // 1st, 2nd, 3rd bases
  const baseCoords = [
    [19.3, -19.3],
    [0, -38.6],
    [-19.3, -19.3],
  ];
  baseCoords.forEach(([bx, bz]) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.55), whiteMat);
    base.position.set(bx, 0.05, bz);
    base.rotation.y = Math.PI / 4;
    scene.add(base);
  });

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

function buildBatter() {
  const root = new THREE.Group();
  const jerseyMat = createMaterial(MaterialPreset.CLOTH, { color: 0xdc2626 });
  const pantsMat = createMaterial(MaterialPreset.CLOTH, { color: 0xf8fafc });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.65 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.25, metalness: 0.2 });
  const batMat = createMaterial(MaterialPreset.WOOD, { color: 0xd97706, roughness: 0.35 });

  // Legs
  const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.56, 6, 10), pantsMat);
  legL.position.set(0, 0.44, -0.22);
  root.add(legL);
  const legR = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.56, 6, 10), pantsMat);
  legR.position.set(0, 0.44, 0.22);
  root.add(legR);

  // Upper body pivot (rotates on swing!)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.85, 0);
  root.add(torsoPivot);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.23, 0.52, 8, 12), jerseyMat);
  torso.position.set(0, 0.3, 0);
  torsoPivot.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 14), skinMat);
  head.position.set(0.02, 0.84, -0.04);
  torsoPivot.add(head);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), helmetMat);
  helmet.position.set(0.02, 0.88, -0.04);
  torsoPivot.add(helmet);

  // Bat & Arms Pivot
  const batPivot = new THREE.Group();
  batPivot.position.set(0.22, 0.48, 0.14);
  torsoPivot.add(batPivot);

  const batGroup = new THREE.Group();
  batPivot.add(batGroup);

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.45, 10), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
  handle.position.set(0, 0.22, 0);
  batGroup.add(handle);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.03, 0.72, 12), batMat);
  barrel.position.set(0, 0.74, 0);
  batGroup.add(barrel);

  // Ready stance pose
  batPivot.rotation.set(-0.35, -0.55, -0.55);

  return { root, torsoPivot, batPivot };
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
