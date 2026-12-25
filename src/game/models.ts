import * as THREE from 'three';
import type { EnemyArchetype, OperatorClassDef, PickupDef, VehicleDef } from './types';
import type { TextureBundle } from './textures';

/**
 * Shared unit geometries cached at module scope and flagged `userData.shared = true`
 * so `disposeObjectResources()` never deletes them. Eliminates ~130+ GPU buffer
 * allocations per character/viewmodel arm during wave transitions.
 */
const _unitGeoCache = new Map<string, THREE.BufferGeometry>();

function getSharedGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = _unitGeoCache.get(key);
  if (!g) {
    g = factory();
    g.userData.shared = true;
    _unitGeoCache.set(key, g);
  }
  return g;
}

const sharedDigitSphere = () => getSharedGeo('dSphere', () => new THREE.SphereGeometry(1, 7, 5));
const sharedDigitCyl = () => getSharedGeo('dCyl', () => new THREE.CylinderGeometry(0.92, 1, 1, 8));
const sharedDigitBox = () => getSharedGeo('dBox', () => new THREE.BoxGeometry(1, 1, 1));
const sharedHitMat = (() => {
  const m = new THREE.MeshBasicMaterial({ visible: false });
  m.userData.shared = true;
  return m;
})();

const _sharedMatCache = new Map<string, THREE.Material>();
function getSharedMat<T extends THREE.Material>(key: string, factory: () => T): T {
  let m = _sharedMatCache.get(key) as T | undefined;
  if (!m) {
    m = factory();
    m.userData.shared = true;
    _sharedMatCache.set(key, m);
  }
  return m;
}

/**
 * Helper to create a soft radial contact shadow disc grounded cleanly above floor.
 */
export function makeContactShadow(tex: THREE.Texture, radiusX: number, radiusZ = radiusX, opacity = 0.45): THREE.Mesh {
  const geo = getSharedGeo('contactShadowPlane', () => {
    const p = new THREE.PlaneGeometry(2, 2);
    p.rotateX(-Math.PI / 2);
    return p;
  });
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(radiusX, 1, radiusZ);
  mesh.position.y = 0.018;
  return mesh;
}

export interface RadarTowerRig {
  group: THREE.Group;
  dishPivot: THREE.Group;
  beaconMat: THREE.MeshBasicMaterial;
}

/**
 * Tall signature landmark at (0, 0, -24), clearly visible straight ahead from spawn.
 * Built from concrete bunker plinth, buttresses, steel lattice mast, observation deck,
 * rotating parabolic radar dish, and aviation warning beacon.
 */
export function buildRadarTower(tex: TextureBundle, castShadows: boolean): RadarTowerRig {
  const group = new THREE.Group();

  const concreteMat = new THREE.MeshStandardMaterial({
    map: tex.concreteMap,
    normalMap: tex.concreteNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.9,
    metalness: 0.04,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x262b30,
    normalMap: tex.metalNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.4,
    metalness: 0.82,
  });
  const rustSteelMat = new THREE.MeshStandardMaterial({
    color: 0x5d3d28,
    roughness: 0.72,
    metalness: 0.46,
  });
  const paintedWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xd4cfc4,
    roughness: 0.46,
    metalness: 0.18,
  });
  const windowMat = new THREE.MeshStandardMaterial({
    map: tex.windowFacadeMap,
    roughness: 0.12,
    metalness: 0.78,
    emissive: 0x523112,
    emissiveIntensity: 0.42,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: tex.hazardStripeMap,
    roughness: 0.62,
    metalness: 0.16,
  });

  // Main concrete base block (matches AABB tower-base: 9.6 x 8.2 x 8.4)
  const base = new THREE.Mesh(new THREE.BoxGeometry(9.6, 8.2, 8.4), concreteMat);
  base.position.y = 4.1;
  base.castShadow = castShadows;
  base.receiveShadow = true;
  group.add(base);

  // Dark hazard plinth skirting around base
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.52, 8.7), hazardMat);
  plinth.position.y = 0.26;
  group.add(plinth);

  // Side concrete buttresses with steel cap plates
  for (const side of [-1, 1]) {
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.8, 5.2, 5.8), concreteMat);
    buttress.position.set(side * 5.4, 2.6, 0);
    buttress.castShadow = castShadows;
    buttress.receiveShadow = true;
    group.add(buttress);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.18, 5.96), darkSteelMat);
    cap.position.set(side * 5.4, 5.25, 0);
    group.add(cap);
  }

  // Overhanging upper parapet collar + dark steel coping trim
  const collar = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.7, 9.4), concreteMat);
  collar.position.y = 8.45;
  collar.castShadow = castShadows;
  collar.receiveShadow = true;
  group.add(collar);
  const coping = new THREE.Mesh(new THREE.BoxGeometry(10.85, 0.2, 9.65), darkSteelMat);
  coping.position.y = 8.85;
  group.add(coping);

  // Rooftop safety railing around observation parapet
  for (const sz of [-4.6, 4.6]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.08, 0.08), darkSteelMat);
    rail.position.set(0, 9.6, sz);
    group.add(rail);
  }
  for (let rx = -5; rx <= 5; rx += 2) {
    for (const sz of [-4.6, 4.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 0.08), darkSteelMat);
      post.position.set(rx, 9.25, sz);
      group.add(post);
    }
  }

  // Armored blast door facing south (+Z toward player spawn) + canopy + warm bulkhead lamp
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.3, 0.44), darkSteelMat);
  doorFrame.position.set(0, 1.65, 4.22);
  group.add(doorFrame);
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.9, 0.24), rustSteelMat);
  doorLeaf.position.set(0, 1.45, 4.34);
  group.add(doorLeaf);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 1.4), darkSteelMat);
  canopy.position.set(0, 3.4, 4.78);
  group.add(canopy);
  const doorLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.14, 0.14),
    new THREE.MeshBasicMaterial({ color: 0xffc872 })
  );
  doorLight.position.set(0, 3.28, 4.82);
  group.add(doorLight);

  // Architectural control deck window strip with mullions & warm interior glow
  const winStrip = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.35, 0.26), windowMat);
  winStrip.position.set(0, 6.48, 4.18);
  group.add(winStrip);
  const winFrameTop = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.16, 0.42), darkSteelMat);
  winFrameTop.position.set(0, 7.22, 4.24);
  const winFrameBot = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.18, 0.48), darkSteelMat);
  winFrameBot.position.set(0, 5.72, 4.28);
  group.add(winFrameTop, winFrameBot);

  // Vertical exterior caged access ladder on left front pillar
  for (const lx of [-3.95, -3.5]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 8.2, 6), darkSteelMat);
    rail.position.set(lx, 4.1, 4.38);
    group.add(rail);
  }
  for (let ly = 0.8; ly <= 8.0; ly += 0.48) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.48, 6), darkSteelMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(-3.725, ly, 4.38);
    group.add(rung);
  }

  // Steel sign plaque "ЗАРЯ · РЛС-04" painted onto front canvas
  const signC = document.createElement('canvas');
  signC.width = 512;
  signC.height = 128;
  const sctx = signC.getContext('2d')!;
  sctx.fillStyle = '#1c2124';
  sctx.fillRect(0, 0, 512, 128);
  sctx.strokeStyle = '#d9962b';
  sctx.lineWidth = 8;
  sctx.strokeRect(8, 8, 496, 112);
  sctx.fillStyle = '#f2ead8';
  sctx.font = 'bold 62px sans-serif';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText('ЗАРЯ · РЛС-04', 256, 66);
  const signTex = new THREE.CanvasTexture(signC);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.3),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.52, metalness: 0.25 })
  );
  signMesh.position.set(0, 4.65, 4.24);
  group.add(signMesh);

  // Rooftop steel mast legs (4 tapered pylons) + diagonal X-bracing
  const legGeo = new THREE.CylinderGeometry(0.18, 0.3, 9.2, 8);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, darkSteelMat);
      leg.position.set(sx * 1.45, 13.1, sz * 1.45);
      leg.rotation.z = sx * 0.12;
      leg.rotation.x = -sz * 0.12;
      leg.castShadow = castShadows;
      group.add(leg);
    }
  }
  for (const by of [10.6, 13.2, 15.8]) {
    const ring = new THREE.Mesh(new THREE.BoxGeometry(2.6 - (by - 10.6) * 0.16, 0.18, 2.6 - (by - 10.6) * 0.16), darkSteelMat);
    ring.position.y = by;
    group.add(ring);
  }

  // Upper turntable platform
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 1.9, 0.5, 14), darkSteelMat);
  deck.position.y = 17.5;
  deck.castShadow = castShadows;
  group.add(deck);

  // Strong grounded contact shadow around tower base
  group.add(makeContactShadow(tex.contactShadowMap, 7.6, 6.8, 0.58));

  // Rotating Radar Dish assembly
  const dishPivot = new THREE.Group();
  dishPivot.position.y = 18.0;
  group.add(dishPivot);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 1.6, 12), darkSteelMat);
  hub.position.y = 0.8;
  dishPivot.add(hub);

  const dishProfile: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const r = (i / 10) * 3.8;
    const y = (r * r) * 0.085;
    dishProfile.push(new THREE.Vector2(r, y));
  }
  const dishGeo = new THREE.LatheGeometry(dishProfile, 24);
  const dishMat = new THREE.MeshStandardMaterial({
    color: 0xd8d3c8,
    roughness: 0.44,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  const dish = new THREE.Mesh(dishGeo, dishMat);
  dish.rotation.x = Math.PI * 0.38;
  dish.position.set(0, 2.7, 0.5);
  dish.castShadow = castShadows;
  dishPivot.add(dish);

  // Feed horn boom
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.2, 8), darkSteelMat);
  boom.rotation.x = Math.PI * 0.88;
  boom.position.set(0, 3.2, 1.95);
  dishPivot.add(boom);

  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.45, 10), paintedWhiteMat);
  horn.rotation.x = Math.PI * 0.88;
  horn.position.set(0, 3.7, 3.2);
  dishPivot.add(horn);

  // Red aviation warning beacon atop lightning rod
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 2.8, 6), darkSteelMat);
  rod.position.y = 2.9;
  dishPivot.add(rod);

  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b24 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), beaconMat);
  beacon.position.y = 4.35;
  dishPivot.add(beacon);

  return { group, dishPivot, beaconMat };
}

/**
 * Composite ribbed steel shipping container with corner castings, locking bars,
 * roof vents, and subtle industrial stencil decal.
 */
export function buildShippingContainer(
  tex: TextureBundle,
  w: number,
  h: number,
  d: number,
  colorHex: number,
  label: string,
  castShadows: boolean
): THREE.Group {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    map: tex.corrugatedMap,
    normalMap: tex.corrugatedNormal,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.52,
    metalness: 0.62,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex).multiplyScalar(0.55),
    normalMap: tex.metalNormal,
    roughness: 0.44,
    metalness: 0.78,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  body.position.y = h / 2;
  body.castShadow = castShadows;
  body.receiveShadow = true;
  group.add(body);

  // Top & bottom edge rails
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.18, d + 0.1), frameMat);
  topRail.position.y = h - 0.09;
  group.add(topRail);

  const botRail = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.18, d + 0.1), frameMat);
  botRail.position.y = 0.09;
  group.add(botRail);

  // Corner vertical posts & ISO castings
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, 0.2), frameMat);
      post.position.set(sx * (w / 2 - 0.04), h / 2, sz * (d / 2 - 0.04));
      group.add(post);
      for (const cy of [0.12, h - 0.12]) {
        const cast = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.28), frameMat);
        cast.position.set(sx * (w / 2 - 0.02), cy, sz * (d / 2 - 0.02));
        group.add(cast);
      }
    }
  }

  // Painted side stencil label
  const sc = document.createElement('canvas');
  sc.width = 256;
  sc.height = 96;
  const ctx = sc.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 96);
  ctx.fillStyle = 'rgba(235,228,210,0.88)';
  ctx.font = 'bold 52px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 48);
  const stex = new THREE.CanvasTexture(sc);
  stex.colorSpace = THREE.SRGBColorSpace;
  const decalMat = new THREE.MeshBasicMaterial({ map: stex, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 });
  const isWideX = w >= d;
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.68), decalMat);
  if (isWideX) {
    decal.position.set(0, h * 0.62, d / 2 + 0.02);
  } else {
    decal.rotation.y = Math.PI / 2;
    decal.position.set(w / 2 + 0.02, h * 0.62, 0);
  }
  group.add(decal);

  group.add(makeContactShadow(tex.contactShadowMap, w * 0.68, d * 0.68, 0.56));
  return group;
}

/**
 * Explosive red ribbed steel barrel with hazard band and contact shadow.
 */
export function buildFuelBarrel(tex: TextureBundle, castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xa82820,
    roughness: 0.42,
    metalness: 0.62,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    map: tex.hazardStripeMap,
    roughness: 0.6,
    metalness: 0.15,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x3b1f1c,
    roughness: 0.35,
    metalness: 0.78,
  });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 16), redMat);
  body.position.y = 0.525;
  body.castShadow = castShadows;
  body.receiveShadow = true;
  group.add(body);

  // Rolling hoops
  for (const ry of [0.22, 0.84]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.368, 0.022, 6, 16), rimMat);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = ry;
    group.add(hoop);
  }

  // Hazard stripe band around middle
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.365, 0.22, 16, 1, true), bandMat);
  band.position.y = 0.54;
  group.add(band);

  // Top cap bung
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8), rimMat);
  cap.position.set(0.14, 1.06, 0.08);
  group.add(cap);

  group.add(makeContactShadow(tex.contactShadowMap, 0.58, 0.58, 0.5));
  return group;
}

/**
 * Grounded medkit or ammo supply pickup crate.
 */
