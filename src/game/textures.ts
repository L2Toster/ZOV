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
  dashboardMap: THREE.CanvasTexture;
  solarPanelMap: THREE.CanvasTexture;
  windowFacadeMap: THREE.CanvasTexture;
  licensePlateMap: THREE.CanvasTexture;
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
    dashboardMap,
    solarPanelMap,
    windowFacadeMap,
    licensePlateMap,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
