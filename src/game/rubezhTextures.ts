import * as THREE from 'three';

/**
 * Procedural PBR texture suite exclusively for «Полигон «Рубеж»» (417 867 m²).
 * Every material carries high-albedo color + Sobel tangent-space normal + roughness/alpha
 * so highways, gravel roads, industrial buildings, foliage, and terrain read crisply under ACES sunlight.
 */
export interface RubezhTextureSet {
  highwayAlbedo: THREE.CanvasTexture;
  highwayNormal: THREE.CanvasTexture;
  highwayRoughness: THREE.CanvasTexture;
  gravelRoadAlbedo: THREE.CanvasTexture;
  gravelRoadNormal: THREE.CanvasTexture;
  junctionAlbedo: THREE.CanvasTexture;
  junctionNormal: THREE.CanvasTexture;
  terrainDetailAlbedo: THREE.CanvasTexture;
  terrainDetailNormal: THREE.CanvasTexture;
  pineBoughMap: THREE.CanvasTexture;
  birchGreenMap: THREE.CanvasTexture;
  birchGoldMap: THREE.CanvasTexture;
  shrubLeafMap: THREE.CanvasTexture;
  grassBladeMap: THREE.CanvasTexture;
  birchBarkMap: THREE.CanvasTexture;
  birchBarkNormal: THREE.CanvasTexture;
  factoryFacadeMap: THREE.CanvasTexture;
  factoryFacadeNormal: THREE.CanvasTexture;
  factoryFacadeRoughness: THREE.CanvasTexture;
  brickChimneyMap: THREE.CanvasTexture;
  brickChimneyNormal: THREE.CanvasTexture;
  oilTankMap: THREE.CanvasTexture;
  oilTankNormal: THREE.CanvasTexture;
  villageWallMap: THREE.CanvasTexture;
  villageWallNormal: THREE.CanvasTexture;
  metalRoofMap: THREE.CanvasTexture;
  metalRoofNormal: THREE.CanvasTexture;
  terracottaRoofMap: THREE.CanvasTexture;
  terracottaRoofNormal: THREE.CanvasTexture;
  concreteWallMap: THREE.CanvasTexture;
  concreteWallNormal: THREE.CanvasTexture;
  rockStrataMap: THREE.CanvasTexture;
  rockStrataNormal: THREE.CanvasTexture;
  smokePuffMap: THREE.CanvasTexture;
  moteGlowMap: THREE.CanvasTexture;
  cloudLayerMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  hazardChevronMap: THREE.CanvasTexture;
  dispose: () => void;
}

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

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function heightToNormal(src: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const sCtx = src.getContext('2d')!;
  const data = sCtx.getImageData(0, 0, w, h).data;
  const [out, oCtx] = makeCanvas(w, h);
  const dst = oCtx.createImageData(w, h);
  const d = dst.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return data[(wy * w + wx) * 4] / 255;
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

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1;
      const inv = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * w + x) * 4;
      d[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  oCtx.putImageData(dst, 0, 0);
  return out;
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  clampS = false,
  aniso = 8
): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = clampS ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