export function buildPickupMesh(def: PickupDef, tex: TextureBundle): { group: THREE.Group; floatPart: THREE.Group } {
  const group = new THREE.Group();
  const floatPart = new THREE.Group();
  floatPart.position.y = 0.42;
  group.add(floatPart);

  if (def.kind === 'medkit') {
    const caseMat = new THREE.MeshStandardMaterial({ color: 0xe6e1d5, roughness: 0.38, metalness: 0.12 });
    const crossMat = new THREE.MeshStandardMaterial({
      color: 0xd1382e,
      emissive: 0x6b140f,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.3), caseMat);
    floatPart.add(body);

    const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.33), crossMat);
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.33), crossMat);
    floatPart.add(hBar, vBar);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.06), new THREE.MeshStandardMaterial({ color: 0x26292b, roughness: 0.6 }));
    handle.position.y = 0.26;
    floatPart.add(handle);
  } else {
    const oliveMat = new THREE.MeshStandardMaterial({ color: 0x45573a, roughness: 0.55, metalness: 0.45 });
    const latchMat = new THREE.MeshStandardMaterial({
      color: 0xe8b53a,
      emissive: 0x6e4e0a,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.8,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.36, 0.34), oliveMat);
    floatPart.add(body);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.38), oliveMat);
    lid.position.y = 0.18;
    floatPart.add(lid);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 0.36), latchMat);
    stripe.position.y = 0.04;
    floatPart.add(stripe);
  }

  // Subtle floor ring beacon
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.66, 20),
    new THREE.MeshBasicMaterial({
      color: def.kind === 'medkit' ? 0x52d681 : 0xe8b53a,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  group.add(ring);

  group.add(makeContactShadow(tex.contactShadowMap, 0.58, 0.58, 0.42));
  return { group, floatPart };
}

/**
 * Sandbag defensive barricade built from stacked sculpted burlap pillows.
 */
export function buildSandbagWall(tex: TextureBundle, width: number, castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const bagMat = new THREE.MeshStandardMaterial({
    color: 0x847458,
    map: tex.sandbagMap,
    normalMap: tex.sandbagNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.95,
    metalness: 0.02,
  });
  const bagGeo = new THREE.BoxGeometry(0.76, 0.28, 0.5);
  const cols = Math.max(3, Math.round(width / 0.72));
  for (let row = 0; row < 4; row++) {
    const stagger = row % 2 === 0 ? 0 : 0.34;
    const count = row % 2 === 0 ? cols : Math.max(2, cols - 1);
    for (let c = 0; c < count; c++) {
      const m = new THREE.Mesh(bagGeo, bagMat);
      m.position.set(
        -((count - 1) * 0.72) / 2 + c * 0.72 + (row % 2 === 0 ? 0 : (stagger - 0.34) * 0.2),
        0.14 + row * 0.26,
        Math.sin(c * 2.1 + row) * 0.06
      );
      m.rotation.y = Math.sin(c * 3.7 + row * 1.4) * 0.07;
      m.scale.set(0.95 + ((c + row) % 3) * 0.04, 1, 0.96);
      m.castShadow = castShadows;
      m.receiveShadow = true;
      group.add(m);
    }
  }
  group.add(makeContactShadow(tex.contactShadowMap, width * 0.62, 0.85, 0.56));
  return group;
}

/**
 * Concrete Jersey barrier (sloped highway cover profile via ExtrudeGeometry).
 */
export function buildJerseyBarrier(tex: TextureBundle, width: number, castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.36, 0);
  shape.lineTo(0.36, 0);
  shape.lineTo(0.32, 0.24);
  shape.lineTo(0.14, 0.52);
  shape.lineTo(0.12, 1.12);
  shape.lineTo(-0.12, 1.12);
  shape.lineTo(-0.14, 0.52);
  shape.lineTo(-0.32, 0.24);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2 });
  geo.center();
  geo.rotateY(Math.PI / 2);

  const mat = new THREE.MeshStandardMaterial({
    map: tex.concreteMap,
    normalMap: tex.concreteNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    color: 0xa6a39a,
    roughness: 0.92,
    metalness: 0.03,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.57;
  mesh.castShadow = castShadows;
  mesh.receiveShadow = true;
  group.add(mesh);

  // Orange hazard reflective strip near top
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.16, 0.13, 0.29),
    new THREE.MeshStandardMaterial({ color: 0xcc6e22, roughness: 0.65 })
  );
  stripe.position.y = 0.98;
  group.add(stripe);

  group.add(makeContactShadow(tex.contactShadowMap, width * 0.62, 0.95, 0.58));
  return group;
}

/**
 * Industrial courtyard streetlamp with subtle warm volumetric glow cone.
 */
export function buildLampPost(castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x22272c, roughness: 0.42, metalness: 0.78 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 6.2, 10), metal);
  pole.position.y = 3.1;
  pole.castShadow = castShadows;
  group.add(pole);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.48, 10), new THREE.MeshStandardMaterial({ color: 0x62605b, roughness: 0.92 }));
  base.position.y = 0.24;
  group.add(base);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), metal);
  arm.position.set(0.68, 6.1, 0);
  group.add(arm);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.15, 0.36), metal);
  hood.position.set(1.32, 6.02, 0);
  group.add(hood);

  const bulb = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.24),
    new THREE.MeshBasicMaterial({ color: 0xffe2a8 })
  );
  bulb.rotation.x = Math.PI / 2;
  bulb.position.set(1.32, 5.93, 0);
  group.add(bulb);

  // Subtle warm atmospheric light cone below fixture
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(2.1, 5.2, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffbe68,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  cone.position.set(1.32, 3.3, 0);
  group.add(cone);

  return group;
}

export interface EnemyRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headMesh: THREE.Mesh;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftKnee: THREE.Object3D;
  rightKnee: THREE.Object3D;
  visorMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  gunPivot: THREE.Group;
  flashMaterials: THREE.MeshStandardMaterial[];
  muzzleOffset: THREE.Vector3;
  telegraphLine: THREE.Line;
  telegraphMat: THREE.LineBasicMaterial;
  hitMeshes: { mesh: THREE.Object3D; isHead: boolean }[];
  accentColor: number;
  isBoss: boolean;
}

interface UnifiedHumanoidOptions {
  tex: TextureBundle;
  castShadows: boolean;
  suitColor: number;
  armorColor: number;
  accentColor: number;
  skinColor?: number;
  clothOffsetLightness?: number;
  scale?: number;
  widthScale?: number;
  isBoss?: boolean;
  isMarksman?: boolean;
  isHeavy?: boolean;
  hasGlowVisor?: boolean;
  weaponType?: 'rifle' | 'sniper' | 'lmg' | 'heavy_cannon';
  faceMinusZ?: boolean;
}

/**
 * Shared full-detail anatomical humanoid rig used identically for the Player (3P)
 * and all Enemy archetypes (soldier, heavy, marksman, mini-bosses).
 * Features unified skeleton: pelvis -> articulated legs (hip/thigh/knee/pad/calf/foot/5 toes)
 * and spine -> torso/plate carrier/backpack/neck/head/helmet + articulated arms
 * (shoulder/pauldron/upperArm/elbow/forearm/watch/glove/5 multi-joint fingers holding weapon).
 */
