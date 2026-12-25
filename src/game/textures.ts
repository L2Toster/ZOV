import * as THREE from 'three';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

/**
 * Converts a grayscale height canvas into a crisp tangent-space RGB normal map (Sobel filter).
 */
function heightToNormalCanvas(src: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const sCtx = src.getContext('2d')!;
  const srcData = sCtx.getImageData(0, 0, w, h).data;
  const [out, oCtx] = makeCanvas(w);
  const dstImg = oCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dZ = 1.0;
      const invLen = 1 / Math.sqrt(dX * dX + dY * dY + dZ * dZ);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dZ * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  oCtx.putImageData(dstImg, 0, 0);
  return out;
}

export interface TextureBundle {
  concreteMap: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  corrugatedMap: THREE.CanvasTexture;
  corrugatedNormal: THREE.CanvasTexture;
  crateMap: THREE.CanvasTexture;
  crateNormal: THREE.CanvasTexture;
  sandbagMap: THREE.CanvasTexture;
  sandbagNormal: THREE.CanvasTexture;
  terrainMap: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  rockMap: THREE.CanvasTexture;
  rockNormal: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  muzzleFlashMap: THREE.CanvasTexture;
  hazardStripeMap: THREE.CanvasTexture;
  metalNormal: THREE.CanvasTexture;
  roadDetailMap: THREE.CanvasTexture;
  roadDetailNormal: THREE.CanvasTexture;
  cloudMap: THREE.CanvasTexture;
  puddleAlphaMap: THREE.CanvasTexture;
  camoMap: THREE.CanvasTexture;
  camoNormal: THREE.CanvasTexture;
  spetsnazCamoMap: THREE.CanvasTexture;
  spetsnazCamoNormal: THREE.CanvasTexture;
  vestCorduraMap: THREE.CanvasTexture;
  vestCorduraNormal: THREE.CanvasTexture;
  altynHelmetMap: THREE.CanvasTexture;
  altynHelmetNormal: THREE.CanvasTexture;
  balaclavaKnitMap: THREE.CanvasTexture;
  balaclavaKnitNormal: THREE.CanvasTexture;
  spetsnazFaceMap: THREE.CanvasTexture;
  bootLeatherMap: THREE.CanvasTexture;
  dashboardMap: THREE.CanvasTexture;
  solarPanelMap: THREE.CanvasTexture;
  windowFacadeMap: THREE.CanvasTexture;
  licensePlateMap: THREE.CanvasTexture;
  weaponSteelMap: THREE.CanvasTexture;
  weaponSteelNormal: THREE.CanvasTexture;
  weaponWoodMap: THREE.CanvasTexture;
  weaponWoodNormal: THREE.CanvasTexture;
  weaponPolymerMap: THREE.CanvasTexture;
  weaponPolymerNormal: THREE.CanvasTexture;
  weaponHoloReticleMap: THREE.CanvasTexture;
  weaponDotReticleMap: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createTextureBundle(maxAnisotropy: number): TextureBundle {
  const aniso = Math.max(1, Math.min(4, maxAnisotropy));
  const created: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    created.push(t);
    return t;
  };

  // 1. Weathered industrial poured concrete (deep formwork seams, rust drips, base AO grime)
  const [concC, concCtx] = makeCanvas(512);
  const [concBC, concBCtx] = makeCanvas(512);
  const rng1 = mulberry32(101);
  concCtx.fillStyle = '#85857f';
  concCtx.fillRect(0, 0, 512, 512);
  concBCtx.fillStyle = '#828282';
  concBCtx.fillRect(0, 0, 512, 512);