function makeHighwayTextures(): {
  albedo: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const W = 512;
  const H = 512;
  const rng = mulberry32(417867);
  const [c, ctx] = makeCanvas(W, H);
  const [hc, hCtx] = makeCanvas(W, H);
  const [rc, rCtx] = makeCanvas(W, H);

  // Base neutral-warm sunlit weathered asphalt (NOT black!)
  ctx.fillStyle = '#62666b';
  ctx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = '#dcdcdc'; // matte asphalt base
  rCtx.fillRect(0, 0, W, H);

  // Dusty gravel shoulders fading cleanly on left & right verges (0..60 and 452..512)
  const drawShoulder = (side: 'left' | 'right') => {
    const grad =
      side === 'left' ? ctx.createLinearGradient(0, 0, 74, 0) : ctx.createLinearGradient(W, 0, W - 74, 0);
    grad.addColorStop(0, '#8d7f63');
    grad.addColorStop(0.32, '#9a8c6e');
    grad.addColorStop(0.62, '#7d7768');
    grad.addColorStop(1, 'rgba(98,102,107,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(side === 'left' ? 0 : W - 74, 0, 74, H);

    // Shoulder roughness is very matte
    rCtx.fillStyle = '#f2f2f2';
    rCtx.fillRect(side === 'left' ? 0 : W - 52, 0, 52, H);
  };
  drawShoulder('left');
  drawShoulder('right');

  // Dual tire wear tracks in both lanes (subtle darkened polished rubber strips)
  const tracks = [142, 198, 314, 370];
  for (const tx of tracks) {
    const tg = ctx.createLinearGradient(tx - 24, 0, tx + 24, 0);
    tg.addColorStop(0, 'rgba(42,45,49,0)');
    tg.addColorStop(0.5, 'rgba(40,42,46,0.34)');
    tg.addColorStop(1, 'rgba(42,45,49,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(tx - 24, 0, 48, H);

    const rg = rCtx.createLinearGradient(tx - 22, 0, tx + 22, 0);
    rg.addColorStop(0, 'rgba(130,130,130,0)');
    rg.addColorStop(0.5, 'rgba(95,95,95,0.55)'); // polished slightly by tires
    rg.addColorStop(1, 'rgba(130,130,130,0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(tx - 22, 0, 44, H);
  }

  // Slight centerline crown oil/grime streak
  const cg = ctx.createLinearGradient(236, 0, 276, 0);
  cg.addColorStop(0, 'rgba(54,56,60,0)');
  cg.addColorStop(0.5, 'rgba(48,50,52,0.18)');
  cg.addColorStop(1, 'rgba(54,56,60,0)');
  ctx.fillStyle = cg;
  ctx.fillRect(236, 0, 40, H);

  // Fine crushed granite aggregate stones & weathering patches
  for (let i = 0; i < 24000; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const inShoulder = x < 54 || x > W - 54;
    const sz = inShoulder ? 1 + rng() * 3.2 : 1 + rng() * 2.0;
    const v = rng();
    if (inShoulder) {
      const lum = Math.round(112 + v * 68);
      ctx.fillStyle = `rgb(${lum + 10},${lum + 2},${lum - 16})`;
      ctx.fillRect(x, y, sz, sz);
      const hv = Math.round(90 + v * 120);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, sz, sz);
    } else {
      const lum = Math.round(72 + v * 58);
      ctx.fillStyle = v > 0.85 ? `rgba(178,176,166,0.5)` : `rgba(${lum},${lum + 2},${lum + 5},0.55)`;
      ctx.fillRect(x, y, sz, sz);
      const hv = Math.round(96 + v * 84);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, sz, sz);
    }
  }

  // Asphalt tar repair crack patches (realistic Eastern European highway feel)
  for (let p = 0; p < 5; p++) {
    const px = 80 + rng() * 310;
    const py = rng() * H;
    const pw = 28 + rng() * 56;
    const ph = 34 + rng() * 78;
    ctx.fillStyle = 'rgba(46,48,52,0.38)';
    ctx.fillRect(px, py, pw, ph);
    rCtx.fillStyle = 'rgba(130,130,130,0.45)';
    rCtx.fillRect(px, py, pw, ph);
  }

  // Thin snaking tar-sealed cracks
  ctx.lineWidth = 2.0;
  hCtx.lineWidth = 2.5;
  for (let k = 0; k < 6; k++) {
    let cx = 75 + rng() * (W - 150);
    let cy = rng() * H;
    ctx.strokeStyle = 'rgba(28,30,32,0.68)';
    hCtx.strokeStyle = '#383838';
    ctx.beginPath();
    hCtx.beginPath();
    ctx.moveTo(cx, cy);
    hCtx.moveTo(cx, cy);
    for (let s = 0; s < 12; s++) {
      cx += (rng() - 0.5) * 32;
      cy += (rng() - 0.25) * 28;
      ctx.lineTo(cx, cy);
      hCtx.lineTo(cx, cy);
    }
    ctx.stroke();
    hCtx.stroke();
  }

  // Solid weathered white outer edge fog-lines (at x = 68 and x = 444)
  const paintLine = (lx: number, ly: number, lw: number, lh: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(lx, ly, lw, lh);
    hCtx.fillStyle = '#a8a8a8';
    hCtx.fillRect(lx, ly, lw, lh);
    // Wear specks through paint so it looks sun-bleached & aged
    for (let i = 0; i < Math.round(lw * lh * 0.08); i++) {
      const sx = lx + rng() * lw;
      const sy = ly + rng() * lh;
      ctx.fillStyle = 'rgba(90,94,98,0.48)';
      ctx.fillRect(sx, sy, 2, 2);
    }
  };
  paintLine(68, 0, 10, H, '#dcd9ce');
  paintLine(W - 78, 0, 10, H, '#dcd9ce');

  // Crisp dashed yellow-cream center dividing line (2 dashes per tile)
  paintLine(W / 2 - 5, 24, 10, 168, '#ebe2c2');
  paintLine(W / 2 - 5, 280, 10, 168, '#ebe2c2');

  // Scattered grass/earth tufts encroaching slightly onto outermost shoulder edge
  for (let i = 0; i < 420; i++) {
    const isLeft = rng() < 0.5;
    const gx = isLeft ? rng() * 24 : W - rng() * 24;
    const gy = rng() * H;
    ctx.fillStyle = rng() < 0.6 ? 'rgba(92,115,58,0.85)' : 'rgba(116,124,68,0.82)';
    ctx.beginPath();
    ctx.ellipse(gx, gy, 3 + rng() * 8, 2 + rng() * 5, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft feathered alpha mask on far outer 22px left & right edges for seamless grass blend!
  const imgData = ctx.getImageData(0, 0, W, H);
  const px = imgData.data;
  for (let y = 0; y < H; y++) {
    const edgeNoise = Math.sin(y * 0.09) * 6 + Math.cos(y * 0.23) * 4;
    for (let x = 0; x < 30; x++) {
      const a = Math.max(0, Math.min(1, (x + edgeNoise - 4) / 20));
      px[(y * W + x) * 4 + 3] = Math.round(a * 255);
    }
    const edgeNoiseR = Math.sin(y * 0.11 + 1.4) * 6 + Math.cos(y * 0.21 + 0.8) * 4;
    for (let x = W - 30; x < W; x++) {
      const dist = W - 1 - x;
      const a = Math.max(0, Math.min(1, (dist + edgeNoiseR - 4) / 20));
      px[(y * W + x) * 4 + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(imgData, 0, 0);

  return {
    albedo: finalizeTex(c, true, 1, 1, true),
    normal: finalizeTex(heightToNormal(hc, 2.2), false, 1, 1, true),
    roughness: finalizeTex(rc, false, 1, 1, true),
  };
}

function makeGravelRoadTextures(): { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const W = 512;
  const H = 512;
  const rng = mulberry32(99104);
  const [c, ctx] = makeCanvas(W, H);
  const [hc, hCtx] = makeCanvas(W, H);

  ctx.fillStyle = '#9c8b6f';
  ctx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, W, H);

  // Two darker compacted tire ruts + grassy raised center strip
  const midGrad = ctx.createLinearGradient(195, 0, 317, 0);
  midGrad.addColorStop(0, 'rgba(98,116,58,0)');
  midGrad.addColorStop(0.5, 'rgba(92,110,54,0.52)');
  midGrad.addColorStop(1, 'rgba(98,116,58,0)');
  ctx.fillStyle = midGrad;
  ctx.fillRect(195, 0, 122, H);

  for (const rx of [146, 366]) {
    const rg = ctx.createLinearGradient(rx - 44, 0, rx + 44, 0);
    rg.addColorStop(0, 'rgba(110,94,72,0)');
    rg.addColorStop(0.5, 'rgba(92,78,56,0.58)');
    rg.addColorStop(1, 'rgba(110,94,72,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(rx - 44, 0, 88, H);
    hCtx.fillStyle = 'rgba(72,72,72,0.55)';
    hCtx.fillRect(rx - 30, 0, 60, H);
  }

  // Dense limestone pebbles & grit
  for (let i = 0; i < 20000; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const r = 1 + rng() * 3.6;
    const v = rng();
    if (v > 0.82) {
      const l = Math.round(182 + rng() * 44);
      ctx.fillStyle = `rgba(${l},${l - 8},${l - 22},0.78)`;
    } else if (v < 0.22) {
      ctx.fillStyle = 'rgba(76,66,50,0.6)';
    } else {
      const l = Math.round(132 + v * 52);
      ctx.fillStyle = `rgba(${l + 10},${l},${l - 22},0.62)`;
    }
    ctx.fillRect(x, y, r, r);
    const hv = Math.round(80 + v * 130);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, r, r);
  }

  // Feathered mossy alpha verges on outer edges
  const img = ctx.getImageData(0, 0, W, H);
  const px = img.data;
  for (let y = 0; y < H; y++) {
    const nL = Math.sin(y * 0.08) * 14 + Math.cos(y * 0.19) * 8;
    const nR = Math.sin(y * 0.09 + 2.2) * 14 + Math.cos(y * 0.17) * 8;
    for (let x = 0; x < 72; x++) {
      const a = Math.max(0, Math.min(1, (x + nL - 8) / 48));
      px[(y * W + x) * 4 + 3] = Math.round(a * 255);
    }
    for (let x = W - 72; x < W; x++) {
      const dist = W - 1 - x;
      const a = Math.max(0, Math.min(1, (dist + nR - 8) / 48));
      px[(y * W + x) * 4 + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    albedo: finalizeTex(c, true, 1, 1, true),
    normal: finalizeTex(heightToNormal(hc, 2.8), false, 1, 1, true),
  };
}

function makeJunctionTextures(): { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const S = 512;
  const rng = mulberry32(31415);
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hCtx] = makeCanvas(S, S);

  ctx.fillStyle = '#606469';
  ctx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);

  for (let i = 0; i < 18000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const v = rng();
    const l = Math.round(74 + v * 58);
    ctx.fillStyle = `rgba(${l},${l + 2},${l + 4},0.5)`;
    ctx.fillRect(x, y, 2, 2);
    const hv = Math.round(100 + v * 75);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }

  // Faded oil ring & worn crosswalk bars along borders
  const oil = ctx.createRadialGradient(S / 2, S / 2, 24, S / 2, S / 2, 220);
  oil.addColorStop(0, 'rgba(38,40,42,0.28)');
  oil.addColorStop(1, 'rgba(38,40,42,0)');
  ctx.fillStyle = oil;
  ctx.fillRect(0, 0, S, S);

  // Subtle rounded-corner crosswalk stripes
  ctx.fillStyle = 'rgba(222,216,198,0.62)';
  for (let i = 0; i < 7; i++) {
    ctx.fillRect(88 + i * 52, 20, 26, 48);
    ctx.fillRect(88 + i * 52, S - 68, 26, 48);
  }

  return {
    albedo: finalizeTex(c, true, 1, 1, true),
    normal: finalizeTex(heightToNormal(hc, 2.0), false, 1, 1, true),
  };
}

function makeTerrainDetailTextures(): { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const S = 512;
  const rng = mulberry32(202607);
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hCtx] = makeCanvas(S, S);

  // High-albedo neutral organic base so vertex biome colors stay vibrant and bright!
  ctx.fillStyle = '#dadccf';
  ctx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);

  // Soft soil/moss patches
  for (let i = 0; i < 160; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const rad = 16 + rng() * 44;
    const dark = rng() < 0.5;
    ctx.fillStyle = dark ? 'rgba(175,180,158,0.28)' : 'rgba(232,235,212,0.32)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    hCtx.fillStyle = dark ? 'rgba(105,105,105,0.25)' : 'rgba(155,155,155,0.25)';
    hCtx.beginPath();
    hCtx.arc(x, y, rad, 0, Math.PI * 2);
    hCtx.fill();
  }

  // Crisp grass micro-blades, dry pine thatch & pebbles
  for (let i = 0; i < 14000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const ang = rng() * Math.PI * 2;
    const len = 3 + rng() * 7;
    const lum = Math.round(168 + rng() * 78);
    ctx.strokeStyle =
      rng() < 0.14 ? `rgba(218,198,148,0.45)` : `rgba(${lum - 6},${lum + 4},${lum - 14},0.55)`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();

    const hv = Math.round(92 + rng() * 120);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }

  return {
    albedo: finalizeTex(c, true, 52, 52),
    normal: finalizeTex(heightToNormal(hc, 2.2), false, 52, 52),
  };
}

function makePineBoughCard(): THREE.CanvasTexture {
  const S = 256;
  const rng = mulberry32(7711);
  const [c, ctx] = makeCanvas(S, S);
  ctx.clearRect(0, 0, S, S);

  // Draw dense radiating spruce twigs with crisp dark-to-sunlit needle layering
  const drawBranch = (ox: number, oy: number, ang: number, len: number, width: number, depth: number) => {
    const ex = ox + Math.cos(ang) * len;
    const ey = oy + Math.sin(ang) * len;

    // Needles flanking the twig
    const steps = Math.max(8, Math.floor(len / 4));
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const nx = ox + (ex - ox) * t;
      const ny = oy + (ey - oy) * t;
      const nLen = width * (1 - t * 0.55) * (0.75 + rng() * 0.45);
      for (const side of [-1, 1]) {
        const na = ang + side * (0.75 + rng() * 0.35);
        // Inner core darker pine green, outer needle tips warm sunlit spruce!
        const light = t * 0.65 + (depth > 0 ? 0.25 : 0) + rng() * 0.22;
        const r = Math.round(22 + light * 48);
        const g = Math.round(48 + light * 76);
        const b = Math.round(24 + light * 32);
        ctx.strokeStyle = `rgb(${r},${g},${b})`;
        ctx.lineWidth = 2.6 - t * 1.1;
        ctx.beginPath();
        ctx.moveTo(nx, ny);
        ctx.lineTo(nx + Math.cos(na) * nLen, ny + Math.sin(na) * nLen);
        ctx.stroke();
      }
    }

    // Woody twig spine
    ctx.strokeStyle = '#3d2f20';
    ctx.lineWidth = Math.max(1.5, 4 - depth * 1.4);
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    if (depth < 1) {
      for (let k = 0.28; k <= 0.78; k += 0.24) {
        const sx = ox + (ex - ox) * k;
        const sy = oy + (ey - oy) * k;
        for (const side of [-1, 1]) {
          drawBranch(sx, sy, ang + side * (0.55 + rng() * 0.25), len * (0.48 - k * 0.2), width * 0.65, depth + 1);
        }
      }
    }
  };

  // Fan 5 main boughs from center-top down into a lush sweeping spruce frond
  const baseAngles = [-Math.PI / 2, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55, -Math.PI / 2 - 1.1, -Math.PI / 2 + 1.1];
  for (let i = 0; i < baseAngles.length; i++) {
    const a = baseAngles[i] + Math.PI; // point downward/outward from branch stem
    drawBranch(128, 38, a, i === 0 ? 185 : i < 3 ? 150 : 112, 26, 0);
  }

  // Fill center core tuft so zero bare gaps at trunk
  for (let i = 0; i < 95; i++) {
    const a = rng() * Math.PI * 2;
    const d = rng() * 48;
    const l = 18 + rng() * 26;
    ctx.strokeStyle = `rgb(${24 + Math.round(rng() * 32)},${54 + Math.round(rng() * 52)},${26 + Math.round(rng() * 24)})`;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * d * 0.5, 118 + Math.sin(a) * d * 0.45);
    ctx.lineTo(128 + Math.cos(a) * (d * 0.5 + l), 118 + Math.sin(a) * (d * 0.45 + l));
    ctx.stroke();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeBirchSprayCard(golden: boolean): THREE.CanvasTexture {
  const S = 256;
  const rng = mulberry32(golden ? 8819 : 8812);
  const [c, ctx] = makeCanvas(S, S);
  ctx.clearRect(0, 0, S, S);

  // Delicate dark twigs
  ctx.strokeStyle = '#473c31';
  for (let b = 0; b < 7; b++) {
    ctx.lineWidth = 3.2 - b * 0.28;
    ctx.beginPath();
    ctx.moveTo(128, 224);
    const tx = 38 + rng() * 180;
    const ty = 26 + rng() * 130;
    ctx.quadraticCurveTo(128 + (tx - 128) * 0.35, 155, tx, ty);
    ctx.stroke();
  }

  // ~130 serrated birch leaves with sunlit variation & airy sky gaps
  for (let i = 0; i < 135; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 102;
    const lx = 128 + Math.cos(a) * r;
    const ly = 124 + Math.sin(a) * r * 0.92;
    const rot = rng() * Math.PI * 2;
    const lw = 11 + rng() * 14;
    const lh = 7 + rng() * 10;

    const shade = 0.65 + (1 - ly / S) * 0.45 + (rng() - 0.5) * 0.25;
    if (golden) {
      ctx.fillStyle = `rgb(${Math.min(255, Math.round(186 * shade))},${Math.min(255, Math.round(148 * shade))},${Math.min(255, Math.round(42 * shade))})`;
    } else {
      ctx.fillStyle = `rgb(${Math.min(255, Math.round(92 * shade))},${Math.min(255, Math.round(138 * shade))},${Math.min(255, Math.round(52 * shade))})`;
    }
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(-lw, 0);
    ctx.quadraticCurveTo(0, -lh, lw, 0);
    ctx.quadraticCurveTo(0, lh, -lw, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeGrassBladeCard(): THREE.CanvasTexture {
  const S = 128;
  const rng = mulberry32(5521);
  const [c, ctx] = makeCanvas(S, S);
  ctx.clearRect(0, 0, S, S);

  for (let i = 0; i < 16; i++) {
    const bx = 10 + (i / 15) * 108 + (rng() - 0.5) * 8;
    const tipX = bx + (rng() - 0.5) * 30;
    const topY = 8 + rng() * 42;
    const g = ctx.createLinearGradient(bx, S, tipX, topY);
    g.addColorStop(0, '#3e5428');
    g.addColorStop(0.55, '#6d8a3c');
    g.addColorStop(1, rng() < 0.25 ? '#d8cf76' : '#a9c462');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(bx - 4.2, S);
    ctx.quadraticCurveTo((bx + tipX) * 0.5 - 3, (S + topY) * 0.5, tipX, topY);
    ctx.quadraticCurveTo((bx + tipX) * 0.5 + 3, (S + topY) * 0.5, bx + 4.2, S);
    ctx.closePath();
    ctx.fill();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBirchBarkTextures(): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const S = 256;
  const rng = mulberry32(6012);
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hCtx] = makeCanvas(S, S);

  ctx.fillStyle = '#e5e0d4';
  ctx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#c8c8c8';
  hCtx.fillRect(0, 0, S, S);

  // Dark horizontal lenticel stripes characteristic of Russian silver birch
  for (let i = 0; i < 95; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const w = 14 + rng() * 48;
    const h = 2 + rng() * 5.5;
    ctx.fillStyle = rng() < 0.25 ? '#2d2925' : '#4a433b';
    ctx.fillRect(x, y, w, h);
    hCtx.fillStyle = '#505050';
    hCtx.fillRect(x, y, w, h);
  }
  // Darker fissured mossy bark near bottom
  const bg = ctx.createLinearGradient(0, S - 70, 0, S);
  bg.addColorStop(0, 'rgba(55,50,42,0)');
  bg.addColorStop(1, 'rgba(42,40,32,0.92)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, S - 70, S, 70);

  return {
    map: finalizeTex(c, true, 1, 1),
    normal: finalizeTex(heightToNormal(hc, 2.0), false, 1, 1),
  };
}

function makeFactoryFacadeTextures(): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const S = 512;
  const rng = mulberry32(1945);
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hCtx] = makeCanvas(S, S);
  const [rc, rCtx] = makeCanvas(S, S);

  // Upper corrugated weathered olive-grey steel cladding
  ctx.fillStyle = '#6c736e';
  ctx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#bcbcbc';
  rCtx.fillRect(0, 0, S, S);

  for (let x = 0; x < S; x += 12) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, 0, 5, S);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x + 6, 0, 6, S);
    hCtx.fillStyle = '#b4b4b4';
    hCtx.fillRect(x, 0, 6, S);
    hCtx.fillStyle = '#4e4e4e';
    hCtx.fillRect(x + 6, 0, 6, S);
  }

  // Concrete reinforced plinth along bottom third
  ctx.fillStyle = '#858278';
  ctx.fillRect(0, 355, S, 157);
  hCtx.fillStyle = '#a0a0a0';
  hCtx.fillRect(0, 355, S, 157);
  ctx.fillStyle = '#53514b';
  ctx.fillRect(0, 348, S, 10);

  // Rust & rain grime drip streaks
  for (let i = 0; i < 65; i++) {
    const gx = rng() * S;
    const gh = 40 + rng() * 190;
    const gg = ctx.createLinearGradient(0, 0, 0, gh);
    gg.addColorStop(0, rng() < 0.45 ? 'rgba(116,66,38,0.42)' : 'rgba(34,38,34,0.34)');
    gg.addColorStop(1, 'rgba(34,38,34,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(gx, rng() * 240, 4 + rng() * 10, gh);
  }

  // Recessed multi-pane industrial factory windows (2 rows × 4 bays)
  for (let row = 0; row < 2; row++) {
    const wy = row === 0 ? 58 : 196;
    for (let col = 0; col < 4; col++) {
      const wx = 26 + col * 122;
      const ww = 92;
      const wh = 82;
      // Dark recess frame
      ctx.fillStyle = '#25292d';
      ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      hCtx.fillStyle = '#202020';
      hCtx.fillRect(wx, wy, ww, wh);
      rCtx.fillStyle = '#282828'; // glossy glass panes
      rCtx.fillRect(wx, wy, ww, wh);

      const lit = (row + col) % 3 === 0;
      const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      if (lit) {
        wg.addColorStop(0, '#c89b5a');
        wg.addColorStop(1, '#7a5a30');
      } else {
        wg.addColorStop(0, '#5a7892');
        wg.addColorStop(1, '#263442');
      }
      ctx.fillStyle = wg;
      ctx.fillRect(wx, wy, ww, wh);

      // Mullion grid bars
      ctx.fillStyle = '#2a2f33';
      for (let gx = 1; gx < 3; gx++) ctx.fillRect(wx + (ww / 3) * gx - 2, wy, 4, wh);
      for (let gy = 1; gy < 2; gy++) ctx.fillRect(wx, wy + (wh / 2) * gy - 2, ww, 4);
    }
  }

  return {
    map: finalizeTex(c, true, 1, 1),
    normal: finalizeTex(heightToNormal(hc, 2.5), false, 1, 1),
    roughness: finalizeTex(rc, false, 1, 1),
  };
}

function makeBrickChimneyTextures(): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const W = 256;
  const H = 512;
  const rng = mulberry32(4411);
  const [c, ctx] = makeCanvas(W, H);
  const [hc, hCtx] = makeCanvas(W, H);

  ctx.fillStyle = '#999289';
  ctx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, W, H);

  // Horizontal concrete casting bands & weathering
  for (let y = 0; y < H; y += 32) {
    const shade = Math.round(138 + (rng() - 0.5) * 32);
    ctx.fillStyle = `rgb(${shade},${shade - 4},${shade - 10})`;
    ctx.fillRect(0, y, W, 30);
    ctx.fillStyle = '#4e4b45';
    ctx.fillRect(0, y + 30, W, 2);
    hCtx.fillStyle = '#383838';
    hCtx.fillRect(0, y + 30, W, 2);
  }

  // Aviation warning red & crisp white stripes near top
  ctx.fillStyle = '#c83a2b';
  ctx.fillRect(0, 26, W, 52);
  ctx.fillStyle = '#e5e0d4';
  ctx.fillRect(0, 78, W, 42);
  ctx.fillStyle = '#c83a2b';
  ctx.fillRect(0, 120, W, 44);

  // Soot darkening near lip
  const soot = ctx.createLinearGradient(0, 0, 0, 62);
  soot.addColorStop(0, 'rgba(20,20,22,0.86)');
  soot.addColorStop(1, 'rgba(20,20,22,0)');
  ctx.fillStyle = soot;
  ctx.fillRect(0, 0, W, 62);

  return {
    map: finalizeTex(c, true, 1, 1),
    normal: finalizeTex(heightToNormal(hc, 2.0), false, 1, 1),
  };
}

function makeOilTankTextures(): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const W = 512;
  const H = 256;
  const rng = mulberry32(7331);
  const [c, ctx] = makeCanvas(W, H);
  const [hc, hCtx] = makeCanvas(W, H);

  ctx.fillStyle = '#c9cdd0';
  ctx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, W, H);

  // Welded steel sheet bands
  for (let y = 0; y < H; y += 64) {
    ctx.fillStyle = '#7f8488';
    ctx.fillRect(0, y, W, 3);
    hCtx.fillStyle = '#c8c8c8';
    hCtx.fillRect(0, y, W, 3);
  }
  for (let x = 0; x < W; x += 128) {
    ctx.fillStyle = 'rgba(110,115,120,0.45)';
    ctx.fillRect(x, 0, 2, H);
  }

  // Painted warning band + Russian stencil
  ctx.fillStyle = '#b9442b';
  ctx.fillRect(0, 108, W, 36);
  ctx.fillStyle = '#f0ead8';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('ОГНЕОПАСНО · ГСМ-4', 28, 133);
  ctx.fillText('ОГНЕОПАСНО · ГСМ-4', 284, 133);

  // Subtle grime & rust streaks
  for (let i = 0; i < 42; i++) {
    const rx = rng() * W;
    const rh = 30 + rng() * 140;
    const g = ctx.createLinearGradient(0, 0, 0, rh);
    g.addColorStop(0, 'rgba(128,74,40,0.34)');
    g.addColorStop(1, 'rgba(128,74,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx, rng() * 110, 3 + rng() * 7, rh);
  }

  return {
    map: finalizeTex(c, true, 1, 1),
    normal: finalizeTex(heightToNormal(hc, 2.0), false, 1, 1),
  };
}