function buildUnifiedHumanoidRig(opts: UnifiedHumanoidOptions) {
  const {
    tex,
    castShadows,
    suitColor,
    armorColor,
    accentColor,
    skinColor = 0xc89b7e,
    scale = 1.0,
    widthScale = 1.0,
    isBoss = false,
    isMarksman = false,
    isHeavy = false,
    hasGlowVisor = true,
    weaponType = 'rifle',
    faceMinusZ = false,
  } = opts;

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.scale.setScalar(scale);
  root.add(bodyPivot);

  // Inner facing pivot builds anatomy consistently facing +Z; rotated PI for player (-Z forward)
  const modelPivot = new THREE.Group();
  if (faceMinusZ) modelPivot.rotation.y = Math.PI;
  bodyPivot.add(modelPivot);

  const suitMat = new THREE.MeshStandardMaterial({
    color: suitColor,
    map: tex.camoMap,
    normalMap: tex.camoNormal,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 0.9,
    metalness: 0.04,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: armorColor,
    normalMap: tex.metalNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.44,
    metalness: 0.56,
  });
  const pouchMat = getSharedMat('h_pouch', () => new THREE.MeshStandardMaterial({ color: 0x3a372f, roughness: 0.88, metalness: 0.05 }));
  const bootMat = getSharedMat('h_boot', () => new THREE.MeshStandardMaterial({ color: 0x191b1d, roughness: 0.72, metalness: 0.14 }));
  const skinMat = getSharedMat(`h_skin_${skinColor}`, () => new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.68, metalness: 0.02 }));
  const nailMat = getSharedMat('h_nail', () => new THREE.MeshStandardMaterial({ color: 0xe6cbb8, roughness: 0.34, metalness: 0.05 }));
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: isBoss ? 0.95 : hasGlowVisor ? 0.5 : 0.35,
    roughness: 0.28,
    metalness: 0.45,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: hasGlowVisor ? accentColor : 0x1c2c38,
    emissive: hasGlowVisor ? accentColor : 0x112230,
    emissiveIntensity: isBoss ? 1.5 : hasGlowVisor ? 0.95 : 0.25,
    roughness: 0.16,
    metalness: 0.82,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: isBoss ? 1.35 : hasGlowVisor ? 0.75 : 0.28,
    roughness: 0.22,
  });

  const wKey = widthScale.toFixed(2);
  const antH = isBoss ? 0.72 : isMarksman ? 0.64 : 0.42;
  const pauldronR = isBoss ? 0.155 : isHeavy ? 0.135 : 0.115;
  const pKey = pauldronR.toFixed(3);

  // --- Articulated anatomical legs (Hip -> Thigh -> Knee -> Pad -> Calf -> Ankle -> Forefoot -> 5 Toes) ---
  // Note: Inside +Z-facing modelPivot, character's RIGHT side is -X (side = -1) and LEFT is +X (side = +1).
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.135 * widthScale, 0.88, 0);

    const hipJoint = new THREE.Mesh(
      getSharedGeo(`h_hip_${wKey}`, () => new THREE.SphereGeometry(0.095 * widthScale, 12, 10)),
      suitMat
    );
    hip.add(hipJoint);

    const thigh = new THREE.Mesh(
      getSharedGeo(`h_thigh_${wKey}`, () => new THREE.CylinderGeometry(0.102 * widthScale, 0.082 * widthScale, 0.42, 14)),
      suitMat
    );
    thigh.position.y = -0.21;
    thigh.castShadow = castShadows;
    hip.add(thigh);

    const thighStrap = new THREE.Mesh(
      getSharedGeo(`h_tstrap_${wKey}`, () => new THREE.CylinderGeometry(0.104 * widthScale, 0.101 * widthScale, 0.042, 14)),
      pouchMat
    );
    thighStrap.position.y = -0.16;
    hip.add(thighStrap);

    const thighPouch = new THREE.Mesh(
      getSharedGeo('h_tpouch', () => new THREE.BoxGeometry(0.046, 0.13, 0.095)),
      armorMat
    );
    thighPouch.position.set(side * 0.095 * widthScale, -0.19, 0.01);
    hip.add(thighPouch);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const kneeSphere = new THREE.Mesh(
      getSharedGeo(`h_knee_${wKey}`, () => new THREE.SphereGeometry(0.078 * widthScale, 12, 10)),
      suitMat
    );
    knee.add(kneeSphere);

    const kneePad = new THREE.Mesh(
      getSharedGeo(`h_kpad_${wKey}`, () => new THREE.SphereGeometry(0.074 * widthScale, 12, 10)),
      armorMat
    );
    kneePad.position.set(0, 0, 0.052 * widthScale);
    kneePad.scale.set(0.96, 1.04, 0.58);
    knee.add(kneePad);

    const kneeStrap = new THREE.Mesh(
      getSharedGeo(`h_kstrap_${wKey}`, () => new THREE.CylinderGeometry(0.078 * widthScale, 0.078 * widthScale, 0.024, 12)),
      pouchMat
    );
    kneeStrap.position.y = 0.01;
    knee.add(kneeStrap);

    const calf = new THREE.Mesh(
      getSharedGeo(`h_calf_${wKey}`, () => new THREE.CylinderGeometry(0.08 * widthScale, 0.06 * widthScale, 0.36, 14)),
      suitMat
    );
    calf.position.y = -0.19;
    calf.castShadow = castShadows;
    knee.add(calf);

    const shinGuard = new THREE.Mesh(
      getSharedGeo(`h_shin_${wKey}`, () => new THREE.BoxGeometry(0.082 * widthScale, 0.2, 0.024)),
      armorMat
    );
    shinGuard.position.set(0, -0.18, 0.062 * widthScale);
    knee.add(shinGuard);

    // Tactical open-front ankle collar + heel cup + instep strap + sculpted forefoot + 5 articulated toes!
    const ankle = new THREE.Mesh(getSharedGeo('h_ankle', () => new THREE.CylinderGeometry(0.062, 0.058, 0.09, 12)), bootMat);
    ankle.position.y = -0.36;
    knee.add(ankle);

    const heel = new THREE.Mesh(getSharedGeo('h_heel', () => new THREE.BoxGeometry(0.118, 0.088, 0.12)), bootMat);
    heel.position.set(0, -0.405, 0.008);
    knee.add(heel);

    const instepStrap = new THREE.Mesh(getSharedGeo('h_istrap', () => new THREE.BoxGeometry(0.124, 0.036, 0.052)), pouchMat);
    instepStrap.position.set(0, -0.39, 0.082);
    instepStrap.rotation.x = -0.24;
    knee.add(instepStrap);

    const forefoot = new THREE.Mesh(getSharedGeo('h_fboot', () => new THREE.BoxGeometry(0.11, 0.054, 0.092)), skinMat);
    forefoot.position.set(0, -0.418, 0.104);
    knee.add(forefoot);

    // Flip toes forward (+Z) inside modelPivot, preserving medial/inner big-toe side!
    const toes = makeArticulatedToes(side, skinMat, nailMat, 1.0);
    toes.rotation.y = Math.PI;
    toes.position.set(0, -0.424, 0.146);
    knee.add(toes);

    const sole = new THREE.Mesh(getSharedGeo('h_sole', () => new THREE.BoxGeometry(0.124, 0.022, 0.268)), bootMat);
    sole.position.set(0, -0.45, 0.068);
    knee.add(sole);

    modelPivot.add(hip);
    return { hip, knee };
  };

  const rightLegRig = makeLeg(-1); // Character right = -X facing +Z
  const leftLegRig = makeLeg(1);   // Character left  = +X facing +Z

  // --- Torso / Spine Group (Pelvis -> Belt -> Anatomical Torso -> Plate Carrier -> Backpack -> Head -> Arms) ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.88;
  modelPivot.add(torsoGroup);

  const pelvis = new THREE.Mesh(
    getSharedGeo(`h_pelvis_${wKey}`, () => new THREE.CylinderGeometry(0.215 * widthScale, 0.22 * widthScale, 0.21, 16)),
    suitMat
  );
  pelvis.scale.set(1.14, 1, 0.78);
  pelvis.position.y = 0.04;
  pelvis.castShadow = castShadows;
  torsoGroup.add(pelvis);

  const belt = new THREE.Mesh(
    getSharedGeo(`h_belt_${wKey}`, () => new THREE.CylinderGeometry(0.228 * widthScale, 0.228 * widthScale, 0.065, 16)),
    bootMat
  );
  belt.scale.set(1.14, 1, 0.82);
  belt.position.y = 0.12;
  torsoGroup.add(belt);

  const beltPouchGeo = getSharedGeo('h_bpouch', () => new THREE.BoxGeometry(0.085, 0.1, 0.068));
  for (const bx of [-0.14, 0, 0.14]) {
    const bp = new THREE.Mesh(beltPouchGeo, pouchMat);
    bp.position.set(bx * widthScale, 0.11, 0.165);
    torsoGroup.add(bp);
  }

  // Smooth anatomical LatheGeometry torso profile (waist -> ribcage -> chest/shoulders)
  const torsoGeo = getSharedGeo(`h_torso_${wKey}`, () => {
    const torsoProfile = [
      new THREE.Vector2(0.01, 0.08),
      new THREE.Vector2(0.195 * widthScale, 0.11),
      new THREE.Vector2(0.185 * widthScale, 0.22),
      new THREE.Vector2(0.228 * widthScale, 0.39),
      new THREE.Vector2(0.246 * widthScale, 0.54),
      new THREE.Vector2(0.205 * widthScale, 0.63),
      new THREE.Vector2(0.095, 0.66),
    ];
    return new THREE.LatheGeometry(torsoProfile, 18);
  });
  const torso = new THREE.Mesh(torsoGeo, suitMat);
  torso.scale.set(1.12, 1, 0.74);
  torso.castShadow = castShadows;
  torso.receiveShadow = true;
  torsoGroup.add(torso);

  // Contoured ballistic plate carrier vest + shoulder straps + mag pouches + accent badge/core
  const chestW = 0.39 * widthScale;
  const chestPlate = new THREE.Mesh(
    getSharedGeo(`h_chest_${wKey}`, () => new THREE.BoxGeometry(chestW, 0.38, 0.31)),
    armorMat
  );
  chestPlate.position.set(0, 0.42, 0.01);
  chestPlate.castShadow = castShadows;
  torsoGroup.add(chestPlate);

  const collar = new THREE.Mesh(
    getSharedGeo('h_collar', () => new THREE.CylinderGeometry(0.135, 0.155, 0.09, 14)),
    armorMat
  );
  collar.position.set(0, 0.63, 0);
  torsoGroup.add(collar);

  const shStrapGeo = getSharedGeo('h_shstrap', () => new THREE.BoxGeometry(0.072, 0.15, 0.27));
  for (const s of [-1, 1]) {
    const strap = new THREE.Mesh(shStrapGeo, bootMat);
    strap.position.set(s * 0.135 * widthScale, 0.59, 0.005);
    torsoGroup.add(strap);
  }
  const chestPouchGeo = getSharedGeo('h_cpouch', () => new THREE.BoxGeometry(0.09, 0.12, 0.055));
  for (const px of [-0.115, 0, 0.115]) {
    const pouch = new THREE.Mesh(chestPouchGeo, pouchMat);
    pouch.position.set(px * widthScale, 0.34, 0.185);
    torsoGroup.add(pouch);
  }
  const core = new THREE.Mesh(
    getSharedGeo(`h_core_${isBoss ? 'b' : 'n'}`, () =>
      new THREE.BoxGeometry(isBoss ? 0.24 : 0.16, isBoss ? 0.095 : 0.055, 0.045)
    ),
    coreMat
  );
  core.position.set(0, 0.49, 0.175);
  torsoGroup.add(core);

  // Contoured tactical backpack + bedroll + comms antenna + class/faction patch
  const pack = new THREE.Mesh(
    getSharedGeo(`h_pack_${wKey}_${isBoss ? 'b' : 'n'}`, () =>
      new THREE.BoxGeometry(0.3 * widthScale, 0.38, isBoss ? 0.2 : 0.16)
    ),
    pouchMat
  );
  pack.position.set(0, 0.44, -0.19);
  pack.castShadow = castShadows;
  torsoGroup.add(pack);
  const packCap = new THREE.Mesh(
    getSharedGeo(`h_pcap_${wKey}`, () => new THREE.CylinderGeometry(0.072, 0.072, 0.3 * widthScale, 12)),
    armorMat
  );
  packCap.rotation.z = Math.PI / 2;
  packCap.position.set(0, 0.61, -0.19);
  torsoGroup.add(packCap);
  const badge = new THREE.Mesh(getSharedGeo('h_badge', () => new THREE.BoxGeometry(0.19, 0.045, 0.018)), accentMat);
  badge.position.set(0, 0.5, -0.285);
  torsoGroup.add(badge);
  const antenna = new THREE.Mesh(
    getSharedGeo(`h_ant_${antH.toFixed(2)}`, () => new THREE.CylinderGeometry(0.008, 0.012, antH, 6)),
    bootMat
  );
  antenna.position.set(0.11 * widthScale, 0.64 + antH * 0.45, -0.22);
  antenna.rotation.x = -0.14;
  torsoGroup.add(antenna);

  // Tactical neck gaiter, sculpted head, balaclava mask, ballistic helmet, earcom headset, NVG bracket, visor
  const neck = new THREE.Mesh(getSharedGeo('h_neck', () => new THREE.CylinderGeometry(0.088, 0.104, 0.14, 12)), bootMat);
  neck.position.set(0, 0.69, 0);
  torsoGroup.add(neck);

  const headMesh = new THREE.Mesh(getSharedGeo('h_head', () => new THREE.SphereGeometry(0.148, 16, 14)), skinMat);
  headMesh.position.set(0, 0.82, 0.01);
  headMesh.scale.set(0.92, 1.04, 0.96);
  torsoGroup.add(headMesh);

  const mask = new THREE.Mesh(
    getSharedGeo('h_mask', () => new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
    bootMat
  );
  mask.position.set(0, 0.815, 0.012);
  torsoGroup.add(mask);

  const helmet = new THREE.Mesh(
    getSharedGeo('h_helmet', () => new THREE.SphereGeometry(0.175, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.63)),
    armorMat
  );
  helmet.position.set(0, 0.84, 0);
  helmet.castShadow = castShadows;
  torsoGroup.add(helmet);

  const rim = new THREE.Mesh(getSharedGeo('h_rim', () => new THREE.TorusGeometry(0.166, 0.016, 8, 20)), bootMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 0.805, 0);
  torsoGroup.add(rim);

  const earGeo = getSharedGeo('h_ear', () => new THREE.CylinderGeometry(0.048, 0.048, 0.036, 12));
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, bootMat);
    ear.rotation.z = Math.PI / 2;
    ear.position.set(s * 0.164, 0.79, -0.005);
    torsoGroup.add(ear);
  }

  const visor = new THREE.Mesh(getSharedGeo('h_visor', () => new THREE.BoxGeometry(0.24, 0.072, 0.068)), visorMat);
  visor.position.set(0, 0.825, 0.145);
  torsoGroup.add(visor);

  const nvgMount = new THREE.Mesh(getSharedGeo('h_nvg', () => new THREE.BoxGeometry(0.055, 0.042, 0.042)), bootMat);
  nvgMount.position.set(0, 0.895, 0.165);
  torsoGroup.add(nvgMount);

  if (isBoss) {
    const crest = new THREE.Mesh(getSharedGeo('h_crest', () => new THREE.BoxGeometry(0.055, 0.16, 0.34)), accentMat);
    crest.position.set(0, 1.01, -0.01);
    torsoGroup.add(crest);
  }

  // --- Articulated Arms seamlessly joining torso shoulders to weapon with 5-finger gloved hands! ---
  const shoulderX = 0.255 * widthScale;

  const makeArm = (side: -1 | 1) => {
    const isRight = side === -1; // Facing +Z: right = -X
    const shoulder = new THREE.Group();
    shoulder.position.set(side * shoulderX, 0.56, 0);

    const deltoid = new THREE.Mesh(getSharedGeo('h_delt', () => new THREE.SphereGeometry(0.088, 12, 10)), suitMat);
    shoulder.add(deltoid);

    const pauldron = new THREE.Mesh(getSharedGeo(`h_paul_${pKey}`, () => new THREE.SphereGeometry(pauldronR, 14, 10)), armorMat);
    pauldron.position.set(side * 0.02, 0.02, 0);
    pauldron.scale.set(0.92, 0.82, 1.04);
    pauldron.castShadow = castShadows;
    shoulder.add(pauldron);

    const pStripe = new THREE.Mesh(
      getSharedGeo(`h_pstr_${pKey}`, () => new THREE.CylinderGeometry(pauldronR * 0.88, pauldronR * 0.9, 0.022, 14)),
      accentMat
    );
    pStripe.position.set(side * 0.02, 0.036, 0);
    shoulder.add(pStripe);

    if (isBoss) {
      const pod = new THREE.Mesh(getSharedGeo('h_bpod', () => new THREE.CylinderGeometry(0.082, 0.09, 0.36, 12)), armorMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(side * (pauldronR * 0.85), 0.18, 0.04);
      shoulder.add(pod);
      const lens = new THREE.Mesh(getSharedGeo('h_blens', () => new THREE.CylinderGeometry(0.048, 0.048, 0.04, 10)), visorMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(side * (pauldronR * 0.85), 0.18, 0.22);
      shoulder.add(lens);
    }

    const upperArm = new THREE.Mesh(getSharedGeo('h_uarm', () => new THREE.CylinderGeometry(0.072, 0.06, 0.27, 12)), suitMat);
    upperArm.position.y = -0.135;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    const elbowJoint = new THREE.Mesh(getSharedGeo('h_elbj', () => new THREE.SphereGeometry(0.062, 10, 8)), suitMat);
    elbow.add(elbowJoint);
    const elbowPad = new THREE.Mesh(getSharedGeo('h_elbp', () => new THREE.SphereGeometry(0.056, 10, 8)), armorMat);
    elbowPad.position.set(0, 0, -0.028);
    elbow.add(elbowPad);

    const forearm = new THREE.Mesh(getSharedGeo('h_farm', () => new THREE.CylinderGeometry(0.058, 0.046, 0.25, 12)), suitMat);
    forearm.position.y = -0.125;
    elbow.add(forearm);

    const cuff = new THREE.Mesh(getSharedGeo('h_cuff', () => new THREE.CylinderGeometry(0.048, 0.046, 0.028, 12)), pouchMat);
    cuff.position.y = -0.235;
    elbow.add(cuff);

    const hand = new THREE.Group();
    hand.position.set(0, -0.265, 0);
    elbow.add(hand);

    // Fingerless armored leather glove palm + 4 multi-joint fingers + 2-joint thumb!
    const palm = new THREE.Mesh(getSharedGeo('h_palm', () => new THREE.BoxGeometry(0.062, 0.072, 0.036)), bootMat);
    hand.add(palm);

    const thumbSide = isRight ? 1 : -1;
    for (let fi = 0; fi < 4; fi++) {
      const f = makeArticulatedFinger(0.034, 0.024, 0.018, 0.0082, skinMat, nailMat, -0.58, -1.15, -0.78);
      f.rotation.x += Math.PI * 0.5;
      f.position.set((fi - 1.5) * 0.014, -0.036, 0.0);
      hand.add(f);
    }
    const thumb = makeArticulatedFinger(0.03, 0.022, 0.014, 0.009, skinMat, nailMat, -0.38, -0.7, 0);
    thumb.position.set(thumbSide * 0.034, -0.008, 0.008);
    thumb.rotation.set(Math.PI * 0.36, thumbSide * 0.45, 0);
    hand.add(thumb);

    // Two-handed aiming pose anchored directly to weapon pistol grip & foregrip
    if (isRight) {
      shoulder.rotation.set(-0.56, 0, 0.14);
      elbow.rotation.set(-0.98, 0, 0.08);
    } else {
      shoulder.rotation.set(-0.74, -0.36, -0.44);
      elbow.rotation.set(-0.72, 0, -0.18);
    }

    torsoGroup.add(shoulder);
    return { shoulder, elbow, hand };
  };

  const rightArmRig = makeArm(-1); // Right arm (-X)
  const leftArmRig = makeArm(1);   // Left arm  (+X)

  // --- Detailed Weapon held cleanly in both articulated hands ---
  const gunPivot = new THREE.Group();
  gunPivot.position.set(-0.18 * widthScale, 0.36, 0.42);
  torsoGroup.add(gunPivot);

  const gunMat = getSharedMat('h_gun', () => new THREE.MeshStandardMaterial({
    color: 0x1d2124,
    normalMap: tex.metalNormal,
    normalScale: new THREE.Vector2(0.25, 0.25),
    roughness: 0.34,
    metalness: 0.82,
  }));
  const gunLen =
    weaponType === 'heavy_cannon'
      ? 0.92
      : weaponType === 'sniper'
      ? 0.88
      : weaponType === 'lmg'
      ? 0.74
      : 0.62;

  const gunBody = new THREE.Mesh(
    getSharedGeo(`h_gbody_${weaponType}`, () =>
      new THREE.BoxGeometry(weaponType === 'heavy_cannon' ? 0.11 : 0.068, 0.092, gunLen * 0.64)
    ),
    gunMat
  );
  gunBody.position.set(0, 0, gunLen * 0.18);
  gunPivot.add(gunBody);

  const gunBarrel = new THREE.Mesh(
    getSharedGeo(`h_gbar_${weaponType}`, () =>
      new THREE.CylinderGeometry(weaponType === 'heavy_cannon' ? 0.028 : 0.015, weaponType === 'heavy_cannon' ? 0.032 : 0.018, gunLen * 0.56, 12)
    ),
    gunMat
  );
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(0, 0.016, gunLen * 0.62);
  gunPivot.add(gunBarrel);

  const gunStock = new THREE.Mesh(getSharedGeo('h_gstock', () => new THREE.BoxGeometry(0.044, 0.082, 0.22)), bootMat);
  gunStock.position.set(0, -0.012, -0.14);
  gunPivot.add(gunStock);

  const gunGrip = new THREE.Mesh(getSharedGeo('h_ggrip', () => new THREE.BoxGeometry(0.036, 0.115, 0.048)), bootMat);
  gunGrip.position.set(0, -0.075, -0.04);
  gunGrip.rotation.x = -0.28;
  gunPivot.add(gunGrip);

  const gunMag = new THREE.Mesh(getSharedGeo('h_gmag', () => new THREE.BoxGeometry(0.038, 0.135, 0.065)), pouchMat);
  gunMag.position.set(0, -0.082, 0.12);
  gunMag.rotation.x = -0.22;
  gunPivot.add(gunMag);

  const gunOptic = new THREE.Mesh(
    getSharedGeo(`h_gopt_${weaponType === 'sniper' ? 's' : 'n'}`, () =>
      new THREE.BoxGeometry(0.042, 0.042, weaponType === 'sniper' ? 0.22 : 0.072)
    ),
    gunMat
  );
  gunOptic.position.set(0, 0.068, 0.04);
  gunPivot.add(gunOptic);

  root.add(makeContactShadow(tex.contactShadowMap, 0.68 * scale * widthScale, 0.68 * scale * widthScale, isBoss ? 0.65 : 0.52));

  return {
    root,
    bodyPivot,
    modelPivot,
    torsoGroup,
    headMesh,
    helmet,
    visor,
    chestPlate,
    torso,
    pelvis,
    leftHip: leftLegRig.hip,
    rightHip: rightLegRig.hip,
    leftKnee: leftLegRig.knee,
    rightKnee: rightLegRig.knee,
    suitMat,
    armorMat,
    accentMat,
    visorMat,
    coreMat,
    gunPivot,
    rightShoulder: rightArmRig.shoulder,
    rightElbow: rightArmRig.elbow,
    leftShoulder: leftArmRig.shoulder,
    leftElbow: leftArmRig.elbow,
    muzzleOffset: new THREE.Vector3(-0.18 * widthScale * scale, (0.88 + 0.37) * scale, (0.42 + gunLen * 0.92) * scale),
  };
}

/**
 * Builds an articulated tactical combat operative using the exact same full-body rig as the player,
 * differentiated by archetype scale, armor colors, visors, shoulder pods, and weapons.
 */
export function buildEnemyModel(
  archetype: EnemyArchetype,
  tex: TextureBundle,
  castShadows: boolean
): EnemyRig {
  const isBoss = archetype === 'boss_juggernaut' || archetype === 'boss_valkyrie';
  const scale =
    archetype === 'boss_juggernaut'
      ? 1.56
      : archetype === 'boss_valkyrie'
      ? 1.44
      : archetype === 'heavy'
      ? 1.12
      : archetype === 'marksman'
      ? 0.98
      : 1.0;
  const widthScale = isBoss ? 1.24 : archetype === 'heavy' ? 1.12 : 1.0;

  const armorHex =
    archetype === 'boss_juggernaut'
      ? 0x2c2924
      : archetype === 'boss_valkyrie'
      ? 0x24262e
      : archetype === 'heavy'
      ? 0x3b3830
      : archetype === 'marksman'
      ? 0x2c3842
      : 0x34383a;
  const trimHex =
    archetype === 'boss_juggernaut'
      ? 0xffa61a
      : archetype === 'boss_valkyrie'
      ? 0xff3b52
      : archetype === 'heavy'
      ? 0xe09f24
      : archetype === 'marksman'
      ? 0x38c2e0
      : 0xe04836;
  const clothHex = isBoss ? 0x38342f : archetype === 'heavy' ? 0x524c3e : 0x454944;

  const rig = buildUnifiedHumanoidRig({
    tex,
    castShadows,
    suitColor: clothHex,
    armorColor: armorHex,
    accentColor: trimHex,
    skinColor: 0xb68d72,
    scale,
    widthScale,
    isBoss,
    isMarksman: archetype === 'marksman',
    isHeavy: archetype === 'heavy',
    hasGlowVisor: true,
    weaponType: isBoss ? 'heavy_cannon' : archetype === 'marksman' ? 'sniper' : archetype === 'heavy' ? 'lmg' : 'rifle',
    faceMinusZ: false,
  });

  // Aim telegraph laser line (hidden until windup)
  const lineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 1),
  ]);
  const telegraphMat = new THREE.LineBasicMaterial({
    color: trimHex,
    transparent: true,
    opacity: 0.0,
  });
  const telegraphLine = new THREE.Line(lineGeo, telegraphMat);
  telegraphLine.frustumCulled = false;
  rig.root.add(telegraphLine);

  // Clean, accurate invisible hitboxes (3 meshes instead of 60+ tiny toe/limb meshes -> 20x faster raycasting!)
  const headHit = new THREE.Mesh(
    getSharedGeo('hbHead', () => new THREE.SphereGeometry(0.24, 8, 6)),
    sharedHitMat
  );
  headHit.position.set(0, 1.72 * scale, 0.02 * scale);
  headHit.scale.setScalar(scale * (isBoss ? 1.15 : 1.0));
  rig.root.add(headHit);

  const torsoHit = new THREE.Mesh(
    getSharedGeo('hbTorso', () => new THREE.BoxGeometry(0.62, 0.72, 0.46)),
    sharedHitMat
  );
  torsoHit.position.set(0, 1.24 * scale, 0);
  torsoHit.scale.set(scale * widthScale, scale, scale * widthScale);
  rig.root.add(torsoHit);

  const legsHit = new THREE.Mesh(
    getSharedGeo('hbLegs', () => new THREE.BoxGeometry(0.54, 0.88, 0.4)),
    sharedHitMat
  );
  legsHit.position.set(0, 0.44 * scale, 0);
  legsHit.scale.set(scale * widthScale, scale, scale * widthScale);
  rig.root.add(legsHit);

  const hitMeshes: { mesh: THREE.Object3D; isHead: boolean }[] = [
    { mesh: headHit, isHead: true },
    { mesh: torsoHit, isHead: false },
    { mesh: legsHit, isHead: false },
  ];

  return {
    root: rig.root,
    bodyPivot: rig.bodyPivot,
    headMesh: rig.headMesh,
    leftLeg: rig.leftHip,
    rightLeg: rig.rightHip,
    leftKnee: rig.leftKnee,
    rightKnee: rig.rightKnee,
    visorMat: rig.visorMat,
    coreMat: rig.coreMat,
    gunPivot: rig.gunPivot,
    flashMaterials: [rig.armorMat, rig.suitMat, rig.accentMat],
    muzzleOffset: rig.muzzleOffset,
    telegraphLine,
    telegraphMat,
    hitMeshes,
    accentColor: trimHex,
    isBoss,
  };
}