  // Subtle tonal panel variation
  for (let py = 0; py < 4; py++) {
    for (let px = 0; px < 2; px++) {
      const shade = 122 + (rng1() - 0.5) * 26;
      concCtx.fillStyle = `rgb(${shade}, ${shade - 1}, ${shade - 4})`;
      concCtx.fillRect(px * 256, py * 128, 256, 128);
    }
  }
  // Fine pitting & aggregate grain
  for (let i = 0; i < 6200; i++) {
    const x = rng1() * 512;
    const y = rng1() * 512;
    const r = 1 + rng1() * 3.8;
    const shade = 112 + (rng1() - 0.5) * 58;
    concCtx.fillStyle = `rgba(${shade}, ${shade - 2}, ${shade - 5}, ${0.12 + rng1() * 0.16})`;
    concCtx.fillRect(x, y, r, r);
    const bs = 112 + (rng1() - 0.5) * 90;
    concBCtx.fillStyle = `rgba(${bs},${bs},${bs},0.22)`;
    concBCtx.fillRect(x, y, r, r);
  }
  // Heavy vertical rain streaks & rusty runoff stains
  for (let i = 0; i < 64; i++) {
    const x = rng1() * 512;
    const h = 90 + rng1() * 380;
    const w = 4 + rng1() * 22;
    const rust = rng1() > 0.72;
    const grad = concCtx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, rust ? `rgba(98,66,42,${0.16 + rng1() * 0.14})` : `rgba(42,44,40,${0.14 + rng1() * 0.16})`);
    grad.addColorStop(1, 'rgba(48,46,42,0)');
    concCtx.fillStyle = grad;
    concCtx.fillRect(x, 0, w, h);
  }
  // Ground-contact damp AO gradient at bottom edge
  const concBotAo = concCtx.createLinearGradient(0, 390, 0, 512);
  concBotAo.addColorStop(0, 'rgba(28,30,26,0)');
  concBotAo.addColorStop(1, 'rgba(22,24,20,0.48)');
  concCtx.fillStyle = concBotAo;
  concCtx.fillRect(0, 390, 512, 122);
  // Crisp formwork seams & tie-rod holes
  concCtx.strokeStyle = 'rgba(34,35,32,0.68)';
  concCtx.lineWidth = 2.5;
  concBCtx.strokeStyle = 'rgba(18,18,18,0.95)';
  concBCtx.lineWidth = 4;
  for (let y = 0; y <= 512; y += 128) {
    concCtx.beginPath();
    concCtx.moveTo(0, y);
    concCtx.lineTo(512, y);
    concCtx.stroke();
    concBCtx.beginPath();
    concBCtx.moveTo(0, y);
    concBCtx.lineTo(512, y);
    concBCtx.stroke();
  }
  for (let x = 0; x <= 512; x += 256) {
    concCtx.beginPath();
    concCtx.moveTo(x, 0);
    concCtx.lineTo(x, 512);
    concCtx.stroke();
    concBCtx.beginPath();
    concBCtx.moveTo(x, 0);
    concBCtx.lineTo(x, 512);
    concBCtx.stroke();
  }
  for (let y = 64; y < 512; y += 128) {
    for (let x = 64; x < 512; x += 128) {
      concCtx.fillStyle = 'rgba(28,28,25,0.72)';
      concCtx.beginPath();
      concCtx.arc(x, y, 4.5, 0, Math.PI * 2);
      concCtx.fill();
      concBCtx.fillStyle = '#0c0c0c';
      concBCtx.beginPath();
      concBCtx.arc(x, y, 6, 0, Math.PI * 2);
      concBCtx.fill();
    }
  }
  const concreteMap = track(configureTex(concC, true, aniso, 1, 1));
  const concreteNormal = track(configureTex(heightToNormalCanvas(concBC, 2.2), false, aniso, 1, 1));

  // 2. Dark gritty compound asphalt yard (subtle wear, oil stains, NO jagged MS-Paint cracks!)
  const [aspC, aspCtx] = makeCanvas(512);
  const [aspBC, aspBCtx] = makeCanvas(512);
  const rng2 = mulberry32(202);
  aspCtx.fillStyle = '#383b3e';
  aspCtx.fillRect(0, 0, 512, 512);
  aspBCtx.fillStyle = '#808080';
  aspBCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    const x = rng2() * 512;
    const y = rng2() * 512;
    const sz = 1 + rng2() * 2.2;
    const v = 40 + rng2() * 34;
    const warm = rng2() > 0.78 ? 6 : 0;
    aspCtx.fillStyle = `rgb(${v + warm},${v + warm * 0.5},${v + 2})`;
    aspCtx.fillRect(x, y, sz, sz);
    const bv = 92 + rng2() * 72;
    aspBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    aspBCtx.fillRect(x, y, sz, sz);
  }
  // Soft weathered dust & dark damp patches
  for (let i = 0; i < 24; i++) {
    const x = rng2() * 512;
    const y = rng2() * 512;
    const r = 34 + rng2() * 84;
    const damp = rng2() > 0.45;
    const g = aspCtx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, damp ? 'rgba(20,24,28,0.34)' : 'rgba(96,88,74,0.20)');
    g.addColorStop(1, damp ? 'rgba(20,24,28,0)' : 'rgba(96,88,74,0)');
    aspCtx.fillStyle = g;
    aspCtx.beginPath();
    aspCtx.arc(x, y, r, 0, Math.PI * 2);
    aspCtx.fill();
  }
  const asphaltMap = track(configureTex(aspC, true, aniso, 10, 10));
  const asphaltNormal = track(configureTex(heightToNormalCanvas(aspBC, 1.5), false, aniso, 10, 10));

  // 3. Corrugated shipping container steel (deep crisp shadow ribs + rust & bottom mud grime)
  const [corC, corCtx] = makeCanvas(256);
  const [corBC, corBCtx] = makeCanvas(256);
  const rng3 = mulberry32(303);
  for (let x = 0; x < 256; x++) {
    const wave = Math.sin((x / 256) * Math.PI * 2 * 14);
    const l = Math.round(188 + wave * 56);
    const bl = Math.round(128 + wave * 124);
    corCtx.fillStyle = `rgb(${l},${l},${l})`;
    corCtx.fillRect(x, 0, 1, 256);
    corBCtx.fillStyle = `rgb(${bl},${bl},${bl})`;
    corBCtx.fillRect(x, 0, 1, 256);
  }
  for (let i = 0; i < 820; i++) {
    const x = rng3() * 256;
    const y = rng3() * 256;
    const rust = rng3() > 0.35;
    corCtx.fillStyle = rust ? 'rgba(84,48,26,0.18)' : 'rgba(255,255,255,0.10)';
    corCtx.fillRect(x, y, 2 + rng3() * 4, 3 + rng3() * 16);
  }
  const botG = corCtx.createLinearGradient(0, 165, 0, 256);
  botG.addColorStop(0, 'rgba(38,28,20,0)');
  botG.addColorStop(1, 'rgba(32,24,18,0.58)');
  corCtx.fillStyle = botG;
  corCtx.fillRect(0, 165, 256, 91);
  const corrugatedMap = track(configureTex(corC, true, aniso, 2, 1));
  const corrugatedNormal = track(configureTex(heightToNormalCanvas(corBC, 2.8), false, aniso, 2, 1));

  // 4. Military wooden cargo crate
  const [crC, crCtx] = makeCanvas(256);
  const [crBC, crBCtx] = makeCanvas(256);
  const rng4 = mulberry32(404);
  crCtx.fillStyle = '#755a37';
  crCtx.fillRect(0, 0, 256, 256);
  crBCtx.fillStyle = '#808080';
  crBCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    const tint = (rng4() - 0.5) * 24;
    crCtx.fillStyle = `rgb(${118 + tint},${92 + tint * 0.8},${56 + tint * 0.5})`;
    crCtx.fillRect(0, y + 2, 256, 28);
    for (let g = 0; g < 22; g++) {
      crCtx.fillStyle = `rgba(38,24,12,${0.12 + rng4() * 0.16})`;
      crCtx.fillRect(0, y + rng4() * 30, 256, 1.5);
    }
    crBCtx.fillStyle = '#1a1a1a';
    crBCtx.fillRect(0, y, 256, 3);
  }
  crCtx.strokeStyle = '#523c22';
  crCtx.lineWidth = 22;
  crCtx.strokeRect(11, 11, 234, 234);
  crCtx.beginPath();
  crCtx.moveTo(20, 20);
  crCtx.lineTo(236, 236);
  crCtx.stroke();
  crBCtx.strokeStyle = '#e0e0e0';
  crBCtx.lineWidth = 22;
  crBCtx.strokeRect(11, 11, 234, 234);
  crBCtx.beginPath();
  crBCtx.moveTo(20, 20);
  crBCtx.lineTo(236, 236);
  crBCtx.stroke();
  crCtx.fillStyle = 'rgba(20,20,18,0.72)';
  crCtx.fillRect(50, 116, 156, 24);
  crCtx.fillStyle = 'rgba(226,214,178,0.92)';
  crCtx.font = 'bold 16px monospace';
  crCtx.textAlign = 'center';
  crCtx.fillText('ГРУЗ 47-Б', 128, 134);
  const crateMap = track(configureTex(crC, true, aniso, 1, 1));
  const crateNormal = track(configureTex(heightToNormalCanvas(crBC, 2.2), false, aniso, 1, 1));

  // 5. Sandbag burlap
  const [sbC, sbCtx] = makeCanvas(256);
  const [sbBC, sbBCtx] = makeCanvas(256);
  const rng5 = mulberry32(505);
  sbCtx.fillStyle = '#847458';
  sbCtx.fillRect(0, 0, 256, 256);
  sbBCtx.fillStyle = '#707070';
  sbBCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
    sbCtx.fillStyle = i % 2 === 0 ? 'rgba(42,32,20,0.18)' : 'rgba(218,202,168,0.12)';
    sbCtx.fillRect(i * 4, 0, 2, 256);
    sbCtx.fillRect(0, i * 4, 256, 2);
    sbBCtx.fillStyle = i % 2 === 0 ? '#404040' : '#a8a8a8';
    sbBCtx.fillRect(i * 4, 0, 2, 256);
    sbBCtx.fillRect(0, i * 4, 256, 2);
  }
  for (let i = 0; i < 700; i++) {
    sbCtx.fillStyle = `rgba(52,40,24,${rng5() * 0.22})`;
    sbCtx.fillRect(rng5() * 256, rng5() * 256, 6, 6);
  }
  const sandbagMap = track(configureTex(sbC, true, aniso, 2, 1));
  const sandbagNormal = track(configureTex(heightToNormalCanvas(sbBC, 1.8), false, aniso, 2, 1));

  // 6. Rich alpine terrain floor (deep pine moss, soil, stone speckles)
  const [terC, terCtx] = makeCanvas(512);
  const [terBC, terBCtx] = makeCanvas(512);
  const rng6 = mulberry32(606);
  terCtx.fillStyle = '#4c593c';
  terCtx.fillRect(0, 0, 512, 512);
  terBCtx.fillStyle = '#808080';
  terBCtx.fillRect(0, 0, 512, 512);
  // Broad organic patches
  for (let i = 0; i < 60; i++) {
    const x = rng6() * 512;
    const y = rng6() * 512;
    const r = 24 + rng6() * 58;
    const g = terCtx.createRadialGradient(x, y, 2, x, y, r);
    const dark = rng6() > 0.45;
    g.addColorStop(0, dark ? 'rgba(34,48,26,0.34)' : 'rgba(96,86,62,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    terCtx.fillStyle = g;
    terCtx.beginPath();
    terCtx.arc(x, y, r, 0, Math.PI * 2);
    terCtx.fill();
  }
  for (let i = 0; i < 12000; i++) {
    const x = rng6() * 512;
    const y = rng6() * 512;
    const s = 1.5 + rng6() * 5;
    const pick = rng6();
    if (pick < 0.48) terCtx.fillStyle = `rgba(48,64,34,${0.22 + rng6() * 0.28})`;
    else if (pick < 0.8) terCtx.fillStyle = `rgba(88,78,56,${0.18 + rng6() * 0.24})`;
    else terCtx.fillStyle = `rgba(108,112,102,${0.24})`;
    terCtx.fillRect(x, y, s, s);
    const bv = 64 + rng6() * 128;
    terBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.28)`;
    terBCtx.fillRect(x, y, s, s);
  }
  const terrainMap = track(configureTex(terC, true, aniso, 26, 26));
  const terrainNormal = track(configureTex(heightToNormalCanvas(terBC, 2.0), false, aniso, 26, 26));

  // 7. Furrowed pine bark
  const [bkC, bkCtx] = makeCanvas(128);
  const [bkBC, bkBCtx] = makeCanvas(128);
  const rng7 = mulberry32(707);
  bkCtx.fillStyle = '#3d2c1e';
  bkCtx.fillRect(0, 0, 128, 128);
  bkBCtx.fillStyle = '#808080';
  bkBCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 280; i++) {
    const x = rng7() * 128;
    const y = rng7() * 128;
    const w = 2.5 + rng7() * 4.5;
    const h = 14 + rng7() * 42;
    const dark = rng7() > 0.4;
    bkCtx.fillStyle = dark ? 'rgba(20,12,8,0.58)' : 'rgba(84,62,42,0.42)';
    bkCtx.fillRect(x, y, w, h);
    bkBCtx.fillStyle = dark ? '#343434' : '#bababa';
    bkBCtx.fillRect(x, y, w, h);
  }
  const barkMap = track(configureTex(bkC, true, aniso, 1, 3));
  const barkNormal = track(configureTex(heightToNormalCanvas(bkBC, 2.4), false, aniso, 1, 3));

  // 8. High-contrast alpine granite rock
  const [rkC, rkCtx] = makeCanvas(256);
  const [rkBC, rkBCtx] = makeCanvas(256);
  const rng8 = mulberry32(808);
  rkCtx.fillStyle = '#5a5c5e';
  rkCtx.fillRect(0, 0, 256, 256);
  rkBCtx.fillStyle = '#808080';
  rkBCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3800; i++) {
    const x = rng8() * 256;
    const y = rng8() * 256;
    const sz = 2 + rng8() * 9;
    const v = 56 + rng8() * 78;
    const lichen = rng8() > 0.92;
    rkCtx.fillStyle = lichen ? `rgba(74,90,62,0.30)` : `rgba(${v},${v - 1},${v + 2},0.32)`;
    rkCtx.fillRect(x, y, sz, sz);
    const bv = 40 + rng8() * 175;
    rkBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.34)`;
    rkBCtx.fillRect(x, y, sz, sz);
  }
  const rockMap = track(configureTex(rkC, true, aniso, 2, 2));
  const rockNormal = track(configureTex(heightToNormalCanvas(rkBC, 2.6), false, aniso, 2, 2));

  // 9. Rich radial contact shadow disc
  const [shC, shCtx] = makeCanvas(128);
  const sg = shCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  sg.addColorStop(0, 'rgba(6,8,10,0.84)');
  sg.addColorStop(0.55, 'rgba(6,8,10,0.40)');
  sg.addColorStop(1, 'rgba(6,8,10,0)');
  shCtx.fillStyle = sg;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = track(new THREE.CanvasTexture(shC));

  // 10. Muzzle flash starburst
  const [mfC, mfCtx] = makeCanvas(128);
  const mg = mfCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  mg.addColorStop(0, 'rgba(255,252,220,1)');
  mg.addColorStop(0.32, 'rgba(255,195,90,0.92)');
  mg.addColorStop(0.65, 'rgba(255,115,35,0.45)');
  mg.addColorStop(1, 'rgba(255,80,10,0)');
  mfCtx.fillStyle = mg;
  mfCtx.fillRect(0, 0, 128, 128);
  mfCtx.save();
  mfCtx.translate(64, 64);
  for (let i = 0; i < 6; i++) {
    mfCtx.rotate(Math.PI / 3);
    mfCtx.fillStyle = 'rgba(255,235,165,0.85)';
    mfCtx.beginPath();
    mfCtx.moveTo(-6, 0);
    mfCtx.lineTo(0, -56);
    mfCtx.lineTo(6, 0);
    mfCtx.closePath();
    mfCtx.fill();
  }
  mfCtx.restore();
  const muzzleFlashMap = track(new THREE.CanvasTexture(mfC));
  muzzleFlashMap.colorSpace = THREE.SRGBColorSpace;

  // 11. Hazard stripe decal
  const [hzC, hzCtx] = makeCanvas(128);
  hzCtx.fillStyle = '#d99a1e';
  hzCtx.fillRect(0, 0, 128, 128);
  hzCtx.fillStyle = '#18191b';
  for (let i = -128; i < 256; i += 32) {
    hzCtx.beginPath();
    hzCtx.moveTo(i, 0);
    hzCtx.lineTo(i + 16, 0);
    hzCtx.lineTo(i + 144, 128);
    hzCtx.lineTo(i + 128, 128);
    hzCtx.closePath();
    hzCtx.fill();
  }
  const hazardStripeMap = track(configureTex(hzC, true, aniso, 2, 1));

  // 12. Brushed machined gunmetal normal/bump
  const [bmC, bmCtx] = makeCanvas(256);
  const rng9 = mulberry32(909);
  bmCtx.fillStyle = '#808080';
  bmCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 102 + (rng9() - 0.5) * 68;
    bmCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bmCtx.fillRect(0, y, 256, 1);
  }
  for (let i = 0; i < 520; i++) {
    bmCtx.fillStyle = rng9() > 0.5 ? 'rgba(230,230,230,0.22)' : 'rgba(24,24,24,0.28)';
    bmCtx.fillRect(rng9() * 256, rng9() * 256, 28 + rng9() * 96, 1);
  }
  const metalNormal = track(configureTex(heightToNormalCanvas(bmC, 1.8), false, aniso, 2, 2));

  // 13. Clean photorealistic wet-edge highway tarmac (tire ruts + longitudinal hairline joints — ZERO scribble lines!)
  const [rdC, rdCtx] = makeCanvas(512);
  const [rdBC, rdBCtx] = makeCanvas(512);
  const rng10 = mulberry32(1010);
  rdCtx.fillStyle = '#2d3136';
  rdCtx.fillRect(0, 0, 512, 512);
  rdBCtx.fillStyle = '#7e7e7e';
  rdBCtx.fillRect(0, 0, 512, 512);
  // Crisp uniform tarmac micro-aggregate
  for (let i = 0; i < 20000; i++) {
    const x = rng10() * 512;
    const y = rng10() * 512;
    const sz = 0.9 + rng10() * 1.4;
    const v = 34 + rng10() * 24;
    rdCtx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    rdCtx.fillRect(x, y, sz, sz);
    const bv = 104 + rng10() * 48;
    rdBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    rdBCtx.fillRect(x, y, sz, sz);
  }
  // Subtle dark longitudinal tire polish bands
  for (const tx of [140, 212, 300, 372]) {
    const g = rdCtx.createLinearGradient(tx - 38, 0, tx + 38, 0);
    g.addColorStop(0, 'rgba(14,16,20,0)');
    g.addColorStop(0.5, 'rgba(14,16,20,0.46)');
    g.addColorStop(1, 'rgba(14,16,20,0)');
    rdCtx.fillStyle = g;
    rdCtx.fillRect(tx - 38, 0, 76, 512);
  }
  // Clean straight faint tar-sealed expansion seam down the center & edges
  rdCtx.fillStyle = 'rgba(16,17,19,0.52)';
  rdCtx.fillRect(254, 0, 4, 512);
  rdCtx.fillRect(102, 0, 2, 512);
  rdCtx.fillRect(408, 0, 2, 512);
  // Subtle warm gravel/dust edge feathering
  for (const edge of [0, 1]) {
    const eg = rdCtx.createLinearGradient(edge === 0 ? 0 : 512, 0, edge === 0 ? 64 : 448, 0);
    eg.addColorStop(0, 'rgba(102,92,76,0.56)');
    eg.addColorStop(1, 'rgba(102,92,76,0)');
    rdCtx.fillStyle = eg;
    rdCtx.fillRect(edge === 0 ? 0 : 448, 0, 64, 512);
  }
  // Soft oil/damp patches (no ugly jagged doodle triangles)
  for (let i = 0; i < 10; i++) {
    const ox = 110 + rng10() * 292;
    const oy = rng10() * 512;
    const or = 18 + rng10() * 34;
    const og = rdCtx.createRadialGradient(ox, oy, 2, ox, oy, or);
    og.addColorStop(0, 'rgba(14,16,20,0.28)');
    og.addColorStop(1, 'rgba(14,16,20,0)');
    rdCtx.fillStyle = og;
    rdCtx.beginPath();
    rdCtx.arc(ox, oy, or, 0, Math.PI * 2);
    rdCtx.fill();
  }
  const roadDetailMap = track(configureTex(rdC, true, aniso, 1, 6));
  const roadDetailNormal = track(configureTex(heightToNormalCanvas(rdBC, 1.4), false, aniso, 1, 6));

  // 14. Warm sunlit wispy golden-hour cloud puffs
  const [clC, clCtx] = makeCanvas(256);
  const rng11 = mulberry32(1111);
  clCtx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 32; i++) {
    const cx = 48 + rng11() * 160;
    const cy = 84 + rng11() * 88;
    const r = 28 + rng11() * 48;
    const cg = clCtx.createRadialGradient(cx, cy, 2, cx, cy, r);
    cg.addColorStop(0, 'rgba(255,246,228,0.42)');
    cg.addColorStop(0.52, 'rgba(255,222,188,0.18)');
    cg.addColorStop(1, 'rgba(255,210,170,0)');
    clCtx.fillStyle = cg;
    clCtx.beginPath();
    clCtx.arc(cx, cy, r, 0, Math.PI * 2);
    clCtx.fill();
  }
  const cloudMap = track(new THREE.CanvasTexture(clC));
  cloudMap.colorSpace = THREE.SRGBColorSpace;

  // 15. Organic feathered rain puddle alpha mask
  const [pdC, pdCtx] = makeCanvas(256);
  const rng12 = mulberry32(1212);
  pdCtx.fillStyle = '#000000';
  pdCtx.fillRect(0, 0, 256, 256);
  const lobes = [
    { x: 128, y: 128, r: 78 },
    { x: 92, y: 118, r: 54 },
    { x: 164, y: 136, r: 58 },
    { x: 124, y: 90, r: 46 },
    { x: 146, y: 162, r: 44 },
  ];
  for (const l of lobes) {
    const jx = l.x + (rng12() - 0.5) * 14;
    const jy = l.y + (rng12() - 0.5) * 14;
    const pg = pdCtx.createRadialGradient(jx, jy, l.r * 0.28, jx, jy, l.r);
    pg.addColorStop(0, 'rgba(255,255,255,0.96)');
    pg.addColorStop(0.7, 'rgba(220,220,220,0.52)');
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    pdCtx.fillStyle = pg;
    pdCtx.beginPath();
    pdCtx.arc(jx, jy, l.r, 0, Math.PI * 2);
    pdCtx.fill();
  }
  const puddleAlphaMap = track(new THREE.CanvasTexture(pdC));

  // 16. Crisp multi-tone tactical ripstop camo fabric (for 1P arms, 3P operator & enemies)
  const [cmC, cmCtx] = makeCanvas(512);
  const [cmBC, cmBCtx] = makeCanvas(512);
  const rng13 = mulberry32(1313);
  cmCtx.fillStyle = '#434b3b';
  cmCtx.fillRect(0, 0, 512, 512);
  cmBCtx.fillStyle = '#808080';
  cmBCtx.fillRect(0, 0, 512, 512);
  const camoSwatches = ['#293026', '#5c5e47', '#1f241f', '#726a51', '#384132', '#4c3f2e'];
  for (let i = 0; i < 620; i++) {
    const cx = rng13() * 512;
    const cy = rng13() * 512;
    const w = 14 + rng13() * 48;
    const h = 8 + rng13() * 28;
    cmCtx.fillStyle = camoSwatches[Math.floor(rng13() * camoSwatches.length)];
    cmCtx.globalAlpha = 0.55 + rng13() * 0.35;
    cmCtx.beginPath();
    cmCtx.ellipse(cx, cy, w * 0.5, h * 0.5, rng13() * Math.PI, 0, Math.PI * 2);
    cmCtx.fill();
  }
  cmCtx.globalAlpha = 1;
  // Ripstop grid weave & subtle cloth wrinkle bands
  for (let i = 0; i < 512; i += 4) {
    cmCtx.fillStyle = i % 16 === 0 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.05)';
    cmCtx.fillRect(i, 0, 1, 512);
    cmCtx.fillRect(0, i, 512, 1);
    cmBCtx.fillStyle = i % 16 === 0 ? '#404040' : '#a8a8a8';
    cmBCtx.fillRect(i, 0, 1, 512);
    cmBCtx.fillRect(0, i, 512, 1);
  }
  // Soft fabric crease shadows
  for (let i = 0; i < 20; i++) {
    const y = rng13() * 512;
    const wg = cmBCtx.createLinearGradient(0, y - 16, 0, y + 16);
    wg.addColorStop(0, 'rgba(128,128,128,0)');
    wg.addColorStop(0.5, rng13() > 0.5 ? 'rgba(200,200,200,0.28)' : 'rgba(48,48,48,0.28)');
    wg.addColorStop(1, 'rgba(128,128,128,0)');
    cmBCtx.fillStyle = wg;
    cmBCtx.fillRect(0, y - 16, 512, 32);
  }
  const camoMap = track(configureTex(cmC, true, aniso, 2, 2));
  const camoNormal = track(configureTex(heightToNormalCanvas(cmBC, 2.0), false, aniso, 2, 2));

  // 16b. Bright-balanced Russian Spetsnaz olive-khaki-gray multicam fatigues (prevents crushed black silhouettes)
  const [scC, scCtx] = makeCanvas(512);
  const [scBC, scBCtx] = makeCanvas(512);
  const rngSc = mulberry32(1319);
  scCtx.fillStyle = '#8b8e7b';
  scCtx.fillRect(0, 0, 512, 512);
  scBCtx.fillStyle = '#808080';
  scBCtx.fillRect(0, 0, 512, 512);
  const spetsSwatches = ['#686e5a', '#9ea08b', '#555a49', '#b2ae96', '#79725c', '#4c5243', '#8c8a74'];
  // Organic blotchy Russian moss / A-TACS FG layered patches
  for (let i = 0; i < 420; i++) {
    const cx = rngSc() * 512;
    const cy = rngSc() * 512;
    const rx = 18 + rngSc() * 56;
    const ry = 10 + rngSc() * 34;
    const rot = rngSc() * Math.PI;
    const col = spetsSwatches[Math.floor(rngSc() * spetsSwatches.length)];
    scCtx.fillStyle = col;
    scCtx.globalAlpha = 0.42 + rngSc() * 0.36;
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        if (cx + ox + rx < 0 || cx + ox - rx > 512 || cy + oy + ry < 0 || cy + oy - ry > 512) continue;
        scCtx.beginPath();
        scCtx.ellipse(cx + ox, cy + oy, rx * 0.5, ry * 0.5, rot, 0, Math.PI * 2);
        scCtx.fill();
      }
    }
  }
  // Finer dark/tan tactical micro-specks
  for (let i = 0; i < 720; i++) {
    const cx = rngSc() * 512;
    const cy = rngSc() * 512;
    const rx = 4 + rngSc() * 14;
    const ry = 3 + rngSc() * 10;
    scCtx.fillStyle = rngSc() > 0.48 ? '#474c3e' : '#bcb7a0';
    scCtx.globalAlpha = 0.45 + rngSc() * 0.3;
    scCtx.beginPath();
    scCtx.ellipse(cx, cy, rx * 0.5, ry * 0.5, rngSc() * Math.PI, 0, Math.PI * 2);
    scCtx.fill();
  }
  scCtx.globalAlpha = 1;
  // Ripstop grid weave & subtle cloth wrinkle folds
  for (let i = 0; i < 512; i += 4) {
    const strong = i % 16 === 0;
    scCtx.fillStyle = strong ? 'rgba(20,22,18,0.10)' : 'rgba(255,252,240,0.035)';
    scCtx.fillRect(i, 0, 1, 512);
    scCtx.fillRect(0, i, 512, 1);
    scBCtx.fillStyle = strong ? '#545454' : '#969696';
    scBCtx.fillRect(i, 0, 1, 512);
    scBCtx.fillRect(0, i, 512, 1);
  }
  for (let i = 0; i < 28; i++) {
    const y = rngSc() * 512;
    const h = 14 + rngSc() * 26;
    const g = scCtx.createLinearGradient(0, y - h, 0, y + h);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, rngSc() > 0.5 ? 'rgba(28,28,22,0.12)' : 'rgba(220,218,200,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    scCtx.fillStyle = g;
    scCtx.fillRect(0, y - h, 512, h * 2);
    const bg = scBCtx.createLinearGradient(0, y - h, 0, y + h);
    bg.addColorStop(0, 'rgba(128,128,128,0)');
    bg.addColorStop(0.5, rngSc() > 0.5 ? 'rgba(205,205,205,0.42)' : 'rgba(55,55,55,0.42)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    scBCtx.fillStyle = bg;
    scBCtx.fillRect(0, y - h, 512, h * 2);
  }
  const spetsnazCamoMap = track(configureTex(scC, true, aniso, 2, 2));
  const spetsnazCamoNormal = track(configureTex(heightToNormalCanvas(scBC, 2.2), false, aniso, 2, 2));

  // 16c. Olive-khaki-gray Cordura MOLLE plate carrier texture (horizontal PALS webbing + vertical bar-tacks)
  const [vcC, vcCtx] = makeCanvas(512);
  const [vcBC, vcBCtx] = makeCanvas(512);
  const rngVc = mulberry32(1327);
  vcCtx.fillStyle = '#8b887a';
  vcCtx.fillRect(0, 0, 512, 512);
  vcBCtx.fillStyle = '#747474';
  vcBCtx.fillRect(0, 0, 512, 512);
  // Subtle canvas noise & dirt/wear mottling
  for (let i = 0; i < 4200; i++) {
    const x = rngVc() * 512;
    const y = rngVc() * 512;
    const s = 1 + rngVc() * 3.5;
    const light = rngVc() > 0.5;
    vcCtx.fillStyle = light ? 'rgba(218,214,198,0.08)' : 'rgba(42,40,32,0.10)';
    vcCtx.fillRect(x, y, s, s);
    vcBCtx.fillStyle = light ? 'rgba(155,155,155,0.22)' : 'rgba(90,90,90,0.22)';
    vcBCtx.fillRect(x, y, s, s);
  }
  // Fine Cordura weave
  for (let i = 0; i < 512; i += 3) {
    vcCtx.fillStyle = 'rgba(30,28,22,0.05)';
    vcCtx.fillRect(i, 0, 1, 512);
    vcCtx.fillRect(0, i, 512, 1);
  }
  // Horizontal MOLLE webbing rows with deep bottom shadow and vertical stitch bar-tacks
  for (let y = 32; y < 500; y += 64) {
    // Drop shadow beneath webbing strap
    vcCtx.fillStyle = 'rgba(28,26,20,0.34)';
    vcCtx.fillRect(0, y + 26, 512, 8);
    // Main khaki-olive strap
    vcCtx.fillStyle = '#7c7a6b';
    vcCtx.fillRect(0, y, 512, 26);
    vcCtx.fillStyle = 'rgba(214,210,192,0.16)';
    vcCtx.fillRect(0, y, 512, 4);
    vcBCtx.fillStyle = '#bcbcbc';
    vcBCtx.fillRect(0, y, 512, 26);
    vcBCtx.fillStyle = '#383838';
    vcBCtx.fillRect(0, y + 26, 512, 6);
    // Vertical bar-tack stitches every 64px
    for (let x = 32; x < 512; x += 64) {
      vcCtx.fillStyle = 'rgba(30,28,22,0.52)';
      vcCtx.fillRect(x - 2, y + 2, 4, 22);
      vcCtx.fillStyle = 'rgba(195,190,170,0.35)';
      vcCtx.fillRect(x + 2, y + 3, 1, 20);
      vcBCtx.fillStyle = '#343434';
      vcBCtx.fillRect(x - 2, y, 4, 26);
    }
  }
  // Perimeter subtle fabric wear
  const vestCorduraMap = track(configureTex(vcC, true, aniso, 2.5, 2.5));
  const vestCorduraNormal = track(configureTex(heightToNormalCanvas(vcBC, 2.4), false, aniso, 2.5, 2.5));

  // 16d. Quilted Altyn / K6-3 helmet cover texture (6 vertical stitched panels + cloth sheen)
  const [ahC, ahCtx] = makeCanvas(512);
  const [ahBC, ahBCtx] = makeCanvas(512);
  const rngAh = mulberry32(1333);
  ahCtx.fillStyle = '#7d7c70';
  ahCtx.fillRect(0, 0, 512, 512);
  ahBCtx.fillStyle = '#a0a0a0';
  ahBCtx.fillRect(0, 0, 512, 512);
  // Subtle olive-khaki tonal variation across 8 quilted gores
  const panelCount = 8;
  const pw = 512 / panelCount;
  for (let p = 0; p < panelCount; p++) {
    const shade = (rngAh() - 0.5) * 14;
    const g = ahCtx.createLinearGradient(p * pw, 0, (p + 1) * pw, 0);
    g.addColorStop(0, `rgb(${102 + shade},${101 + shade},${91 + shade})`);
    g.addColorStop(0.18, `rgb(${130 + shade},${129 + shade},${118 + shade})`);
    g.addColorStop(0.5, `rgb(${136 + shade},${135 + shade},${123 + shade})`);
    g.addColorStop(0.82, `rgb(${128 + shade},${127 + shade},${116 + shade})`);
    g.addColorStop(1, `rgb(${98 + shade},${97 + shade},${88 + shade})`);
    ahCtx.fillStyle = g;
    ahCtx.fillRect(p * pw, 0, pw, 512);

    const bg = ahBCtx.createLinearGradient(p * pw, 0, (p + 1) * pw, 0);
    bg.addColorStop(0, '#2e2e2e');
    bg.addColorStop(0.15, '#c8c8c8');
    bg.addColorStop(0.5, '#eaeaea');
    bg.addColorStop(0.85, '#c8c8c8');
    bg.addColorStop(1, '#2e2e2e');
    ahBCtx.fillStyle = bg;
    ahBCtx.fillRect(p * pw, 0, pw, 512);

    // Crisp double stitch line down seam
    ahCtx.strokeStyle = 'rgba(218,214,198,0.42)';
    ahCtx.lineWidth = 2;
    ahCtx.setLineDash([6, 4]);
    ahCtx.beginPath();
    ahCtx.moveTo(p * pw + 5, 0);
    ahCtx.lineTo(p * pw + 5, 512);
    ahCtx.moveTo((p + 1) * pw - 5, 0);
    ahCtx.lineTo((p + 1) * pw - 5, 512);
    ahCtx.stroke();
    ahCtx.setLineDash([]);
  }
  // Fine twill cloth weave over helmet cover
  for (let i = 0; i < 3200; i++) {
    const x = rngAh() * 512;
    const y = rngAh() * 512;
    ahCtx.fillStyle = rngAh() > 0.5 ? 'rgba(255,255,240,0.04)' : 'rgba(22,22,18,0.05)';
    ahCtx.fillRect(x, y, 2, 2);
  }
  // Lower padded brim band shading
  const brimG = ahCtx.createLinearGradient(0, 410, 0, 512);
  brimG.addColorStop(0, 'rgba(30,28,24,0)');
  brimG.addColorStop(0.4, 'rgba(30,28,24,0.34)');
  brimG.addColorStop(0.65, 'rgba(155,152,140,0.22)');
  brimG.addColorStop(1, 'rgba(24,22,18,0.42)');
  ahCtx.fillStyle = brimG;
  ahCtx.fillRect(0, 410, 512, 102);
  const altynHelmetMap = track(configureTex(ahC, true, aniso, 1, 1));
  const altynHelmetNormal = track(configureTex(heightToNormalCanvas(ahBC, 2.2), false, aniso, 1, 1));

  // 16e. Charcoal knit wool balaclava texture (subtle vertical rib weave so head never looks flat black)
  const [bk2C, bk2Ctx] = makeCanvas(256);
  const [bk2BC, bk2BCtx] = makeCanvas(256);
  const rngBk = mulberry32(1341);
  bk2Ctx.fillStyle = '#2d3034';
  bk2Ctx.fillRect(0, 0, 256, 256);
  bk2BCtx.fillStyle = '#808080';
  bk2BCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 4) {
    bk2Ctx.fillStyle = x % 8 === 0 ? 'rgba(80,84,92,0.24)' : 'rgba(12,14,16,0.28)';
    bk2Ctx.fillRect(x, 0, 2, 256);
    bk2BCtx.fillStyle = x % 8 === 0 ? '#a8a8a8' : '#505050';
    bk2BCtx.fillRect(x, 0, 2, 256);
  }
  for (let y = 0; y < 256; y += 6) {
    bk2Ctx.fillStyle = 'rgba(255,255,255,0.035)';
    bk2Ctx.fillRect(0, y, 256, 2);
  }
  for (let i = 0; i < 1400; i++) {
    bk2Ctx.fillStyle = rngBk() > 0.5 ? 'rgba(92,96,104,0.08)' : 'rgba(10,12,14,0.12)';
    bk2Ctx.fillRect(rngBk() * 256, rngBk() * 256, 2, 2);
  }
  const balaclavaKnitMap = track(configureTex(bk2C, true, aniso, 2, 2));
  const balaclavaKnitNormal = track(configureTex(heightToNormalCanvas(bk2BC, 1.8), false, aniso, 2, 2));

  // 16f. High-detail Spetsnaz 3-hole balaclava front face texture (realistic eyes, brows, nose bridge, lips)
  // Painted onto a front-facing curved face patch (UV centered at 0.5, 0.5)
  const [fcC, fcCtx] = makeCanvas(512);
  const rngFc = mulberry32(1355);
  // Base charcoal knit wool matching balaclavaKnitMap
  fcCtx.fillStyle = '#2b2e33';
  fcCtx.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 6) {
    fcCtx.fillStyle = x % 12 === 0 ? 'rgba(72,76,84,0.18)' : 'rgba(10,12,14,0.22)';
    fcCtx.fillRect(x, 0, 3, 512);
  }
  // Soft shading modeling nose bridge & cheekbones across the wool
  const noseGrad = fcCtx.createRadialGradient(256, 270, 12, 256, 285, 130);
  noseGrad.addColorStop(0, 'rgba(95,98,106,0.38)');
  noseGrad.addColorStop(0.45, 'rgba(44,47,52,0.12)');
  noseGrad.addColorStop(1, 'rgba(12,14,18,0.45)');
  fcCtx.fillStyle = noseGrad;
  fcCtx.fillRect(0, 0, 512, 512);

  // Subtle stitched seam contour around lower face/chin matching Altyn operator photo
  fcCtx.strokeStyle = 'rgba(130,134,140,0.32)';
  fcCtx.lineWidth = 4;
  fcCtx.beginPath();
  fcCtx.moveTo(64, 286);
  fcCtx.quadraticCurveTo(256, 468, 448, 286);
  fcCtx.stroke();
  fcCtx.strokeStyle = 'rgba(12,14,16,0.52)';
  fcCtx.lineWidth = 2.5;
  fcCtx.beginPath();
  fcCtx.moveTo(78, 294);
  fcCtx.quadraticCurveTo(256, 450, 434, 294);
  fcCtx.stroke();

  // Helper to paint one realistic human eye cutout
  const drawRealisticEye = (cx: number, cy: number, side: -1 | 1) => {
    fcCtx.save();
    // Knit hole shadow rim
    fcCtx.fillStyle = '#121417';
    fcCtx.beginPath();
    fcCtx.ellipse(cx, cy, 74, 38, side * -0.04, 0, Math.PI * 2);
    fcCtx.fill();
    // Stitched inner border
    fcCtx.strokeStyle = 'rgba(94,98,106,0.6)';
    fcCtx.lineWidth = 3.2;
    fcCtx.stroke();
    // Clip to skin opening
    fcCtx.beginPath();
    fcCtx.ellipse(cx, cy, 67, 33, side * -0.04, 0, Math.PI * 2);
    fcCtx.clip();

    // Realistic bright-balanced warm skin gradient inside opening (stays legible under helmet brim)
    const skinG = fcCtx.createRadialGradient(cx, cy + 5, 10, cx, cy, 70);
    skinG.addColorStop(0, '#eac4a6');
    skinG.addColorStop(0.62, '#d5a584');
    skinG.addColorStop(1, '#8c6048');
    fcCtx.fillStyle = skinG;
    fcCtx.fillRect(cx - 80, cy - 46, 160, 92);

    // Expressive dark arched eyebrow peeking right above eye opening
    fcCtx.strokeStyle = 'rgba(38,26,18,0.88)';
    fcCtx.lineWidth = 6.5;
    fcCtx.lineCap = 'round';
    fcCtx.beginPath();
    fcCtx.moveTo(cx - side * 56, cy - 17);
    fcCtx.quadraticCurveTo(cx - side * 8, cy - 28, cx + side * 50, cy - 15);
    fcCtx.stroke();

    // Upper eyelid crease shadow
    fcCtx.strokeStyle = 'rgba(92,56,40,0.72)';
    fcCtx.lineWidth = 3;
    fcCtx.beginPath();
    fcCtx.ellipse(cx, cy + 2, 46, 20, side * -0.03, Math.PI * 1.1, Math.PI * 1.9);
    fcCtx.stroke();

    // Almond eye sclera opening
    fcCtx.save();
    fcCtx.beginPath();
    fcCtx.moveTo(cx - 43, cy + 4);
    fcCtx.quadraticCurveTo(cx, cy - 19, cx + 43, cy + 4);
    fcCtx.quadraticCurveTo(cx, cy + 21, cx - 43, cy + 4);
    fcCtx.closePath();
    const sclG = fcCtx.createLinearGradient(cx, cy - 15, cx, cy + 18);
    sclG.addColorStop(0, '#cbd0d4');
    sclG.addColorStop(0.32, '#f4f2ee');
    sclG.addColorStop(1, '#dfdcd6');
    fcCtx.fillStyle = sclG;
    fcCtx.fill();
    fcCtx.clip();

    // Soft pink tear duct corner on medial side
    const ductX = cx - side * 38;
    fcCtx.fillStyle = 'rgba(192,108,98,0.78)';
    fcCtx.beginPath();
    fcCtx.arc(ductX, cy + 4, 6.5, 0, Math.PI * 2);
    fcCtx.fill();

    // Crisp realistic steel-blue/gray iris
    const ix = cx;
    const iy = cy + 2;
    const irisG = fcCtx.createRadialGradient(ix, iy, 3, ix, iy, 19);
    irisG.addColorStop(0, '#0e1318');
    irisG.addColorStop(0.36, '#0e1318');
    irisG.addColorStop(0.44, '#6084a4');
    irisG.addColorStop(0.78, '#36526a');
    irisG.addColorStop(1, '#121d28');
    fcCtx.fillStyle = irisG;
    fcCtx.beginPath();
    fcCtx.arc(ix, iy, 18.5, 0, Math.PI * 2);
    fcCtx.fill();

    // Fine iris radial fibers
    fcCtx.strokeStyle = 'rgba(170,202,226,0.38)';
    fcCtx.lineWidth = 1.1;
    for (let a = 0; a < 20; a++) {
      const ang = (a / 20) * Math.PI * 2;
      fcCtx.beginPath();
      fcCtx.moveTo(ix + Math.cos(ang) * 8, iy + Math.sin(ang) * 8);
      fcCtx.lineTo(ix + Math.cos(ang) * 16, iy + Math.sin(ang) * 16);
      fcCtx.stroke();
    }

    // Upper-lid shadow cast onto sclera + iris
    const lidSh = fcCtx.createLinearGradient(cx, cy - 16, cx, cy - 3);
    lidSh.addColorStop(0, 'rgba(14,16,20,0.44)');
    lidSh.addColorStop(1, 'rgba(14,16,20,0)');
    fcCtx.fillStyle = lidSh;
    fcCtx.fillRect(cx - 46, cy - 18, 92, 16);

    // Bright natural catchlight dot
    fcCtx.fillStyle = 'rgba(255,255,255,0.96)';
    fcCtx.beginPath();
    fcCtx.arc(ix - 5.5, iy - 5, 3.8, 0, Math.PI * 2);
    fcCtx.fill();
    fcCtx.restore();

    // Crisp upper & subtle lower eyelashes
    fcCtx.strokeStyle = 'rgba(20,14,12,0.9)';
    fcCtx.lineWidth = 3.5;
    fcCtx.beginPath();
    fcCtx.moveTo(cx - 43, cy + 4);
    fcCtx.quadraticCurveTo(cx, cy - 19, cx + 43, cy + 4);
    fcCtx.stroke();

    fcCtx.strokeStyle = 'rgba(72,46,34,0.56)';
    fcCtx.lineWidth = 1.8;
    fcCtx.beginPath();
    fcCtx.moveTo(cx - 38, cy + 6);
    fcCtx.quadraticCurveTo(cx, cy + 21, cx + 38, cy + 6);
    fcCtx.stroke();

    fcCtx.restore();
  };

  drawRealisticEye(162, 186, -1);
  drawRealisticEye(350, 186, 1);

  // Sculpted knit nose-bridge center highlight & crease folds between eyes
  const nbG = fcCtx.createLinearGradient(224, 170, 288, 170);
  nbG.addColorStop(0, 'rgba(8,10,12,0.52)');
  nbG.addColorStop(0.5, 'rgba(128,132,140,0.42)');
  nbG.addColorStop(1, 'rgba(8,10,12,0.52)');
  fcCtx.fillStyle = nbG;
  fcCtx.fillRect(224, 152, 64, 146);

  // Subtle knitted nostrils/tip shading right above mouth oval
  const tipG = fcCtx.createRadialGradient(256, 286, 6, 256, 286, 46);
  tipG.addColorStop(0, 'rgba(116,120,126,0.34)');
  tipG.addColorStop(0.6, 'rgba(24,26,30,0.1)');
  tipG.addColorStop(1, 'rgba(0,0,0,0)');
  fcCtx.fillStyle = tipG;
  fcCtx.beginPath();
  fcCtx.arc(256, 286, 46, 0, Math.PI * 2);
  fcCtx.fill();

  // Realistic balaclava mouth cutout with skin, stubble & sculpted lips
  fcCtx.save();
  fcCtx.fillStyle = '#121417';
  fcCtx.beginPath();
  fcCtx.ellipse(256, 356, 92, 38, 0, 0, Math.PI * 2);
  fcCtx.fill();
  fcCtx.strokeStyle = 'rgba(94,98,106,0.6)';
  fcCtx.lineWidth = 3.2;
  fcCtx.stroke();

  fcCtx.beginPath();
  fcCtx.ellipse(256, 356, 84, 31, 0, 0, Math.PI * 2);
  fcCtx.clip();

  const mSkinG = fcCtx.createRadialGradient(256, 356, 12, 256, 356, 86);
  mSkinG.addColorStop(0, '#e8c0a2');
  mSkinG.addColorStop(0.65, '#cfa080');
  mSkinG.addColorStop(1, '#8a5d46');
  fcCtx.fillStyle = mSkinG;
  fcCtx.fillRect(156, 314, 200, 88);

  // Subtle light stubble speckles around mouth edge
  for (let i = 0; i < 280; i++) {
    fcCtx.fillStyle = 'rgba(42,32,26,0.22)';
    fcCtx.fillRect(178 + rngFc() * 156, 326 + rngFc() * 64, 1.5, 1.5);
  }
  // Upper lip
  fcCtx.fillStyle = '#aa6e5e';
  fcCtx.beginPath();
  fcCtx.moveTo(192, 356);
  fcCtx.quadraticCurveTo(232, 340, 256, 346);
  fcCtx.quadraticCurveTo(280, 340, 320, 356);
  fcCtx.quadraticCurveTo(256, 354, 192, 356);
  fcCtx.closePath();
  fcCtx.fill();

  // Lower lip with soft natural highlight
  const lipG = fcCtx.createLinearGradient(256, 355, 256, 376);
  lipG.addColorStop(0, '#c28272');
  lipG.addColorStop(0.45, '#dea492');
  lipG.addColorStop(1, '#945d4f');
  fcCtx.fillStyle = lipG;
  fcCtx.beginPath();
  fcCtx.moveTo(194, 357);
  fcCtx.quadraticCurveTo(256, 381, 318, 357);
  fcCtx.quadraticCurveTo(256, 355, 194, 357);
  fcCtx.closePath();
  fcCtx.fill();

  // Mouth parting shadow line
  fcCtx.strokeStyle = 'rgba(48,24,20,0.88)';
  fcCtx.lineWidth = 3;
  fcCtx.beginPath();
  fcCtx.moveTo(192, 357);
  fcCtx.quadraticCurveTo(256, 360, 320, 357);
  fcCtx.stroke();
  fcCtx.restore();

  const spetsnazFaceMap = track(new THREE.CanvasTexture(fcC));
  spetsnazFaceMap.colorSpace = THREE.SRGBColorSpace;
  spetsnazFaceMap.anisotropy = aniso;

  // 16g. Tactical charcoal-olive nubuck boot leather
  const [blC, blCtx] = makeCanvas(256);
  const rngBl = mulberry32(1361);
  blCtx.fillStyle = '#383a38';
  blCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const x = rngBl() * 256;
    const y = rngBl() * 256;
    blCtx.fillStyle = rngBl() > 0.5 ? 'rgba(92,88,78,0.12)' : 'rgba(14,14,14,0.16)';
    blCtx.fillRect(x, y, 2, 2);
  }
  const dustG = blCtx.createLinearGradient(0, 170, 0, 256);
  dustG.addColorStop(0, 'rgba(110,98,76,0)');
  dustG.addColorStop(1, 'rgba(110,98,76,0.34)');
  blCtx.fillStyle = dustG;
  blCtx.fillRect(0, 170, 256, 86);
  const bootLeatherMap = track(configureTex(blC, true, aniso, 1, 1));

  // 17. Civilian car dashboard instrument cluster
  const dbC = document.createElement('canvas');
  dbC.width = 512;
  dbC.height = 160;
  const dbCtx = dbC.getContext('2d')!;
  dbCtx.fillStyle = '#0b0e12';
  dbCtx.fillRect(0, 0, 512, 160);
  dbCtx.strokeStyle = '#252e36';
  dbCtx.lineWidth = 6;
  dbCtx.strokeRect(4, 4, 504, 152);
  const drawGauge = (cx: number, cy: number, r: number, label: string, accent: string) => {
    dbCtx.fillStyle = '#12181d';
    dbCtx.beginPath();
    dbCtx.arc(cx, cy, r, 0, Math.PI * 2);
    dbCtx.fill();
    dbCtx.strokeStyle = accent;
    dbCtx.lineWidth = 3;
    dbCtx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      dbCtx.strokeStyle = i >= 8 ? '#e84c38' : '#dde4e8';
      dbCtx.lineWidth = 2.5;
      dbCtx.beginPath();
      dbCtx.moveTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14));
      dbCtx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
      dbCtx.stroke();
    }
    dbCtx.strokeStyle = '#ff6a38';
    dbCtx.lineWidth = 3;
    dbCtx.beginPath();
    dbCtx.moveTo(cx, cy);
    dbCtx.lineTo(cx - r * 0.45, cy - r * 0.4);
    dbCtx.stroke();
    dbCtx.fillStyle = '#c8d2d9';
    dbCtx.font = 'bold 14px monospace';
    dbCtx.textAlign = 'center';
    dbCtx.fillText(label, cx, cy + r * 0.56);
  };
  drawGauge(145, 84, 56, 'ТАХ · RPM', '#4ea0c8');
  drawGauge(367, 84, 56, 'КМ/Ч', '#e0a23b');
  dbCtx.fillStyle = '#122229';
  dbCtx.fillRect(218, 42, 76, 82);
  dbCtx.strokeStyle = '#2d5868';
  dbCtx.lineWidth = 2;
  dbCtx.strokeRect(218, 42, 76, 82);
  dbCtx.fillStyle = '#6ce2f5';
  dbCtx.font = 'bold 15px monospace';
  dbCtx.textAlign = 'center';
  dbCtx.fillText('DRIVE', 256, 70);
  dbCtx.fillStyle = '#82e89c';
  dbCtx.fillRect(234, 90, 44, 10);
  const dashboardMap = track(new THREE.CanvasTexture(dbC));
  dashboardMap.colorSpace = THREE.SRGBColorSpace;

  // 18. Deep-blue photovoltaic solar panel grid texture
  const [spC, spCtx] = makeCanvas(256);
  spCtx.fillStyle = '#0e1e33';
  spCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      spCtx.fillStyle = (r + c) % 2 === 0 ? '#142c49' : '#10243d';
      spCtx.fillRect(c * 64 + 3, r * 42 + 3, 58, 36);
      spCtx.strokeStyle = 'rgba(180,214,245,0.34)';
      spCtx.lineWidth = 1;
      spCtx.beginPath();
      spCtx.moveTo(c * 64 + 22, r * 42 + 3);
      spCtx.lineTo(c * 64 + 22, r * 42 + 39);
      spCtx.moveTo(c * 64 + 42, r * 42 + 3);
      spCtx.lineTo(c * 64 + 42, r * 42 + 39);
      spCtx.stroke();
    }
  }
  const solarPanelMap = track(configureTex(spC, true, aniso, 2, 1));

  // 19. Architectural industrial window grid (dark tinted glass + mullions + warm amber interior hint)
  const [wfC, wfCtx] = makeCanvas(256);
  wfCtx.fillStyle = '#182430';
  wfCtx.fillRect(0, 0, 256, 256);
  const wGrad = wfCtx.createLinearGradient(0, 0, 0, 256);
  wGrad.addColorStop(0, 'rgba(130,175,215,0.28)');
  wGrad.addColorStop(0.55, 'rgba(22,36,48,0.12)');
  wGrad.addColorStop(1, 'rgba(255,176,88,0.34)');
  wfCtx.fillStyle = wGrad;
  wfCtx.fillRect(0, 0, 256, 256);
  // Subtle horizontal venetian / diagonal glass reflection highlight
  wfCtx.fillStyle = 'rgba(210,232,250,0.12)';
  wfCtx.beginPath();
  wfCtx.moveTo(0, 140);
  wfCtx.lineTo(140, 0);
  wfCtx.lineTo(190, 0);
  wfCtx.lineTo(0, 190);
  wfCtx.closePath();
  wfCtx.fill();
  wfCtx.strokeStyle = '#252a2f';
  wfCtx.lineWidth = 10;
  wfCtx.strokeRect(5, 5, 246, 246);
  for (const x of [85, 170]) {
    wfCtx.beginPath();
    wfCtx.moveTo(x, 0);
    wfCtx.lineTo(x, 256);
    wfCtx.stroke();
  }
  wfCtx.beginPath();
  wfCtx.moveTo(0, 128);
  wfCtx.lineTo(256, 128);
  wfCtx.stroke();
  const windowFacadeMap = track(configureTex(wfC, true, aniso, 1, 1));

  // 21. Crisp Russian-style civilian license plate
  const lpC = document.createElement('canvas');
  lpC.width = 256;
  lpC.height = 64;
  const lpCtx = lpC.getContext('2d')!;
  lpCtx.fillStyle = '#e8e6de';
  lpCtx.fillRect(0, 0, 256, 64);
  lpCtx.strokeStyle = '#1b1d1f';
  lpCtx.lineWidth = 5;
  lpCtx.strokeRect(3, 3, 250, 58);
  lpCtx.beginPath();
  lpCtx.moveTo(196, 0);
  lpCtx.lineTo(196, 64);
  lpCtx.stroke();
  lpCtx.fillStyle = '#141618';
  lpCtx.font = 'bold 34px monospace';
  lpCtx.textAlign = 'center';
  lpCtx.textBaseline = 'middle';
  lpCtx.fillText('К408ЕР', 98, 34);
  lpCtx.font = 'bold 26px monospace';
  lpCtx.fillText('77', 226, 28);
  lpCtx.fillStyle = '#2850a8';
  lpCtx.fillRect(212, 42, 28, 6);
  lpCtx.fillStyle = '#c83028';
  lpCtx.fillRect(212, 48, 28, 6);
  const licensePlateMap = track(new THREE.CanvasTexture(lpC));
  licensePlateMap.colorSpace = THREE.SRGBColorSpace;

  // 22. Parkerized brushed gunmetal steel (machining striations, subtle oil sheen, micro-wear scratches)
  const [wsC, wsCtx] = makeCanvas(512);
  const [wsBC, wsBCtx] = makeCanvas(512);
  const rngWs = mulberry32(2201);
  wsCtx.fillStyle = '#2d3238';
  wsCtx.fillRect(0, 0, 512, 512);
  wsBCtx.fillStyle = '#808080';
  wsBCtx.fillRect(0, 0, 512, 512);
  // Subtle oil/bluing tonal blotches
  for (let i = 0; i < 42; i++) {
    const x = rngWs() * 512;
    const y = rngWs() * 512;
    const r = 28 + rngWs() * 78;
    const warm = rngWs() > 0.5;
    const g = wsCtx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, warm ? 'rgba(64,69,76,0.22)' : 'rgba(24,27,32,0.24)');
    g.addColorStop(1, 'rgba(40,44,50,0)');
    wsCtx.fillStyle = g;
    wsCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Directional brushed lathe/mill lines
  for (let y = 0; y < 512; y++) {
    const v = 38 + Math.round((rngWs() - 0.5) * 18);
    wsCtx.fillStyle = `rgba(${v},${v + 3},${v + 7},0.16)`;
    wsCtx.fillRect(0, y, 512, 1);
    const bv = 114 + Math.round((rngWs() - 0.5) * 32);
    wsBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.34)`;
    wsBCtx.fillRect(0, y, 512, 1);
  }
  // Fine parkerized grain
  for (let i = 0; i < 9000; i++) {
    const x = rngWs() * 512;
    const y = rngWs() * 512;
    const s = 1 + rngWs() * 1.4;
    const v = 26 + rngWs() * 48;
    wsCtx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.18)`;
    wsCtx.fillRect(x, y, s, s);
    const bv = 88 + rngWs() * 82;
    wsBCtx.fillStyle = `rgba(${bv},${bv},${bv},0.28)`;
    wsBCtx.fillRect(x, y, s, s);
  }
  // Crisp micro holster-wear scratches along steel surface
  for (let i = 0; i < 120; i++) {
    const x = rngWs() * 512;
    const y = rngWs() * 512;
    const len = 8 + rngWs() * 42;
    const ang = (rngWs() - 0.5) * 0.45;
    wsCtx.strokeStyle = `rgba(116,124,134,${0.08 + rngWs() * 0.16})`;
    wsCtx.lineWidth = 0.7 + rngWs() * 0.8;
    wsCtx.beginPath();
    wsCtx.moveTo(x, y);
    wsCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    wsCtx.stroke();
    wsBCtx.strokeStyle = `rgba(168,168,168,${0.18 + rngWs() * 0.18})`;
    wsBCtx.lineWidth = 1;
    wsBCtx.beginPath();
    wsBCtx.moveTo(x, y);
    wsBCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    wsBCtx.stroke();
  }
  const weaponSteelMap = track(configureTex(wsC, true, aniso, 1, 1));
  const weaponSteelNormal = track(configureTex(heightToNormalCanvas(wsBC, 1.8), false, aniso, 1, 1));

  // 23. Russian laminated birch / walnut firearm stock wood
  const [wwC, wwCtx] = makeCanvas(512);
  const [wwBC, wwBCtx] = makeCanvas(512);
  const rngWw = mulberry32(2307);
  wwCtx.fillStyle = '#6c3c1e';
  wwCtx.fillRect(0, 0, 512, 512);
  wwBCtx.fillStyle = '#808080';
  wwBCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y++) {
    const wave = Math.sin(y * 0.055) * 8 + Math.sin(y * 0.19) * 3;
    const band = Math.sin((y + wave) * 0.14);
    const r = Math.round(92 + band * 26 + (rngWw() - 0.5) * 14);
    const g = Math.round(48 + band * 14 + (rngWw() - 0.5) * 8);
    const b = Math.round(24 + band * 8 + (rngWw() - 0.5) * 5);
    wwCtx.fillStyle = `rgb(${r},${g},${b})`;
    wwCtx.fillRect(0, y, 512, 1);
    const bv = Math.round(128 + band * 34 + (rngWw() - 0.5) * 20);
    wwBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    wwBCtx.fillRect(0, y, 512, 1);
  }
  // Organic dark wood pores & laminate grain striations
  for (let i = 0; i < 650; i++) {
    const x = rngWw() * 512;
    const y = rngWw() * 512;
    const len = 18 + rngWw() * 88;
    const dark = rngWw() > 0.25;
    wwCtx.strokeStyle = dark ? `rgba(38,18,8,${0.16 + rngWw() * 0.26})` : `rgba(148,92,48,${0.12 + rngWw() * 0.16})`;
    wwCtx.lineWidth = 0.8 + rngWw() * 1.4;
    wwCtx.beginPath();
    wwCtx.moveTo(x, y);
    wwCtx.quadraticCurveTo(x + len * 0.5, y + Math.sin(y * 0.04) * 5, x + len, y + (rngWw() - 0.5) * 4);
    wwCtx.stroke();
    wwBCtx.strokeStyle = dark ? 'rgba(62,62,62,0.28)' : 'rgba(170,170,170,0.22)';
    wwBCtx.lineWidth = 1;
    wwBCtx.beginPath();
    wwBCtx.moveTo(x, y);
    wwBCtx.lineTo(x + len, y + (rngWw() - 0.5) * 3);
    wwBCtx.stroke();
  }
  const weaponWoodMap = track(configureTex(wwC, true, aniso, 1, 1));
  const weaponWoodNormal = track(configureTex(heightToNormalCanvas(wwBC, 2.0), false, aniso, 1, 1));

  // 24. Micro-stippled fiberglass-reinforced tactical polymer
  const [wpC, wpCtx] = makeCanvas(256);
  const [wpBC, wpBCtx] = makeCanvas(256);
  const rngWp = mulberry32(2411);
  wpCtx.fillStyle = '#252927';
  wpCtx.fillRect(0, 0, 256, 256);
  wpBCtx.fillStyle = '#7e7e7e';
  wpBCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 11000; i++) {
    const x = rngWp() * 256;
    const y = rngWp() * 256;
    const rad = 0.7 + rngWp() * 1.3;
    const shade = 26 + rngWp() * 34;
    wpCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 1})`;
    wpCtx.fillRect(x, y, rad, rad);
    const bv = 72 + rngWp() * 124;
    wpBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    wpBCtx.fillRect(x, y, rad, rad);
  }
  // Subtle diamond checkering overlay for grip tactility
  wpBCtx.strokeStyle = 'rgba(42,42,42,0.35)';
  wpBCtx.lineWidth = 0.8;
  for (let k = -256; k < 512; k += 8) {
    wpBCtx.beginPath(); wpBCtx.moveTo(k, 0); wpBCtx.lineTo(k + 256, 256); wpBCtx.stroke();
    wpBCtx.beginPath(); wpBCtx.moveTo(k, 256); wpBCtx.lineTo(k + 256, 0); wpBCtx.stroke();
  }
  const weaponPolymerMap = track(configureTex(wpC, true, aniso, 2, 2));
  const weaponPolymerNormal = track(configureTex(heightToNormalCanvas(wpBC, 2.2), false, aniso, 2, 2));

  // 25. Crisp EOTech-style 68 MOA Holographic Reticle (alpha transparent)
  const [hrC, hrCtx] = makeCanvas(256);
  hrCtx.clearRect(0, 0, 256, 256);
  const hGlow = hrCtx.createRadialGradient(128, 128, 10, 128, 128, 92);
  hGlow.addColorStop(0, 'rgba(255,48,28,0.12)');
  hGlow.addColorStop(0.65, 'rgba(255,48,28,0.06)');
  hGlow.addColorStop(1, 'rgba(255,48,28,0)');
  hrCtx.fillStyle = hGlow;
  hrCtx.fillRect(0, 0, 256, 256);
  hrCtx.strokeStyle = 'rgba(255,48,24,0.92)';
  hrCtx.shadowColor = 'rgba(255,40,20,0.95)';
  hrCtx.shadowBlur = 10;
  hrCtx.lineWidth = 5;
  hrCtx.beginPath();
  hrCtx.arc(128, 128, 56, 0, Math.PI * 2);
  hrCtx.stroke();
  hrCtx.lineWidth = 5;
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    hrCtx.beginPath();
    hrCtx.moveTo(128 + dx * 44, 128 + dy * 44);
    hrCtx.lineTo(128 + dx * 70, 128 + dy * 70);
    hrCtx.stroke();
  }
  hrCtx.fillStyle = '#ff4a2e';
  hrCtx.beginPath();
  hrCtx.arc(128, 128, 5.5, 0, Math.PI * 2);
  hrCtx.fill();
  const weaponHoloReticleMap = track(new THREE.CanvasTexture(hrC));
  weaponHoloReticleMap.colorSpace = THREE.SRGBColorSpace;

  // 26. Razor-sharp Micro Reflex Green Dot Reticle
  const [drC, drCtx] = makeCanvas(128);
  drCtx.clearRect(0, 0, 128, 128);
  const dGlow = drCtx.createRadialGradient(64, 64, 2, 64, 64, 34);
  dGlow.addColorStop(0, 'rgba(130,255,155,0.95)');
  dGlow.addColorStop(0.28, 'rgba(55,255,115,0.52)');
  dGlow.addColorStop(1, 'rgba(40,255,110,0)');
  drCtx.fillStyle = dGlow;
  drCtx.fillRect(0, 0, 128, 128);
  drCtx.fillStyle = '#d8ffe2';
  drCtx.beginPath();
  drCtx.arc(64, 64, 5.5, 0, Math.PI * 2);
  drCtx.fill();
  const weaponDotReticleMap = track(new THREE.CanvasTexture(drC));
  weaponDotReticleMap.colorSpace = THREE.SRGBColorSpace;

  return {
    concreteMap,
    concreteNormal,
    asphaltMap,
    asphaltNormal,
    corrugatedMap,
    corrugatedNormal,
    crateMap,
    crateNormal,
    sandbagMap,
    sandbagNormal,
    terrainMap,
    terrainNormal,
    barkMap,
    barkNormal,
    rockMap,
    rockNormal,
    contactShadowMap,
    muzzleFlashMap,
    hazardStripeMap,
    metalNormal,
    roadDetailMap,
    roadDetailNormal,
    cloudMap,
    puddleAlphaMap,
    camoMap,
    camoNormal,
    spetsnazCamoMap,
    spetsnazCamoNormal,
    vestCorduraMap,
    vestCorduraNormal,
    altynHelmetMap,
    altynHelmetNormal,
    balaclavaKnitMap,
    balaclavaKnitNormal,
    spetsnazFaceMap,
    bootLeatherMap,
    dashboardMap,
    solarPanelMap,
    windowFacadeMap,
    licensePlateMap,
    weaponSteelMap,
    weaponSteelNormal,
    weaponWoodMap,
    weaponWoodNormal,
    weaponPolymerMap,
    weaponPolymerNormal,
    weaponHoloReticleMap,
    weaponDotReticleMap,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