function makeVillageWallTextures(): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const W = 512;
  const H = 256;
  const [c, ctx] = makeCanvas(W, H);
  const [hc, hCtx] = makeCanvas(W, H);

  // Warm sun-baked plaster cottage siding
  ctx.fillStyle = '#cbc1aa';
  ctx.fillRect(0, 0, W, H);
  hCtx.fillStyle = '#909090';
  hCtx.fillRect(0, 0, W, H);

  // Stone foundation plinth
  ctx.fillStyle = '#737068';
  ctx.fillRect(0, 204, W, 52);
  hCtx.fillStyle = '#585858';
  hCtx.fillRect(0, 204, W, 52);

  // Shuttered windows (3 across)
  for (let i = 0; i < 3; i++) {
    const wx = 58 + i * 160;
    const wy = 78;
    // Wooden shutters
    ctx.fillStyle = '#4e6346';
    ctx.fillRect(wx - 22, wy, 20, 72);
    ctx.fillRect(wx + 62, wy, 20, 72);
    // Window frame & glass
    ctx.fillStyle = '#f0ead9';
    ctx.fillRect(wx - 3, wy - 3, 66, 78);
    ctx.fillStyle = '#33485e';
    ctx.fillRect(wx, wy, 60, 72);
    ctx.fillStyle = '#e8e0cf';
    ctx.fillRect(wx + 28, wy, 4, 72);
    ctx.fillRect(wx, wy + 34, 60, 4);
    hCtx.fillStyle = '#303030';
    hCtx.fillRect(wx, wy, 60, 72);
  }

  return {
    map: finalizeTex(c, true, 1, 1),
    normal: finalizeTex(heightToNormal(hc, 2.0), false, 1, 1),
  };
}