export interface AllyRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftKnee: THREE.Object3D;
  rightKnee: THREE.Object3D;
  beaconMesh: THREE.Mesh;
  muzzleOffset: THREE.Vector3;
}

/**
 * Friendly allied tactical squadmate built from the exact same full-body anatomical rig,
 * styled in unmistakable emerald/cyan friendly colors with a subtle floating diamond tag.
 */
export function buildAllyModel(
  variant: 0 | 1,
  tex: TextureBundle,
  castShadows: boolean
): AllyRig {
  const accentHex = variant === 0 ? 0x38e59b : 0x42cfff;
  const suitHex = variant === 0 ? 0x304a42 : 0x2c3f4f;
  const armorHex = variant === 0 ? 0x1e2b27 : 0x1d2730;

  const rig = buildUnifiedHumanoidRig({
    tex,
    castShadows,
    suitColor: suitHex,
    armorColor: armorHex,
    accentColor: accentHex,
    skinColor: variant === 0 ? 0xc89b7e : 0xb58668,
    scale: 1.0,
    widthScale: 1.0,
    isBoss: false,
    hasGlowVisor: true,
    weaponType: variant === 0 ? 'rifle' : 'lmg',
    faceMinusZ: false,
  });

  // Subtle floating diegetic friendly chevron/diamond above helmet
  const beaconMesh = new THREE.Mesh(
    getSharedGeo('allyDiamond', () => new THREE.OctahedronGeometry(0.11, 0)),
    new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  beaconMesh.position.set(0, 2.28, 0);
  rig.root.add(beaconMesh);

  return {
    root: rig.root,
    bodyPivot: rig.bodyPivot,
    leftLeg: rig.leftHip,
    rightLeg: rig.rightHip,
    leftKnee: rig.leftKnee,
    rightKnee: rig.rightKnee,
    beaconMesh,
    muzzleOffset: rig.muzzleOffset,
  };
}



export interface PlayerLegsRig {
  root: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
}

/**
 * Visible first-person tactical armored legs anchored at player yaw/position.
 * Shows striding boots/kneepads when looking down, crouching, running, or sliding!
 */
export function buildPlayerLegs(): PlayerLegsRig {
  const root = new THREE.Group();
  const pantMat = new THREE.MeshStandardMaterial({ color: 0x3b4036, roughness: 0.9, metalness: 0.04 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x24282b, roughness: 0.44, metalness: 0.56 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.68, metalness: 0.14 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x121415, roughness: 0.92, metalness: 0.05 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x736449, roughness: 0.84 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc89b7e, roughness: 0.68, metalness: 0.02 });
  const nailMat = new THREE.MeshStandardMaterial({ color: 0xe6cbb8, roughness: 0.34, metalness: 0.05 });

  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.155, 0.84, 0);

    // Tapered thigh muscle + rounded hip cap + cargo pocket + holster strap
    const thighCap = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 8), pantMat);
    thighCap.position.set(0, 0.0, 0);
    hip.add(thighCap);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.42, 12), pantMat);
    thigh.position.set(0, -0.2, 0);
    hip.add(thigh);

    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.083, 0.045, 12), trimMat);
    strap.position.set(0, -0.17, 0);
    hip.add(strap);

    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.13, 0.105), trimMat);
    pocket.position.set(side * 0.082, -0.18, 0.01);
    hip.add(pocket);

    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    hip.add(knee);

    // Rounded molded knee joint & titanium guard cap
    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), pantMat);
    knee.add(joint);

    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.056, 0.115, 10), armorMat);
    pad.position.set(0, 0, -0.055);
    pad.scale.set(1, 1, 0.52);
    knee.add(pad);

    const padStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.025, 12), trimMat);
    padStrap.position.set(0, 0.02, 0.004);
    knee.add(padStrap);

    // Tapered calf / shin with matte shin armor strip
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.054, 0.36, 12), pantMat);
    shin.position.set(0, -0.19, 0);
    knee.add(shin);

    const shinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.2, 0.024), armorMat);
    shinGuard.position.set(0, -0.18, -0.058);
    knee.add(shinGuard);

    // Open-front tactical footwrap/sandal ankle + anatomical forefoot + 5 articulated toes!
    const ankleWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.055, 0.085, 12), bootMat);
    ankleWrap.position.set(0, -0.355, 0);
    knee.add(ankleWrap);

    const heelCup = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.082, 0.115), bootMat);
    heelCup.position.set(0, -0.402, -0.012);
    knee.add(heelCup);

    const instepStrap = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.036, 0.052), trimMat);
    instepStrap.position.set(0, -0.39, -0.082);
    instepStrap.rotation.x = 0.26;
    knee.add(instepStrap);

    // Sculpted skin forefoot bridge leading into the 5 individual toes
    const forefoot = new THREE.Mesh(new THREE.BoxGeometry(0.106, 0.052, 0.095), skinMat);
    forefoot.position.set(0, -0.415, -0.102);
    knee.add(forefoot);

    // 5 anatomical articulated toes (medial big toe on inner side: -side)
    const toes = makeArticulatedToes(side, skinMat, nailMat, 1.0);
    toes.position.set(0, -0.422, -0.145);
    knee.add(toes);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.022, 0.265), soleMat);
    sole.position.set(0, -0.451, -0.068);
    knee.add(sole);

    root.add(hip);
    return { hip, knee };
  };

  const l = makeLeg(-1);
  const r = makeLeg(1);

  // Connected pelvis, utility belt & lower plate carrier tucked behind camera eye plane
  // so looking straight down clearly shows belt, mag pouches, thighs, knees, and all 5 toes!
  const bodyPelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.195, 0.16, 14), pantMat);
  bodyPelvis.scale.set(1.12, 1, 0.68);
  bodyPelvis.position.set(0, 0.86, 0.12);
  root.add(bodyPelvis);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.055, 14), bootMat);
  belt.scale.set(1.12, 1, 0.72);
  belt.position.set(0, 0.92, 0.12);
  root.add(belt);

  const torsoMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.185, 0.34, 14), pantMat);
  torsoMesh.scale.set(1.1, 1, 0.64);
  torsoMesh.position.set(0, 1.12, 0.19);
  root.add(torsoMesh);

  const chestVest = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.26, 0.18), armorMat);
  chestVest.position.set(0, 1.14, 0.18);
  root.add(chestVest);

  for (const px of [-0.11, 0, 0.11]) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.1, 0.048), trimMat);
    pouch.position.set(px, 0.95, 0.01);
    root.add(pouch);
  }

  return { root, leftHip: l.hip, rightHip: r.hip, leftKnee: l.knee, rightKnee: r.knee };
}

export interface WeaponViewmodel {
  group: THREE.Group;
  muzzleFlash: THREE.Mesh;
  magMesh: THREE.Object3D;
  pumpMesh?: THREE.Object3D;
  boltMesh?: THREE.Object3D;
  leftArm: THREE.Group;
  leftArmRest: THREE.Vector3;
  leftArmRestRot: THREE.Euler;
  rightArm: THREE.Group;
  muzzleLight: THREE.PointLight;
  magRestY: number;
}

type HandGripPose = 'trigger' | 'c_clamp' | 'cradle' | 'wheel';

/**
 * Builds 5 anatomically proportioned articulated toes (hallux/big toe on the medial/inner side)
 * with proximal + distal phalanges, soft joint rounding, and subtle toenails.
 */
function makeArticulatedToes(
  footSide: -1 | 1,
  skinMat: THREE.Material,
  nailMat: THREE.Material,
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();
  const sphereGeo = sharedDigitSphere();
  const cylGeo = sharedDigitCyl();
  const boxGeo = sharedDigitBox();
  // Big toe is always on the medial (inner) edge: +X for left foot (-1), -X for right foot (+1)
  const medial = -footSide;
  const specs = [
    { off: 0.036, len1: 0.036, len2: 0.028, r: 0.0138, yaw: -0.03 }, // Hallux (big toe)
    { off: 0.012, len1: 0.033, len2: 0.024, r: 0.0098, yaw: 0.01 },  // Second
    { off: -0.008, len1: 0.030, len2: 0.022, r: 0.0092, yaw: 0.04 }, // Third
    { off: -0.027, len1: 0.026, len2: 0.019, r: 0.0085, yaw: 0.08 }, // Fourth
    { off: -0.044, len1: 0.021, len2: 0.015, r: 0.0074, yaw: 0.14 }, // Pinky
  ];
  for (const s of specs) {
    const base = new THREE.Group();
    base.position.set(medial * s.off * scale, 0.002 * scale, 0);
    base.rotation.y = medial * s.yaw;
    base.rotation.x = -0.08;

    const p1 = new THREE.Mesh(cylGeo, skinMat);
    p1.scale.set(s.r * scale, s.len1 * scale, s.r * scale);
    p1.rotation.x = Math.PI / 2;
    p1.position.z = -s.len1 * 0.5 * scale;
    base.add(p1);

    const joint = new THREE.Mesh(sphereGeo, skinMat);
    joint.scale.setScalar(s.r * 0.95 * scale);
    joint.position.z = -s.len1 * scale;
    base.add(joint);

    const tipGroup = new THREE.Group();
    tipGroup.position.set(0, 0, -s.len1 * scale);
    tipGroup.rotation.x = -0.22;

    const p2 = new THREE.Mesh(cylGeo, skinMat);
    p2.scale.set(s.r * 0.9 * scale, s.len2 * scale, s.r * 0.9 * scale);
    p2.rotation.x = Math.PI / 2;
    p2.position.z = -s.len2 * 0.5 * scale;
    tipGroup.add(p2);

    const cap = new THREE.Mesh(sphereGeo, skinMat);
    cap.position.z = -s.len2 * scale;
    cap.scale.set(s.r * 0.82 * scale, s.r * 0.68 * scale, s.r * 0.82 * scale);
    tipGroup.add(cap);

    const nail = new THREE.Mesh(boxGeo, nailMat);
    nail.scale.set(s.r * 1.15 * scale, 0.003 * scale, s.len2 * 0.62 * scale);
    nail.position.set(0, s.r * 0.72 * scale, -s.len2 * 0.66 * scale);
    tipGroup.add(nail);

    base.add(tipGroup);
    g.add(base);
  }
  return g;
}

/**
 * Builds one articulated 3-phalanx finger rooted at its MCP knuckle joint (`-Z` extended, `-X` curl = downward into palm).
 * Uses module-cached shared unit geometries to eliminate GPU buffer bloat.
 */
function makeArticulatedFinger(
  len1: number,
  len2: number,
  len3: number,
  radius: number,
  skinMat: THREE.Material,
  nailMat: THREE.Material,
  mcpCurl: number,
  pipCurl: number,
  dipCurl: number,
  splayYaw = 0
): THREE.Group {
  const sphereGeo = sharedDigitSphere();
  const cylGeo = sharedDigitCyl();
  const boxGeo = sharedDigitBox();
  const mcp = new THREE.Group();
  mcp.rotation.set(mcpCurl, splayYaw, 0);

  const knuckle = new THREE.Mesh(sphereGeo, skinMat);
  knuckle.scale.setScalar(radius * 1.08);
  mcp.add(knuckle);

  const seg1 = new THREE.Mesh(cylGeo, skinMat);
  seg1.scale.set(radius, len1, radius);
  seg1.rotation.x = Math.PI / 2;
  seg1.position.z = -len1 * 0.5;
  mcp.add(seg1);

  const pip = new THREE.Group();
  pip.position.z = -len1;
  pip.rotation.x = pipCurl;
  const j1 = new THREE.Mesh(sphereGeo, skinMat);
  j1.scale.setScalar(radius * 0.93);
  pip.add(j1);

  const seg2 = new THREE.Mesh(cylGeo, skinMat);
  seg2.scale.set(radius * 0.93, len2, radius * 0.93);
  seg2.rotation.x = Math.PI / 2;
  seg2.position.z = -len2 * 0.5;
  pip.add(seg2);

  const dip = new THREE.Group();
  dip.position.z = -len2;
  dip.rotation.x = dipCurl;
  const j2 = new THREE.Mesh(sphereGeo, skinMat);
  j2.scale.setScalar(radius * 0.84);
  dip.add(j2);

  const seg3 = new THREE.Mesh(cylGeo, skinMat);
  seg3.scale.set(radius * 0.84, len3, radius * 0.84);
  seg3.rotation.x = Math.PI / 2;
  seg3.position.z = -len3 * 0.5;
  dip.add(seg3);

  const tip = new THREE.Mesh(sphereGeo, skinMat);
  tip.scale.setScalar(radius * 0.74);
  tip.position.z = -len3;
  dip.add(tip);

  const nail = new THREE.Mesh(boxGeo, nailMat);
  nail.scale.set(radius * 1.05, 0.0024, len3 * 0.62);
  nail.position.set(0, radius * 0.74, -len3 * 0.68);
  dip.add(nail);

  pip.add(dip);
  mcp.add(pip);
  return mcp;
}

/**
 * High-detail tactical camo forearm sleeve + watch + fingerless armored leather glove + articulated multi-joint fingers.
 * Local origin (0,0,0) is the palm grip contact point; -Z points forward along fingers, +Y faces back-of-hand.
 */
function buildTacticalArm(isRight: boolean, tex: TextureBundle, pose: HandGripPose): THREE.Group {
  const arm = new THREE.Group();
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0xd0d4c8,
    map: tex.camoMap,
    normalMap: tex.camoNormal,
    normalScale: new THREE.Vector2(1.35, 1.35),
    roughness: 0.92,
    metalness: 0.03,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c1e,
    normalMap: tex.camoNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.72,
    metalness: 0.14,
  });
  const knuckleMat = new THREE.MeshStandardMaterial({
    color: 0x2c3237,
    normalMap: tex.metalNormal,
    roughness: 0.34,
    metalness: 0.74,
  });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x524531, roughness: 0.88 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc89b7e, roughness: 0.66, metalness: 0.02 });
  const nailMat = new THREE.MeshStandardMaterial({ color: 0xe6cbb8, roughness: 0.34, metalness: 0.05 });

  // Sleeve group tilts outward toward the operator's shoulder while keeping hand flush on weapon grip.
  // Because each hand is rolled ~±90° around Z, local +Y points outward (weapon ±X) and local ±X points down (weapon -Y).
  const sleeveGroup = new THREE.Group();
  sleeveGroup.position.set(0, 0.026, 0.044);
  if (pose === 'trigger') {
    // Right hand rolled -90° around Z: local +Y = weapon +X (right), local +X = weapon -Y (down)
    sleeveGroup.rotation.set(-0.34, 0.22, 0);
  } else if (pose === 'c_clamp') {
    // Left hand rolled ~+100° around Z: local +Y = weapon -X (left), local -X = weapon -Y (down)
    sleeveGroup.rotation.set(-0.42, -0.22, 0);
  } else if (pose === 'cradle') {
    // Left hand rolled ~+136° around Z: local +Y = weapon down-left
    sleeveGroup.rotation.set(-0.36, -0.18, 0);
  }
  arm.add(sleeveGroup);

  const wristSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.031, 0.036, 12), skinMat);
  wristSkin.rotation.x = Math.PI / 2;
  wristSkin.position.set(0, 0, 0.01);
  sleeveGroup.add(wristSkin);

  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.036, 0.032, 12), strapMat);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, 0, 0.036);
  sleeveGroup.add(cuff);

  // Tapered ripstop camo forearm sleeve
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.049, 0.42, 14), sleeveMat);
  forearm.rotation.x = Math.PI / 2;
  forearm.position.set(0, -0.002, 0.24);
  sleeveGroup.add(forearm);

  // Rolled sleeve folds for natural fabric silhouette
  for (const rz of [0.115, 0.082]) {
    const fold = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.0085, 8, 16), sleeveMat);
    fold.position.set(0, -0.002, rz);
    sleeveGroup.add(fold);
  }

  // Left-wrist tactical dive watch with subtle glowing dial
  if (!isRight) {
    const watchBand = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.005, 6, 14), gloveMat);
    watchBand.position.set(0, 0, 0.056);
    sleeveGroup.add(watchBand);
    const caseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.017, 0.01, 14), knuckleMat);
    caseMesh.position.set(0.008, 0.033, 0.056);
    sleeveGroup.add(caseMesh);
    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(0.0125, 12),
      new THREE.MeshBasicMaterial({ color: 0x163844 })
    );
    dial.rotation.x = -Math.PI / 2;
    dial.position.set(0.008, 0.039, 0.056);
    sleeveGroup.add(dial);
    const pip = new THREE.Mesh(
      new THREE.CircleGeometry(0.003, 6),
      new THREE.MeshBasicMaterial({ color: 0x58e2b2 })
    );
    pip.rotation.x = -Math.PI / 2;
    pip.position.set(0.008, 0.0395, 0.051);
    sleeveGroup.add(pip);
  }

  // Half-finger tactical glove palm (centered at y = +0.028 so palm face at y ≈ +0.012 contacts weapon cleanly)
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.032, 0.076), gloveMat);
  palm.position.set(0, 0.028, 0.004);
  arm.add(palm);

  // Flesh palm base pad (thenar eminence on thumb side)
  const thumbSide = isRight ? -1 : 1;
  const thenar = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), gloveMat);
  thenar.scale.set(0.95, 0.72, 1.35);
  thenar.position.set(thumbSide * 0.028, 0.018, 0.016);
  arm.add(thenar);

  // 4 molded carbon knuckle shells across the back of the glove
  const fingerX = isRight ? [-0.025, -0.008, 0.009, 0.025] : [0.025, 0.008, -0.009, -0.025];
  for (let i = 0; i < 4; i++) {
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.0092, 8, 6), knuckleMat);
    k.position.set(fingerX[i], 0.045, -0.024);
    k.scale.set(1.05, 0.72, 1.15);
    arm.add(k);
  }

  // Pose-specific anatomical curls for index, middle, ring, pinky fingers (radii & lengths realistic!)
  const fLengths: [number, number, number, number][] = [
    [0.038, 0.028, 0.021, 0.0082], // Index
    [0.042, 0.031, 0.022, 0.0085], // Middle
    [0.039, 0.029, 0.021, 0.0080], // Ring
    [0.032, 0.023, 0.018, 0.0068], // Pinky
  ];

  let curls: [number, number, number][];
  let splays: number[];
  let thumbPose: { pos: [number, number, number]; mcp: [number, number, number]; pip: number };

  if (pose === 'trigger') {
    // Realistic trigger grip: index reaches forward onto the trigger; middle/ring/pinky wrap snugly around the grip!
    curls = [
      [-0.08, -0.48, -0.42], // Index reaching cleanly onto trigger
      [-0.62, -1.28, -0.92], // Middle wrapped tight
      [-0.68, -1.32, -0.95], // Ring wrapped tight
      [-0.72, -1.26, -0.88], // Pinky wrapped tight
    ];
    splays = [0.06, -0.02, -0.05, -0.09];
    thumbPose = {
      pos: [thumbSide * 0.036, 0.02, 0.002],
      mcp: [-0.45, -0.58 * thumbSide, 0.42 * thumbSide],
      pip: -0.55,
    };
  } else if (pose === 'c_clamp') {
    // Tactical thumb-forward C-clamp: thumb rides forward/high along the top-left rail, 4 fingers wrap up/around handguard!
    curls = [
      [-0.48, -0.98, -0.68],
      [-0.56, -1.08, -0.76],
      [-0.60, -1.12, -0.78],
      [-0.64, -1.06, -0.72],
    ];
    splays = [-0.08, -0.02, 0.03, 0.08];
    thumbPose = {
      pos: [thumbSide * 0.038, 0.02, 0.004],
      mcp: [0.16, 0.24 * thumbSide, -0.32 * thumbSide], // Extended forward along rail!
      pip: -0.18,
    };
  } else {
    // 'cradle' / 'wheel': all 4 fingers firmly wrapped around pump, chassis forend, or steering wheel rim
    curls = [
      [-0.52, -1.12, -0.78],
      [-0.56, -1.18, -0.82],
      [-0.58, -1.18, -0.80],
      [-0.62, -1.12, -0.74],
    ];
    splays = [-0.05, -0.01, 0.02, 0.06];
    thumbPose = {
      pos: [thumbSide * 0.036, 0.018, 0.006],
      mcp: [-0.14, 0.28 * thumbSide, -0.25 * thumbSide],
      pip: -0.28,
    };
  }

  for (let i = 0; i < 4; i++) {
    const [l1, l2, l3, r] = fLengths[i];
    const [m, p, d] = curls[i];
    const finger = makeArticulatedFinger(l1, l2, l3, r, skinMat, nailMat, m, p, d, splays[i]);
    finger.position.set(fingerX[i], 0.026, -0.036);
    arm.add(finger);
  }

  // Articulated 2-phalanx thumb with nail emerging cleanly from the medial (inner) edge
  const thumbMcp = new THREE.Group();
  thumbMcp.position.set(thumbPose.pos[0], thumbPose.pos[1], thumbPose.pos[2]);
  thumbMcp.rotation.set(thumbPose.mcp[0], thumbPose.mcp[1], thumbPose.mcp[2]);
  const tSeg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.0108, 0.036, 10), skinMat);
  tSeg1.rotation.x = Math.PI / 2;
  tSeg1.position.z = -0.018;
  thumbMcp.add(tSeg1);

  const thumbPip = new THREE.Group();
  thumbPip.position.z = -0.036;
  thumbPip.rotation.x = thumbPose.pip;
  const tj = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), skinMat);
  thumbPip.add(tj);
  const tSeg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0088, 0.028, 10), skinMat);
  tSeg2.rotation.x = Math.PI / 2;
  tSeg2.position.z = -0.014;
  thumbPip.add(tSeg2);
  const tTip = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), skinMat);
  tTip.position.z = -0.028;
  thumbPip.add(tTip);
  const tNail = new THREE.Mesh(new THREE.BoxGeometry(0.0095, 0.0025, 0.015), nailMat);
  tNail.position.set(0, 0.0068, -0.019);
  thumbPip.add(tNail);
  thumbMcp.add(thumbPip);
  arm.add(thumbMcp);

  return arm;
}

function attachArms(
  tex: TextureBundle,
  group: THREE.Group,
  leftPos: THREE.Vector3,
  leftRot: [number, number, number],
  rightPos: THREE.Vector3,
  rightRot: [number, number, number],
  leftPose: HandGripPose = 'c_clamp'
): { leftArm: THREE.Group; leftArmRest: THREE.Vector3; leftArmRestRot: THREE.Euler; rightArm: THREE.Group } {
  const leftArm = buildTacticalArm(false, tex, leftPose);
  leftArm.position.copy(leftPos);
  leftArm.rotation.set(leftRot[0], leftRot[1], leftRot[2]);
  group.add(leftArm);

  const rightArm = buildTacticalArm(true, tex, 'trigger');
  rightArm.position.copy(rightPos);
  rightArm.rotation.set(rightRot[0], rightRot[1], rightRot[2]);
  group.add(rightArm);

  return { leftArm, leftArmRest: leftPos.clone(), leftArmRestRot: leftArm.rotation.clone(), rightArm };
}

function makeMuzzleFlash(tex: TextureBundle, size: number, x: number, y: number, z: number): THREE.Mesh {
  const mf = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({
      map: tex.muzzleFlashMap,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  mf.position.set(x, y, z);
  mf.visible = false;
  return mf;
}

/**
 * 1. АК-12М «КОРСАР» High-Detail Tactical Assault Rifle (picatinny teeth, vented shroud, curved ribbed mag, holosight).
 */
export function buildRifleViewmodel(tex: TextureBundle): WeaponViewmodel {
  const group = new THREE.Group();

  const receiverMat = new THREE.MeshStandardMaterial({
    color: 0x22262a,
    normalMap: tex.metalNormal,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughness: 0.36,
    metalness: 0.82,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x15181b,
    normalMap: tex.metalNormal,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.28,
    metalness: 0.88,
  });
  const polyMat = new THREE.MeshStandardMaterial({
    color: 0x2b302a,
    roughness: 0.82,
    metalness: 0.08,
  });
  const bakeliteMat = new THREE.MeshStandardMaterial({
    color: 0x4b3329,
    roughness: 0.62,
    metalness: 0.12,
  });
  const tanAccentMat = new THREE.MeshStandardMaterial({
    color: 0x706148,
    roughness: 0.78,
    metalness: 0.08,
  });

  // Main stepped steel receiver + beveled dust cover
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.082, 0.39), receiverMat);
  receiver.position.set(0, -0.004, -0.05);
  group.add(receiver);

  const dustCover = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.34, 12, 1, false, 0, Math.PI), receiverMat);
  dustCover.rotation.z = Math.PI / 2;
  dustCover.rotation.y = Math.PI / 2;
  dustCover.position.set(0, 0.032, -0.06);
  group.add(dustCover);

  // Side rivets & selector lever
  for (const rz of [-0.19, -0.14, -0.01, 0.08]) {
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 6), barrelMat);
    rivet.position.set(-0.033, 0.004, rz);
    group.add(rivet);
  }
  const selector = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.09), barrelMat);
  selector.position.set(0.035, 0.006, 0.02);
  selector.rotation.x = -0.18;
  group.add(selector);

  // Top Picatinny rail base + individual machined teeth
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.012, 0.42), barrelMat);
  rail.position.set(0, 0.052, -0.14);
  group.add(rail);
  for (let i = 0; i < 16; i++) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.031, 0.008, 0.012), receiverMat);
    tooth.position.set(0, 0.059, 0.04 - i * 0.025);
    group.add(tooth);
  }

  // Ventilated M-LOK handguard with tan side rail covers
  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.066, 0.27), polyMat);
  handguard.position.set(0, 0.004, -0.35);
  group.add(handguard);
  for (const s of [-1, 1]) {
    const railPanel = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.028, 0.16), tanAccentMat);
    railPanel.position.set(s * 0.031, 0.005, -0.35);
    group.add(railPanel);
    for (let v = 0; v < 4; v++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.061, 0.011, 0.022), barrelMat);
      slot.position.set(0, 0.026, -0.28 - v * 0.046);
      group.add(slot);
    }
  }

  // Barrel + gas block + front sight post + slotted muzzle compensator
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.3, 14), barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.014, -0.55);
  group.add(barrel);

  const gasBlock = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.064, 0.042), receiverMat);
  gasBlock.position.set(0, 0.028, -0.52);
  group.add(gasBlock);

  const frontSightL = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.034, 0.016), receiverMat);
  frontSightL.position.set(-0.012, 0.072, -0.52);
  const frontSightR = frontSightL.clone();
  frontSightR.position.x = 0.012;
  const frontPost = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.026, 6), barrelMat);
  frontPost.position.set(0, 0.068, -0.52);
  group.add(frontSightL, frontSightR, frontPost);

  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.07, 14), receiverMat);
  brake.rotation.x = Math.PI / 2;
  brake.position.set(0, 0.014, -0.695);
  group.add(brake);

  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.24, 10), barrelMat);
  gasTube.rotation.x = Math.PI / 2;
  gasTube.position.set(0, 0.038, -0.43);
  group.add(gasTube);

  // Curved multi-segment ribbed polymer AK magazine (dark bakelite-plum!)
  const magMesh = new THREE.Group();
  magMesh.position.set(0, -0.105, -0.15);
  const m1 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.075, 0.074), bakeliteMat);
  m1.position.set(0, 0.045, 0.01);
  m1.rotation.x = 0.14;
  const m2 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.075, 0.074), bakeliteMat);
  m2.position.set(0, -0.02, -0.008);
  m2.rotation.x = 0.32;
  const m3 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.056, 0.072), bakeliteMat);
  m3.position.set(0, -0.075, -0.032);
  m3.rotation.x = 0.48;
  magMesh.add(m1, m2, m3);
  for (const ry of [0.025, -0.01, -0.045]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.008, 0.076), receiverMat);
    rib.position.set(0, ry, ry * 0.34);
    rib.rotation.x = 0.28;
    magMesh.add(rib);
  }
  group.add(magMesh);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.13, 0.054), polyMat);
  grip.position.set(0, -0.095, 0.07);
  grip.rotation.x = 0.34;
  group.add(grip);

  const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.072, 0.048), tanAccentMat);
  foregrip.position.set(0, -0.055, -0.35);
  foregrip.rotation.x = -0.32;
  group.add(foregrip);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.082, 0.22), polyMat);
  stock.position.set(0, -0.015, 0.22);
  group.add(stock);

  // Sleek beveled holographic optic housing with cyan reflective glass & crisp red reticle
  const sightFrame = new THREE.Group();
  sightFrame.position.set(0, 0.088, -0.01);
  group.add(sightFrame);
  const sHoodL = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.046, 0.068), receiverMat);
  sHoodL.position.x = -0.025;
  const sHoodR = sHoodL.clone();
  sHoodR.position.x = 0.025;
  const sHoodT = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.006, 0.068), receiverMat);
  sHoodT.position.y = 0.022;
  const sBase = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.013, 0.088), barrelMat);
  sBase.position.y = -0.024;
  const sBattery = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.024, 0.036), receiverMat);
  sBattery.position.set(0, -0.016, -0.048);
  sightFrame.add(sHoodL, sHoodR, sHoodT, sBase, sBattery);

  const lens = new THREE.Mesh(
    new THREE.PlaneGeometry(0.042, 0.038),
    new THREE.MeshBasicMaterial({ color: 0x4ba0c2, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
  );
  sightFrame.add(lens);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2b1a }));
  sightFrame.add(dot);
  const holoRing = new THREE.Mesh(
    new THREE.RingGeometry(0.0075, 0.009, 20),
    new THREE.MeshBasicMaterial({ color: 0xff3b24, side: THREE.DoubleSide })
  );
  sightFrame.add(holoRing);

  const boltMesh = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.015, 0.022), barrelMat);
  boltMesh.position.set(0.04, 0.018, -0.09);
  group.add(boltMesh);

  // Trigger guard & curved trigger shoe so the right index finger sits accurately on the trigger
  const tGuardB = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.068), barrelMat);
  tGuardB.position.set(0, -0.072, 0.012);
  const tGuardF = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.032, 0.006), barrelMat);
  tGuardF.position.set(0, -0.056, -0.02);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.024, 0.008), barrelMat);
  trigger.position.set(0, -0.055, 0.014);
  trigger.rotation.x = 0.35;
  group.add(tGuardB, tGuardF, trigger);

  const arms = attachArms(
    tex,
    group,
    new THREE.Vector3(-0.028, -0.004, -0.345),
    [0.06, -0.08, 1.78],
    new THREE.Vector3(0.018, -0.082, 0.062),
    [0.32, 0.04, -1.52],
    'c_clamp'
  );

  const muzzleFlash = makeMuzzleFlash(tex, 0.38, 0, 0.014, -0.78);
  group.add(muzzleFlash);
  const muzzleLight = new THREE.PointLight(0xffb558, 0, 9, 2);
  muzzleLight.position.set(0, 0.04, -0.72);
  group.add(muzzleLight);

  return { group, muzzleFlash, magMesh, boltMesh, ...arms, muzzleLight, magRestY: -0.105 };
}