function makeRibbedRoofTextures(baseHex: string, darkHex: string): {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
} {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hCtx] = makeCanvas(S, S);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 16) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, 0, 5, S);
    ctx.fillStyle = darkHex;
    ctx.fillRect(x + 12, 0, 4, S);
    hCtx.fillStyle = '#c8c8c8';
    hCtx.fillRect(x, 0, 4, S);
    hCtx.fillStyle = '#404040';
    hCtx.fillRect(x + 12, 0, 4, S);
  }
  return {
    map: finalizeTex(c, true, 2, 2),
    normal: finalizeTex(heightToNormal(hc, 2.4), false, 2, 2),
  };
}

function makeConcreteWallTextures(): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const S = 256;
  const rng = mulberry32(3399);
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hCtx] = makeCanvas(S, S);
  ctx.fillStyle = '#9ea19b';
  ctx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 64) {
    ctx.fillStyle = 'rgba(40,42,40,0.35)';
    ctx.fillRect(0, y, S, 2);
    hCtx.fillStyle = '#424242';
    hCtx.fillRect(0, y, S, 2);
  }
  for (let i = 0; i < 6000; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const l = Math.round(125 + rng() * 65);
    ctx.fillStyle = `rgba(${l},${l + 2},${l - 4},0.36)`;
    ctx.fillRect(x, y, 2, 2);
    const hv = Math.round(100 + rng() * 65);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }
  return {
    map: finalizeTex(c, true, 2, 2),
    normal: finalizeTex(heightToNormal(hc, 2.0), false, 2, 2),
  };
}