/**
 * 2. КС-23 «МОЛОТ» Tactical Pump Shotgun with gloved camo arms.
 */
export function buildShotgunViewmodel(tex: TextureBundle): WeaponViewmodel {
  const group = new THREE.Group();

  const receiverMat = new THREE.MeshStandardMaterial({
    color: 0x24292e,
    normalMap: tex.metalNormal,
    roughness: 0.4,
    metalness: 0.78,
  });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x161a1e, roughness: 0.28, metalness: 0.86 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5d391f, normalMap: tex.crateNormal, roughness: 0.72, metalness: 0.06 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a43e, roughness: 0.28, metalness: 0.9 });

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.092, 0.32), receiverMat);
  receiver.position.set(0, 0, -0.04);
  group.add(receiver);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.025, 0.56, 16), barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.025, -0.44);
  group.add(barrel);

  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.48, 14), receiverMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, -0.022, -0.4);
  group.add(tube);

  const pumpMesh = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.068, 0.21), woodMat);
  pumpMesh.position.set(0, -0.025, -0.34);
  group.add(pumpMesh);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.28), woodMat);
  stock.position.set(0, -0.032, 0.22);
  stock.rotation.x = 0.18;
  group.add(stock);

  // Ghost-ring rear sight & luminous green fiber-optic front bead (aligned at y = 0.058)
  const rearRing = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0028, 8, 18), receiverMat);
  rearRing.position.set(0, 0.058, -0.05);
  const rearBase = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.01, 0.022), receiverMat);
  rearBase.position.set(0, 0.047, -0.05);
  const beadBase = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.018), receiverMat);
  beadBase.position.set(0, 0.048, -0.68);
  const bead = new THREE.Mesh(
    new THREE.SphereGeometry(0.0042, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x62ff8a })
  );
  bead.position.set(0, 0.058, -0.68);
  group.add(rearRing, rearBase, beadBase, bead);

  const magMesh = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.013, 0.013, 0.068, 10),
      new THREE.MeshStandardMaterial({ color: 0xa6261d, roughness: 0.42 })
    );
    shell.position.set(-0.045, 0.0, -0.02 - i * 0.032);
    magMesh.add(shell);
  }
  group.add(magMesh);

  const tGuardB = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.006, 0.066), barrelMat);
  tGuardB.position.set(0, -0.064, 0.055);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.024, 0.008), barrelMat);
  trigger.position.set(0, -0.049, 0.056);
  trigger.rotation.x = 0.3;
  group.add(tGuardB, trigger);

  const arms = attachArms(
    tex,
    group,
    new THREE.Vector3(-0.026, -0.036, -0.335),
    [0.08, -0.08, 2.38],
    new THREE.Vector3(0.022, -0.058, 0.118),
    [0.22, 0.04, -1.52],
    'cradle'
  );

  const muzzleFlash = makeMuzzleFlash(tex, 0.5, 0, 0.025, -0.78);
  group.add(muzzleFlash);
  const muzzleLight = new THREE.PointLight(0xffb558, 0, 10, 2);
  muzzleLight.position.set(0, 0.04, -0.72);
  group.add(muzzleLight);

  return { group, muzzleFlash, magMesh, pumpMesh, ...arms, muzzleLight, magRestY: 0 };
}

/**
 * 3. СВ-98 «ПРИЗРАК» Long-Range Bolt-Action Sniper Rifle.
 */
export function buildSniperViewmodel(tex: TextureBundle): WeaponViewmodel {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x33402f, normalMap: tex.camoNormal, roughness: 0.72, metalness: 0.14 });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e22,
    normalMap: tex.metalNormal,
    roughness: 0.3,
    metalness: 0.86,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.082, 0.48), bodyMat);
  chassis.position.set(0, -0.01, -0.08);
  group.add(chassis);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.52, 14), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.024, -0.52);
  group.add(barrel);

  const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 14), steelMat);
  supp.rotation.x = Math.PI / 2;
  supp.position.set(0, 0.024, -0.84);
  group.add(supp);

  const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.026, 0.28, 16), steelMat);
  scope.rotation.x = Math.PI / 2;
  scope.position.set(0, 0.095, -0.08);
  group.add(scope);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.08, 16), steelMat);
  bell.rotation.x = Math.PI / 2;
  bell.position.set(0, 0.095, -0.24);
  group.add(bell);
  const glass = new THREE.Mesh(
    new THREE.CircleGeometry(0.024, 16),
    new THREE.MeshBasicMaterial({ color: 0x3f88a8, transparent: true, opacity: 0.38 })
  );
  glass.position.set(0, 0.095, 0.062);
  group.add(glass);

  const magMesh = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.11, 0.078), steelMat);
  magMesh.position.set(0, -0.085, -0.14);
  group.add(magMesh);

  const boltMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 8), steelMat);
  boltMesh.rotation.z = Math.PI / 2;
  boltMesh.position.set(0.052, 0.028, 0.02);
  group.add(boltMesh);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.12, 0.05), bodyMat);
  grip.position.set(0, -0.086, 0.078);
  grip.rotation.x = 0.3;
  const tGuard = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.064), steelMat);
  tGuard.position.set(0, -0.064, 0.026);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.022, 0.008), steelMat);
  trigger.position.set(0, -0.05, 0.028);
  trigger.rotation.x = 0.32;
  group.add(grip, tGuard, trigger);

  const arms = attachArms(
    tex,
    group,
    new THREE.Vector3(-0.028, -0.026, -0.305),
    [0.08, -0.08, 2.15],
    new THREE.Vector3(0.018, -0.076, 0.072),
    [0.28, 0.04, -1.52],
    'cradle'
  );

  const muzzleFlash = makeMuzzleFlash(tex, 0.28, 0, 0.024, -0.96);
  group.add(muzzleFlash);
  const muzzleLight = new THREE.PointLight(0xffe0a8, 0, 9, 2);
  muzzleLight.position.set(0, 0.04, -0.9);
  group.add(muzzleLight);

  return { group, muzzleFlash, magMesh, boltMesh, ...arms, muzzleLight, magRestY: -0.085 };
}

/**
 * 4. ПП-19 «ВИХРЬ» Compact High-RPM Tactical SMG.
 */
export function buildSmgViewmodel(tex: TextureBundle): WeaponViewmodel {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x202428,
    normalMap: tex.metalNormal,
    roughness: 0.34,
    metalness: 0.8,
  });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xd99b38, roughness: 0.34, metalness: 0.65 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x25282b, roughness: 0.82, metalness: 0.08 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.082, 0.28), bodyMat);
  body.position.set(0, 0.01, -0.06);
  group.add(body);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.063, 0.012, 0.18), accentMat);
  stripe.position.set(0, 0.028, -0.08);
  group.add(stripe);

  const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 14), bodyMat);
  supp.rotation.x = Math.PI / 2;
  supp.position.set(0, 0.014, -0.32);
  group.add(supp);

  const magMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.18, 14), gripMat);
  magMesh.rotation.x = Math.PI / 2;
  magMesh.position.set(0, -0.055, -0.18);
  group.add(magMesh);

  const laser = new THREE.Mesh(new THREE.SphereGeometry(0.005, 6, 6), new THREE.MeshBasicMaterial({ color: 0x45ff98 }));
  laser.position.set(0.036, 0.012, -0.18);
  group.add(laser);

  // Compact top micro-reflex sight (aligned at y = 0.072) with open hood + bright dot
  const smgSight = new THREE.Group();
  smgSight.position.set(0, 0.072, -0.03);
  const sBase = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.011, 0.052), bodyMat);
  sBase.position.y = -0.019;
  const sHoodL = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.032, 0.034), bodyMat);
  sHoodL.position.x = -0.017;
  const sHoodR = sHoodL.clone();
  sHoodR.position.x = 0.017;
  const sHoodT = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.0045, 0.034), bodyMat);
  sHoodT.position.y = 0.015;
  const sGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.03, 0.026),
    new THREE.MeshBasicMaterial({ color: 0x3b8ea8, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
  );
  const sDot = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 8, 8), new THREE.MeshBasicMaterial({ color: 0x56ff8f }));
  smgSight.add(sBase, sHoodL, sHoodR, sHoodT, sGlass, sDot);
  group.add(smgSight);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.115, 0.046), gripMat);
  grip.position.set(0, -0.076, 0.048);
  grip.rotation.x = 0.3;
  const tGuard = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.056), bodyMat);
  tGuard.position.set(0, -0.056, -0.002);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.022, 0.007), bodyMat);
  trigger.position.set(0, -0.042, 0.0);
  trigger.rotation.x = 0.32;
  group.add(grip, tGuard, trigger);

  const arms = attachArms(
    tex,
    group,
    new THREE.Vector3(-0.028, -0.038, -0.205),
    [0.08, -0.12, 2.18],
    new THREE.Vector3(0.018, -0.068, 0.042),
    [0.28, 0.04, -1.52],
    'c_clamp'
  );

  const muzzleFlash = makeMuzzleFlash(tex, 0.24, 0, 0.014, -0.44);
  group.add(muzzleFlash);
  const muzzleLight = new THREE.PointLight(0xffb558, 0, 6, 2);
  muzzleLight.position.set(0, 0.03, -0.42);
  group.add(muzzleLight);

  return { group, muzzleFlash, magMesh, ...arms, muzzleLight, magRestY: -0.055 };
}

/**
 * 5. РПГ-7 «ГРОМ» Shoulder-Fired Anti-Tank Rocket Launcher.
 * Long steel launch tube, flared rear venturi exhaust cone, warm laminated wood
 * heat shield sleeve with steel clamps, PGO-7 side optical sight, folding iron sights,
 * rear pistol grip + trigger guard, forward vertical grip, and iconic PG-7V warhead!
 */
export function buildLauncherViewmodel(tex: TextureBundle, isPickup = false): WeaponViewmodel {
  const group = new THREE.Group();
  const tubeMat = new THREE.MeshStandardMaterial({
    color: 0x3b4238,
    normalMap: tex.metalNormal,
    roughness: 0.44,
    metalness: 0.72,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1c2023,
    normalMap: tex.metalNormal,
    roughness: 0.34,
    metalness: 0.86,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x7c4a26,
    normalMap: tex.crateNormal,
    roughness: 0.64,
    metalness: 0.05,
  });
  const warheadMat = new THREE.MeshStandardMaterial({
    color: 0x566b47,
    normalMap: tex.metalNormal,
    roughness: 0.44,
    metalness: 0.28,
  });
  const fuseMat = new THREE.MeshStandardMaterial({
    color: 0xd1ad5c,
    roughness: 0.26,
    metalness: 0.88,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x18191b,
    roughness: 0.86,
    metalness: 0.05,
  });

  // 1. Long steel main launch tube (z = +0.34 rear to -0.32 front)
  const mainTube = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.66, 18), tubeMat);
  mainTube.rotation.x = Math.PI / 2;
  mainTube.position.set(0, 0.016, 0.01);
  group.add(mainTube);

  // Strengthened front muzzle ring
  const muzzleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.036, 0.048, 18), darkSteelMat);
  muzzleCollar.rotation.x = Math.PI / 2;
  muzzleCollar.position.set(0, 0.016, -0.315);
  group.add(muzzleCollar);

  // Inner darkened bore lining so front tube looks hollow
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 14), rubberMat);
  bore.rotation.x = Math.PI / 2;
  bore.position.set(0, 0.016, -0.335);
  group.add(bore);

  // 2. Iconic flared rear venturi exhaust nozzle cone (z = +0.34 to +0.55)
  const venturiNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.031, 0.055, 18), darkSteelMat);
  venturiNeck.rotation.x = Math.PI / 2;
  venturiNeck.position.set(0, 0.016, 0.35);
  group.add(venturiNeck);

  const venturiCone = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.06, 0.18, 20), darkSteelMat);
  venturiCone.rotation.x = Math.PI / 2;
  venturiCone.position.set(0, 0.016, 0.455);
  group.add(venturiCone);

  const venturiRim = new THREE.Mesh(new THREE.TorusGeometry(0.059, 0.006, 8, 20), darkSteelMat);
  venturiRim.position.set(0, 0.016, 0.545);
  group.add(venturiRim);

  // 3. Wrapped warm laminated wood heat-shield sleeve + steel clamping bands
  const woodShield = new THREE.Mesh(new THREE.CylinderGeometry(0.0395, 0.0395, 0.25, 16), woodMat);
  woodShield.rotation.x = Math.PI / 2;
  woodShield.position.set(0, 0.016, 0.145);
  group.add(woodShield);

  for (const cz of [0.025, 0.145, 0.265]) {
    const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.016, 16), darkSteelMat);
    clamp.rotation.x = Math.PI / 2;
    clamp.position.set(0, 0.016, cz);
    group.add(clamp);
  }

  // Forward ribbed thermal collar
  const frontBand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.036, 16), darkSteelMat);
  frontBand.rotation.x = Math.PI / 2;
  frontBand.position.set(0, 0.016, -0.17);
  group.add(frontBand);

  // 4. Iconic PG-7V protruding HEAT rocket warhead (`magMesh` animates out/in on reload!)
  const magMesh = new THREE.Group();
  magMesh.position.set(0, 0.016, 0);

  const warheadProfile = [
    new THREE.Vector2(0.0, 0.0),      // Solid base inside muzzle bore
    new THREE.Vector2(0.022, 0.01),   // Stem sliding inside tube muzzle
    new THREE.Vector2(0.027, 0.065),
    new THREE.Vector2(0.060, 0.135),  // Classic widening rear cone
    new THREE.Vector2(0.068, 0.175),  // Bold shoulder band
    new THREE.Vector2(0.066, 0.215),
    new THREE.Vector2(0.044, 0.29),   // Tapered ballistic ogive
    new THREE.Vector2(0.021, 0.355),
    new THREE.Vector2(0.012, 0.375),
    new THREE.Vector2(0.0, 0.375),
  ];
  const warheadGeo = new THREE.LatheGeometry(warheadProfile, 22);
  warheadGeo.rotateX(-Math.PI / 2); // Map +Y tip cleanly forward along -Z with outward normals!
  const warheadBody = new THREE.Mesh(warheadGeo, warheadMat);
  warheadBody.position.set(0, 0, -0.31);
  magMesh.add(warheadBody);

  // Brass/steel piezoelectric detonator spike protruding from warhead tip
  const fuseCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.019, 0.026, 12), fuseMat);
  fuseCollar.rotation.x = Math.PI / 2;
  fuseCollar.position.set(0, 0, -0.695);
  const fuseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, 0.052, 10), darkSteelMat);
  fuseCap.rotation.x = Math.PI / 2;
  fuseCap.position.set(0, 0, -0.73);
  const tipStripe = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.0042, 6, 22), fuseMat);
  tipStripe.position.set(0, 0, -0.505);
  magMesh.add(fuseCollar, fuseCap, tipStripe);

  group.add(magMesh);

  // 5. Rear pistol grip + firing box + curved trigger guard + trigger
  const triggerBox = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.038, 0.14), darkSteelMat);
  triggerBox.position.set(0, -0.024, -0.07);
  group.add(triggerBox);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.132, 0.044), woodMat);
  grip.position.set(0, -0.095, -0.025);
  grip.rotation.x = 0.28;
  group.add(grip);

  const tGuard = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.062), darkSteelMat);
  tGuard.position.set(0, -0.072, -0.075);
  const tGuardF = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.006), darkSteelMat);
  tGuardF.position.set(0, -0.056, -0.105);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.022, 0.008), darkSteelMat);
  trigger.position.set(0, -0.054, -0.072);
  trigger.rotation.x = 0.3;
  group.add(tGuard, tGuardF, trigger);

  // Forward auxiliary vertical grip
  const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.105, 12), rubberMat);
  foregrip.position.set(0, -0.066, -0.235);
  foregrip.rotation.x = -0.1;
  const fgMount = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.024, 0.044), darkSteelMat);
  fgMount.position.set(0, -0.022, -0.235);
  group.add(foregrip, fgMount);

  // 6. Open rear U-notch leaf sight & illuminated front aiming post (aligned at y = 0.088)
  const frontSightBase = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.018, 0.026), darkSteelMat);
  frontSightBase.position.set(0, 0.052, -0.285);
  const frontSightLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.036, 0.008), darkSteelMat);
  frontSightLeaf.position.set(0, 0.070, -0.285);
  const frontSightTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.0036, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff922b })
  );
  frontSightTip.position.set(0, 0.088, -0.285);
  const rearSightEarL = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.034, 0.018), darkSteelMat);
  rearSightEarL.position.set(-0.010, 0.076, -0.05);
  const rearSightEarR = rearSightEarL.clone();
  rearSightEarR.position.x = 0.010;
  const rearSightFloor = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.016, 0.018), darkSteelMat);
  rearSightFloor.position.set(0, 0.056, -0.05);
  group.add(frontSightBase, frontSightLeaf, frontSightTip, rearSightEarL, rearSightEarR, rearSightFloor);

  // 7. Side-mounted PGO-7 optical sight (slim left-side dovetail bracket + scope + compact eye cup)
  const opticBracket = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.066, 0.05), darkSteelMat);
  opticBracket.position.set(-0.044, 0.048, -0.06);
  opticBracket.rotation.z = -0.24;
  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.165, 14), tubeMat);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(-0.062, 0.084, -0.045);
  const eyeCup = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.016, 0.038, 14), rubberMat);
  eyeCup.rotation.x = Math.PI / 2;
  eyeCup.position.set(-0.062, 0.084, 0.052);
  const scopeLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.014, 14),
    new THREE.MeshBasicMaterial({ color: 0x2a6d85, transparent: true, opacity: 0.42 })
  );
  scopeLens.position.set(-0.062, 0.084, -0.128);
  scopeLens.rotation.y = Math.PI;
  group.add(opticBracket, scopeTube, eyeCup, scopeLens);

  const muzzleFlash = makeMuzzleFlash(tex, 0.62, 0, 0.016, -0.78);
  group.add(muzzleFlash);

  if (isPickup) {
    const dummy = new THREE.Group();
    const dummyLight = new THREE.PointLight(0xff8c24, 0, 1, 2);
    dummyLight.visible = false;
    return {
      group,
      muzzleFlash,
      magMesh,
      leftArm: dummy,
      leftArmRest: new THREE.Vector3(),
      leftArmRestRot: new THREE.Euler(),
      rightArm: dummy,
      muzzleLight: dummyLight,
      magRestY: 0.016,
    };
  }

  const arms = attachArms(
    tex,
    group,
    new THREE.Vector3(-0.024, -0.068, -0.235),
    [0.06, -0.1, 1.88],
    new THREE.Vector3(0.014, -0.092, -0.026),
    [0.28, 0.04, -1.52],
    'c_clamp'
  );

  const muzzleLight = new THREE.PointLight(0xff8c24, 0, 12, 2);
  muzzleLight.position.set(0, 0.04, -0.70);
  group.add(muzzleLight);

  return { group, muzzleFlash, magMesh, ...arms, muzzleLight, magRestY: 0.016 };
}

/**
 * Physical world weapon pickup pedestal with rotating 3D gun silhouette & amber beacon ring.
 * Uses lightweight pickup-only weapon models (no hidden arms or extra PointLights).
 */
export function buildWorldWeaponPickup(
  weaponId: 'smg' | 'sniper' | 'launcher',
  tex: TextureBundle
): { group: THREE.Group; floatPart: THREE.Group } {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x262b2e, roughness: 0.45, metalness: 0.65 });
  const accentColor = weaponId === 'launcher' ? 0xff7b28 : weaponId === 'sniper' ? 0x45c8f0 : 0xf0b238;

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.64, 0.24, 12), baseMat);
  pedestal.position.y = 0.12;
  group.add(pedestal);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.82, 24),
    new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  group.add(ring);

  const floatPart = new THREE.Group();
  floatPart.position.y = 0.92;
  group.add(floatPart);

  const vm =
    weaponId === 'sniper'
      ? buildSniperViewmodel(tex)
      : weaponId === 'launcher'
      ? buildLauncherViewmodel(tex, true)
      : buildSmgViewmodel(tex);
  // Remove hidden arms & extra PointLights from world pedestal pickups so VRAM/shader light count stays lean!
  if (vm.leftArm.parent) vm.leftArm.parent.remove(vm.leftArm);
  if (vm.rightArm.parent) vm.rightArm.parent.remove(vm.rightArm);
  if (vm.muzzleLight.parent) vm.muzzleLight.parent.remove(vm.muzzleLight);
  vm.group.rotation.y = Math.PI / 2;
  vm.group.scale.setScalar(1.32);
  floatPart.add(vm.group);

  // Subtle vertical light beacon beam so players easily spot weapon caches
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.32, 2.8, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.11, depthWrite: false, side: THREE.DoubleSide })
  );
  beam.position.y = 1.4;
  group.add(beam);

  group.add(makeContactShadow(tex.contactShadowMap, 0.85, 0.85, 0.5));
  return { group, floatPart };
}

export interface PlayerOperatorRig {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  suitMat: THREE.MeshStandardMaterial;
  armorMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  weaponPivot: THREE.Group;
}

/**
 * Full high-detail third-person Operator character rig sharing the exact same
 * unified anatomical rig builder as all enemies (facing -Z forward).
 */
export function buildPlayerOperatorRig(tex: TextureBundle, cls: OperatorClassDef): PlayerOperatorRig {
  const rig = buildUnifiedHumanoidRig({
    tex,
    castShadows: true,
    suitColor: new THREE.Color(cls.suitColor).offsetHSL(0, 0.05, 0.25).getHex(),
    armorColor: cls.armorColor,
    accentColor: new THREE.Color(cls.accent).getHex(),
    skinColor: 0xc89b7e,
    scale: 1.0,
    widthScale: 1.0,
    isBoss: false,
    hasGlowVisor: false,
    weaponType: 'rifle',
    faceMinusZ: true,
  });

  return {
    root: rig.root,
    torsoGroup: rig.torsoGroup,
    leftHip: rig.leftHip,
    rightHip: rig.rightHip,
    leftKnee: rig.leftKnee,
    rightKnee: rig.rightKnee,
    rightShoulder: rig.rightShoulder,
    rightElbow: rig.rightElbow,
    leftShoulder: rig.leftShoulder,
    leftElbow: rig.leftElbow,
    suitMat: rig.suitMat,
    armorMat: rig.armorMat,
    accentMat: rig.accentMat,
    weaponPivot: rig.gunPivot,
  };
}

export interface RemotePlayerRig extends PlayerOperatorRig {
  bodyPivot: THREE.Group;
  hitMeshes: { mesh: THREE.Object3D; isHead: boolean }[];
  flashMaterials: THREE.MeshStandardMaterial[];
  badgeSprite: THREE.Sprite;
  updateBadge: (name: string, hp: number, maxHp: number, accent: string) => void;
}

export function buildRemotePlayerRig(
  tex: TextureBundle,
  cls: OperatorClassDef,
  castShadows: boolean,
  callsign: string,
  hp: number,
  maxHp: number
): RemotePlayerRig {
  const rig = buildUnifiedHumanoidRig({
    tex,
    castShadows,
    suitColor: new THREE.Color(cls.suitColor).offsetHSL(0, 0.05, 0.25).getHex(),
    armorColor: cls.armorColor,
    accentColor: new THREE.Color(cls.accent).getHex(),
    skinColor: 0xc89b7e,
    scale: 1.0,
    widthScale: 1.0,
    isBoss: false,
    hasGlowVisor: true,
    weaponType: 'rifle',
    faceMinusZ: true,
  });

  const headHit = new THREE.Mesh(
    getSharedGeo('hbHead', () => new THREE.SphereGeometry(0.24, 8, 6)),
    sharedHitMat
  );
  headHit.position.set(0, 1.72, -0.02);
  rig.root.add(headHit);

  const torsoHit = new THREE.Mesh(
    getSharedGeo('hbTorso', () => new THREE.BoxGeometry(0.62, 0.72, 0.46)),
    sharedHitMat
  );
  torsoHit.position.set(0, 1.24, 0);
  rig.root.add(torsoHit);

  const legsHit = new THREE.Mesh(
    getSharedGeo('hbLegs', () => new THREE.BoxGeometry(0.54, 0.88, 0.4)),
    sharedHitMat
  );
  legsHit.position.set(0, 0.44, 0);
  rig.root.add(legsHit);

  const hitMeshes = [
    { mesh: headHit, isHead: true },
    { mesh: torsoHit, isHead: false },
    { mesh: legsHit, isHead: false },
  ];

  // Crisp 2D Canvas nameplate + HP bar sprite floating above helmet
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const badgeTex = new THREE.CanvasTexture(canvas);
  badgeTex.colorSpace = THREE.SRGBColorSpace;
  badgeTex.minFilter = THREE.LinearFilter;
  const spriteMat = new THREE.SpriteMaterial({
    map: badgeTex,
    transparent: true,
    depthWrite: false,
  });
  const badgeSprite = new THREE.Sprite(spriteMat);
  badgeSprite.position.set(0, 2.26, 0);
  badgeSprite.scale.set(1.55, 0.39, 1);
  rig.root.add(badgeSprite);

  const updateBadge = (name: string, curHp: number, curMaxHp: number, accent: string) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(14, 18, 21, 0.78)';
    ctx.fillRect(14, 6, 228, 48);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 6, 228, 48);

    ctx.fillStyle = '#f5f0e6';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 16), 128, 23);

    const ratio = Math.max(0, Math.min(1, curHp / Math.max(1, curMaxHp)));
    ctx.fillStyle = '#252a2e';
    ctx.fillRect(28, 39, 200, 8);
    ctx.fillStyle = ratio > 0.35 ? '#58c97a' : '#e84a36';
    ctx.fillRect(28, 39, Math.round(200 * ratio), 8);
    badgeTex.needsUpdate = true;
  };

  updateBadge(callsign, hp, maxHp, cls.accent);

  return {
    root: rig.root,
    bodyPivot: rig.bodyPivot,
    torsoGroup: rig.torsoGroup,
    leftHip: rig.leftHip,
    rightHip: rig.rightHip,
    leftKnee: rig.leftKnee,
    rightKnee: rig.rightKnee,
    rightShoulder: rig.rightShoulder,
    rightElbow: rig.rightElbow,
    leftShoulder: rig.leftShoulder,
    leftElbow: rig.leftElbow,
    suitMat: rig.suitMat,
    armorMat: rig.armorMat,
    accentMat: rig.accentMat,
    weaponPivot: rig.gunPivot,
    hitMeshes,
    flashMaterials: [rig.armorMat, rig.suitMat, rig.accentMat],
    badgeSprite,
    updateBadge,
  };
}

export interface CivilianVehicleRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Object3D[];
  steeringWheel: THREE.Group;
  headlightMats: THREE.MeshBasicMaterial[];
  taillightMats: THREE.MeshBasicMaterial[];
  driverEyeLocal: THREE.Vector3;
}

/**
 * Sleek non-military civilian SUV / hatchback with glossy metallic clearcoat paint,
 * curved wheel arches, open transparent cabin windows, glowing dashboard dials,
 * rotating alloy wheels, and articulated driver hands gripping the steering wheel!
 */