function makeRockStrataTextures(): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const S = 256;
  const rng = mulberry32(5120);
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hCtx] = makeCanvas(S, S);
  ctx.fillStyle = '#8a857a';
  ctx.fillRect(0, 0, S, S);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 14) {
    const shade = Math.round(115 + (rng() - 0.5) * 44);
    ctx.fillStyle = `rgb(${shade + 4},${shade},${shade - 8})`;
    ctx.fillRect(0, y, S, 12 + rng() * 6);
    const hv = Math.round(80 + rng() * 110);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(0, y, S, 12);
  }
  for (let i = 0; i < 200; i++) {
    ctx.fillStyle = rng() < 0.25 ? 'rgba(92,108,68,0.28)' : 'rgba(56,52,48,0.24)';
    ctx.fillRect(rng() * S, rng() * S, 12 + rng() * 24, 4 + rng() * 10);
  }
  return {
    map: finalizeTex(c, true, 1, 1),
    normal: finalizeTex(heightToNormal(hc, 2.8), false, 1, 1),
  };
}

function makeSmokePuffMap(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(220,224,228,0.78)');
  g.addColorStop(0.4, 'rgba(182,188,194,0.44)');
  g.addColorStop(0.75, 'rgba(130,138,145,0.14)');
  g.addColorStop(1, 'rgba(110,118,125,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeMoteGlowMap(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,244,1)');
  g.addColorStop(0.35, 'rgba(255,244,205,0.55)');
  g.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeCloudLayerMap(): THREE.CanvasTexture {
  const rng = mulberry32(8111);
  const [c, ctx] = makeCanvas(256, 128);
  ctx.clearRect(0, 0, 256, 128);
  for (let i = 0; i < 18; i++) {
    const cx = 42 + rng() * 172;
    const cy = 44 + rng() * 44;
    const r = 24 + rng() * 34;
    const g = ctx.createRadialGradient(cx, cy - 6, r * 0.1, cx, cy, r);
    g.addColorStop(0, 'rgba(248,250,255,0.72)');
    g.addColorStop(0.55, 'rgba(222,232,244,0.34)');
    g.addColorStop(1, 'rgba(200,216,236,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeContactShadowMap(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(12,16,12,0.55)');
  g.addColorStop(0.55, 'rgba(12,16,12,0.22)');
  g.addColorStop(1, 'rgba(12,16,12,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeHazardChevronMap(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 64);
  ctx.fillStyle = '#e8e4da';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#c83424';
  for (let x = -64; x < 192; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 38, 64);
    ctx.lineTo(x + 22, 64);
    ctx.closePath();
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createRubezhTextureSet(): RubezhTextureSet {
  const hw = makeHighwayTextures();
  const gr = makeGravelRoadTextures();
  const jn = makeJunctionTextures();
  const td = makeTerrainDetailTextures();
  const bb = makeBirchBarkTextures();
  const ff = makeFactoryFacadeTextures();
  const bc = makeBrickChimneyTextures();
  const ot = makeOilTankTextures();
  const vw = makeVillageWallTextures();
  const mr = makeRibbedRoofTextures('#44524a', 'rgba(0,0,0,0.24)');
  const tr = makeRibbedRoofTextures('#8a4734', 'rgba(42,16,10,0.34)');
  const cw = makeConcreteWallTextures();
  const rs = makeRockStrataTextures();

  const set: RubezhTextureSet = {
    highwayAlbedo: hw.albedo,
    highwayNormal: hw.normal,
    highwayRoughness: hw.roughness,
    gravelRoadAlbedo: gr.albedo,
    gravelRoadNormal: gr.normal,
    junctionAlbedo: jn.albedo,
    junctionNormal: jn.normal,
    terrainDetailAlbedo: td.albedo,
    terrainDetailNormal: td.normal,
    pineBoughMap: makePineBoughCard(),
    birchGreenMap: makeBirchSprayCard(false),
    birchGoldMap: makeBirchSprayCard(true),
    shrubLeafMap: makeBirchSprayCard(false),
    grassBladeMap: makeGrassBladeCard(),
    birchBarkMap: bb.map,
    birchBarkNormal: bb.normal,
    factoryFacadeMap: ff.map,
    factoryFacadeNormal: ff.normal,
    factoryFacadeRoughness: ff.roughness,
    brickChimneyMap: bc.map,
    brickChimneyNormal: bc.normal,
    oilTankMap: ot.map,
    oilTankNormal: ot.normal,
    villageWallMap: vw.map,
    villageWallNormal: vw.normal,
    metalRoofMap: mr.map,
    metalRoofNormal: mr.normal,
    terracottaRoofMap: tr.map,
    terracottaRoofNormal: tr.normal,
    concreteWallMap: cw.map,
    concreteWallNormal: cw.normal,
    rockStrataMap: rs.map,
    rockStrataNormal: rs.normal,
    smokePuffMap: makeSmokePuffMap(),
    moteGlowMap: makeMoteGlowMap(),
    cloudLayerMap: makeCloudLayerMap(),
    contactShadowMap: makeContactShadowMap(),
    hazardChevronMap: makeHazardChevronMap(),
    dispose: () => {
      Object.values(set).forEach((v) => {
        if (v instanceof THREE.Texture) v.dispose();
      });
    },
  };
  return set;
}