export function buildCivilianVehicle(
  def: VehicleDef,
  tex: TextureBundle,
  castShadows: boolean
): CivilianVehicleRig {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const isSuv = def.kind === 'suv';
  const bodyW = isSuv ? 1.94 : 1.78;
  const bodyL = isSuv ? 4.35 : 3.85;
  const hoodY = isSuv ? 1.05 : 0.88;
  const roofY = isSuv ? 1.78 : 1.54;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(def.color).multiplyScalar(0.82),
    roughness: 0.2,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.62, metalness: 0.25 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcad2da, roughness: 0.16, metalness: 0.94 });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.88, metalness: 0.05 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.58, metalness: 0.08 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x141618, roughness: 0.94, metalness: 0.04 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1c2b38,
    roughness: 0.06,
    metalness: 0.22,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Lower chassis floor & rocker panels (raised above ground for wheel clearance)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.1, 0.24, bodyL - 0.2), trimMat);
  chassis.position.y = 0.42;
  chassis.castShadow = castShadows;
  chassis.receiveShadow = true;
  bodyPivot.add(chassis);

  // Front engine hood block (lower nose)
  const frontBlock = new THREE.Mesh(new THREE.BoxGeometry(bodyW, hoodY - 0.44, 1.35), paintMat);
  frontBlock.position.set(0, 0.44 + (hoodY - 0.44) * 0.5, -bodyL * 0.5 + 0.68);
  frontBlock.castShadow = castShadows;
  frontBlock.receiveShadow = true;
  bodyPivot.add(frontBlock);

  // Sloped hood bonnet
  const hood = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.04, 0.1, 1.32), paintMat);
  hood.position.set(0, hoodY - 0.02, -bodyL * 0.5 + 0.72);
  hood.rotation.x = 0.09;
  hood.castShadow = castShadows;
  bodyPivot.add(hood);

  // Rear trunk / cargo bay lower block
  const rearBlock = new THREE.Mesh(new THREE.BoxGeometry(bodyW, hoodY - 0.4, 1.05), paintMat);
  rearBlock.position.set(0, 0.44 + (hoodY - 0.4) * 0.5, bodyL * 0.5 - 0.54);
  rearBlock.castShadow = castShadows;
  rearBlock.receiveShadow = true;
  bodyPivot.add(rearBlock);

  // Side lower doors (left & right around cabin)
  for (const s of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.11, hoodY - 0.42, bodyL - 1.9), paintMat);
    door.position.set(s * (bodyW * 0.5 - 0.055), 0.44 + (hoodY - 0.42) * 0.5, 0.12);
    door.castShadow = castShadows;
    bodyPivot.add(door);

    // Chrome door handles
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.16), chromeMat);
    handle.position.set(s * (bodyW * 0.5 + 0.01), hoodY - 0.16, 0.16);
    bodyPivot.add(handle);

    // Exterior side mirrors
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.16), paintMat);
    mirror.position.set(s * (bodyW * 0.5 + 0.12), hoodY + 0.1, -0.58);
    bodyPivot.add(mirror);
  }

  // Front & rear bumpers
  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.06, 0.24, 0.26), trimMat);
  fBumper.position.set(0, 0.44, -bodyL * 0.5 - 0.04);
  bodyPivot.add(fBumper);
  const rBumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.06, 0.26, 0.24), trimMat);
  rBumper.position.set(0, 0.45, bodyL * 0.5 + 0.02);
  bodyPivot.add(rBumper);

  // Chrome radiator grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.22, 0.08), chromeMat);
  grille.position.set(0, hoodY - 0.26, -bodyL * 0.5 - 0.02);
  bodyPivot.add(grille);

  // Glowing headlights & taillights
  const headlightMats: THREE.MeshBasicMaterial[] = [];
  const taillightMats: THREE.MeshBasicMaterial[] = [];
  for (const s of [-1, 1]) {
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
    headlightMats.push(hlMat);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), hlMat);
    hl.position.set(s * (bodyW * 0.36), hoodY - 0.22, -bodyL * 0.5 - 0.02);
    bodyPivot.add(hl);

    const tlMat = new THREE.MeshBasicMaterial({ color: 0xd92620 });
    taillightMats.push(tlMat);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.08), tlMat);
    tl.position.set(s * (bodyW * 0.36), hoodY - 0.18, bodyL * 0.5 + 0.03);
    bodyPivot.add(tl);
  }

  // Roof panel & mathematically aligned A/B/C pillars + glass panels (zero floating gap!)
  const roofL = isSuv ? 2.15 : 1.85;
  const roofZ = isSuv ? 0.42 : 0.3;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.18, 0.09, roofL), paintMat);
  roof.position.set(0, roofY, roofZ);
  roof.castShadow = castShadows;
  bodyPivot.add(roof);

  if (isSuv) {
    // Civilian roof luggage rails
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, roofL - 0.18, 8), chromeMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(s * (bodyW * 0.38), roofY + 0.07, roofZ);
      bodyPivot.add(rail);
    }
  } else {
    // Hatchback rear spoiler lip
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.28, 0.06, 0.28), paintMat);
    spoiler.position.set(0, roofY + 0.03, roofZ + roofL * 0.5 + 0.06);
    bodyPivot.add(spoiler);
  }

  // Exact pillar endpoints connecting hood/beltline straight to roof edges
  const zRoofF = roofZ - roofL * 0.5;
  const zRoofB = roofZ + roofL * 0.5;
  const zDashBase = zRoofF - 0.56;
  const zRearBase = Math.min(bodyL * 0.5 - 0.12, zRoofB + 0.48);
  const cabinH = roofY - hoodY;
  const aLen = Math.hypot(zRoofF - zDashBase, cabinH) + 0.04;
  const aSlope = Math.atan2(zRoofF - zDashBase, cabinH); // +X rotation leans top toward +Z (rearward to roof!)
  const cLen = Math.hypot(zRearBase - zRoofB, cabinH) + 0.05;
  const cSlope = -Math.atan2(zRearBase - zRoofB, cabinH); // -X rotation leans top toward -Z (forward to roof!)

  // Upper roof rails & lower window beltline seals
  for (const s of [-1, 1]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, aLen, 0.09), paintMat);
    aPillar.position.set(s * (bodyW * 0.5 - 0.1), hoodY + cabinH * 0.5, (zDashBase + zRoofF) * 0.5);
    aPillar.rotation.x = aSlope;
    aPillar.castShadow = castShadows;
    bodyPivot.add(aPillar);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.075, cabinH + 0.04, 0.11), trimMat);
    bPillar.position.set(s * (bodyW * 0.5 - 0.095), hoodY + cabinH * 0.5, roofZ - 0.08);
    bodyPivot.add(bPillar);

    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, cLen, 0.2), paintMat);
    cPillar.position.set(s * (bodyW * 0.5 - 0.1), hoodY + cabinH * 0.5, (zRoofB + zRearBase) * 0.5);
    cPillar.rotation.x = cSlope;
    cPillar.castShadow = castShadows;
    bodyPivot.add(cPillar);

    // Side tinted window glass spanning cleanly between A-pillar and C-pillar
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.025, cabinH - 0.02, roofL + 0.22), glassMat);
    sideGlass.position.set(s * (bodyW * 0.5 - 0.1), hoodY + cabinH * 0.5, roofZ);
    bodyPivot.add(sideGlass);
  }

  // Front tinted windshield & rear hatch window connecting flush to roof
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.24, aLen - 0.02, 0.03), glassMat);
  windshield.position.set(0, hoodY + cabinH * 0.5, (zDashBase + zRoofF) * 0.5);
  windshield.rotation.x = aSlope;
  bodyPivot.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.24, cLen - 0.02, 0.035), glassMat);
  rearGlass.position.set(0, hoodY + cabinH * 0.5, (zRoofB + zRearBase) * 0.5);
  rearGlass.rotation.x = cSlope;
  bodyPivot.add(rearGlass);

  // Solid lower wheel-arch skirts & rear tailgate panel so background never peeks through car cabin
  const tailgate = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.06, hoodY - 0.42, 0.16), paintMat);
  tailgate.position.set(0, 0.44 + (hoodY - 0.42) * 0.5, bodyL * 0.5 - 0.08);
  tailgate.castShadow = castShadows;
  bodyPivot.add(tailgate);

  const frontCowl = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.1, 0.24, 0.36), paintMat);
  frontCowl.position.set(0, hoodY - 0.06, zDashBase - 0.1);
  bodyPivot.add(frontCowl);

  // === INTERIOR COCKPIT (First-Person Driving View!) ===
  const dash = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.24, 0.36, 0.58), interiorMat);
  dash.position.set(0, hoodY - 0.04, -0.68);
  bodyPivot.add(dash);

  // Crisp glowing speedometer/tachometer cluster facing driver (-Z forward -> face +Z)
  const cluster = new THREE.Mesh(
    new THREE.PlaneGeometry(0.54, 0.17),
    new THREE.MeshBasicMaterial({ map: tex.dashboardMap })
  );
  cluster.position.set(-0.38, hoodY + 0.05, -0.385);
  bodyPivot.add(cluster);

  // Center console & gear lever
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 1.35), interiorMat);
  consoleBox.position.set(0, 0.62, -0.02);
  bodyPivot.add(consoleBox);
  const shifter = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.22, 8), chromeMat);
  shifter.position.set(0, 0.86, -0.18);
  bodyPivot.add(shifter);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), leatherMat);
  knob.position.set(0, 0.98, -0.18);
  bodyPivot.add(knob);

  // Seats (driver left-hand drive + passenger)
  for (const sx of [-0.38, 0.38]) {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.5), interiorMat);
    cushion.position.set(sx, 0.66, 0.18);
    bodyPivot.add(cushion);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.12), interiorMat);
    back.position.set(sx, 0.96, 0.42);
    back.rotation.x = -0.16;
    bodyPivot.add(back);
  }

  // Rotating Steering Wheel + Smooth Driver Hands gripping rim at 9 & 3 o'clock!
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.38, hoodY + 0.04, -0.22);
  steeringWheel.rotation.x = -0.36;
  bodyPivot.add(steeringWheel);

  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.022, 12, 28), leatherMat);
  steeringWheel.add(wheelRim);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.05, 14), interiorMat);
  wheelHub.rotation.x = Math.PI / 2;
  steeringWheel.add(wheelHub);
  for (const ang of [0, Math.PI, Math.PI * 0.5]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(ang === Math.PI * 0.5 ? 0.028 : 0.17, ang === Math.PI * 0.5 ? 0.17 : 0.028, 0.02), chromeMat);
    spoke.position.set(Math.cos(ang) * 0.08, -Math.sin(ang) * 0.08, 0);
    steeringWheel.add(spoke);
  }

  // Articulated tactical fingerless gloved driver hands with 5 realistic fingers gripping the steering wheel!
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.camoMap,
    normalMap: tex.camoNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.92,
  });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1c1f21, roughness: 0.68, metalness: 0.15 });
  const driverSkinMat = new THREE.MeshStandardMaterial({ color: 0xc89b7e, roughness: 0.66 });
  const driverNailMat = new THREE.MeshStandardMaterial({ color: 0xe6cbb8, roughness: 0.34 });
  for (const s of [-1, 1]) {
    const hand = new THREE.Group();
    hand.position.set(s * 0.172, 0.02, 0.02);
    hand.rotation.set(0.18, 0, s === 1 ? -1.4 : 1.4);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.034, 0.068), gloveMat);
    hand.add(palm);
    for (let fi = 0; fi < 4; fi++) {
      const f = makeArticulatedFinger(0.034, 0.024, 0.018, 0.0082, driverSkinMat, driverNailMat, -0.58, -1.2, -0.82);
      f.position.set(-0.022 + fi * 0.015, 0.004, -0.032);
      hand.add(f);
    }
    const thumb = makeArticulatedFinger(0.032, 0.022, 0.014, 0.0092, driverSkinMat, driverNailMat, -0.45, -0.78, 0);
    thumb.position.set(s * -0.034, -0.002, 0.002);
    thumb.rotation.y = s * 0.55;
    hand.add(thumb);
    steeringWheel.add(hand);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.34, 12), sleeveMat);
    arm.rotation.x = Math.PI / 2;
    arm.rotation.z = s * 0.28;
    arm.position.set(s * 0.23, -0.02, 0.19);
    steeringWheel.add(arm);
  }

  // Russian license plates front & rear
  const plateMat = new THREE.MeshBasicMaterial({ map: tex.licensePlateMap });
  const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.12), plateMat);
  fPlate.rotation.y = Math.PI;
  fPlate.position.set(0, 0.45, -bodyL * 0.5 - 0.175);
  const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.12), plateMat);
  rPlate.position.set(0, 0.46, bodyL * 0.5 + 0.145);
  bodyPivot.add(fPlate, rPlate);

  // 4 Multi-part rotating wheels (dark rubber tires + recessed 5-spoke metallic alloy rims + brake disc)
  const wheels: THREE.Object3D[] = [];
  const wheelR = isSuv ? 0.4 : 0.35;
  const wheelW = 0.26;
  const wz = bodyL * 0.5 - 0.82;
  const discMat = new THREE.MeshStandardMaterial({ color: 0x3b3f44, roughness: 0.38, metalness: 0.82 });
  for (const sx of [-1, 1]) {
    for (const sz of [-wz, wz]) {
      const wp = new THREE.Group();
      wp.position.set(sx * (bodyW * 0.5 - 0.06), wheelR, sz);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 24), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = castShadows;
      wp.add(tire);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.64, wheelR * 0.64, wheelW + 0.012, 20), trimMat);
      barrel.rotation.z = Math.PI / 2;
      wp.add(barrel);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.48, wheelR * 0.48, wheelW + 0.02, 16), discMat);
      disc.rotation.z = Math.PI / 2;
      wp.add(disc);
      // 5 machined alloy spokes + outer rim lip
      const lip = new THREE.Mesh(new THREE.TorusGeometry(wheelR * 0.61, 0.02, 8, 22), chromeMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.x = sx * (wheelW * 0.5 + 0.012);
      wp.add(lip);
      for (let sp = 0; sp < 5; sp++) {
        const a = (sp / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.025, wheelR * 0.52, 0.048), chromeMat);
        spoke.position.set(sx * (wheelW * 0.5 + 0.012), Math.cos(a) * wheelR * 0.28, Math.sin(a) * wheelR * 0.28);
        spoke.rotation.x = a;
        wp.add(spoke);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.14, wheelR * 0.14, wheelW + 0.045, 10), chromeMat);
      hub.rotation.z = Math.PI / 2;
      wp.add(hub);
      group.add(wp);
      wheels.push(wp);
    }
  }

  // Deep grounded contact shadow underneath car
  group.add(makeContactShadow(tex.contactShadowMap, bodyW * 0.78, bodyL * 0.68, 0.76));

  return {
    group,
    bodyPivot,
    wheels,
    steeringWheel,
    headlightMats,
    taillightMats,
    driverEyeLocal: new THREE.Vector3(-0.38, isSuv ? 1.44 : 1.24, 0.14),
  };
}

/**
 * Large cylindrical industrial fuel storage tank for the expanded West Fuel Depot.
 */
export function buildFuelStorageTank(tex: TextureBundle, length: number, castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xbcb9b0,
    map: tex.concreteMap,
    normalMap: tex.metalNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.52,
    metalness: 0.48,
  });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xb53c2e, roughness: 0.48, metalness: 0.35 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x383e42, roughness: 0.55, metalness: 0.7 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, length, 24), steelMat);
  body.rotation.x = Math.PI / 2;
  body.position.y = 2.0;
  body.castShadow = castShadows;
  body.receiveShadow = true;
  group.add(body);

  for (const bz of [-length * 0.25, length * 0.25]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.94, 1.94, 0.45, 24), bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 2.0, bz);
    group.add(band);

    const cradle = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 0.8), legMat);
    cradle.position.set(0, 0.7, bz);
    group.add(cradle);
  }
  return group;
}

/**
 * Angled photovoltaic solar panel rack for the North-East Solar Farm.
 */
export function buildSolarPanelArray(tex: TextureBundle, castShadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: 0.45, metalness: 0.75 });
  const panelMat = new THREE.MeshStandardMaterial({
    map: tex.solarPanelMap,
    roughness: 0.16,
    metalness: 0.78,
  });

  for (const px of [-2.2, 2.2]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.4, 8), frameMat);
    post.position.set(px, 0.7, 0);
    group.add(post);
  }
  const rack = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.1, 2.5), frameMat);
  rack.position.set(0, 1.48, 0);
  rack.rotation.x = 0.42;
  rack.castShadow = castShadows;
  group.add(rack);

  const cells = new THREE.Mesh(new THREE.PlaneGeometry(6.3, 2.25), panelMat);
  cells.position.set(0, 1.54, 0.02);
  cells.rotation.x = -Math.PI / 2 + 0.42;
  group.add(cells);

  return group;
}

