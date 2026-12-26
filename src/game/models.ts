import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EnemyArchetype, OperatorClassDef, PickupDef, TeamId, VehicleDef, WeaponId } from './types';
import type { TextureBundle } from './textures';

/**
 * Merges all static direct-child `THREE.Mesh` objects inside a container group by material.
 * Dramatically cuts draw calls (~10x fewer per vehicle) while keeping every 3D detail intact.
 */
function mergeStaticChildrenByMaterial(
  container: THREE.Group,
  exclude = new Set<THREE.Object3D>()
) {
  const buckets = new Map<
    THREE.Material,
    { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }
  >();
  const toRemove: THREE.Mesh[] = [];
  const tmpMat4 = new THREE.Matrix4();

  for (const child of container.children) {
    if (!(child instanceof THREE.Mesh)) continue;
    if (exclude.has(child)) continue;
    const mat = child.material;
    if (Array.isArray(mat)) continue;
    const baseGeo = child.geometry;
    if (!baseGeo || !baseGeo.attributes.position) continue;

    let geo = baseGeo.index ? baseGeo.toNonIndexed() : baseGeo.clone();
    if (!geo.attributes.normal) geo.computeVertexNormals();
    // Strip extra attributes like tangent/color if present so mergeGeometries never fails
    for (const key of Object.keys(geo.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        geo.deleteAttribute(key);
      }
    }
    if (!geo.attributes.uv) {
      const count = geo.attributes.position.count;
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    child.updateMatrix();
    tmpMat4.copy(child.matrix);
    geo.applyMatrix4(tmpMat4);

    let bucket = buckets.get(mat);
    if (!bucket) {
      bucket = { geos: [], castShadow: false, receiveShadow: false };
      buckets.set(mat, bucket);
    }
    bucket.geos.push(geo);
    if (child.castShadow) bucket.castShadow = true;
    if (child.receiveShadow) bucket.receiveShadow = true;
    toRemove.push(child);
  }

  for (const m of toRemove) {
    container.remove(m);
  }

  for (const [mat, bucket] of buckets) {
    if (bucket.geos.length === 0) continue;
    const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (bucket.geos.length > 1) {
      for (const g of bucket.geos) g.dispose();
    }
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    container.add(mesh);
  }
}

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

  mergeStaticChildrenByMaterial(group);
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
  mergeStaticChildrenByMaterial(group);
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
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  headMesh: THREE.Mesh;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftKnee: THREE.Object3D;
  rightKnee: THREE.Object3D;
  leftAnkle: THREE.Group;
  rightAnkle: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  visorMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  gunPivot: THREE.Group;
  muzzleNode: THREE.Object3D;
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
  operatorStyle?: boolean;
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
    operatorStyle = false,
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

  // Bright-balanced PBR materials: textures carry realistic olive-khaki-gray camo values,
  // so tint colors stay light and NEVER crush fatigues into flat black!
  const suitMat = new THREE.MeshStandardMaterial({
    color: operatorStyle ? suitColor : suitColor,
    map: operatorStyle ? tex.spetsnazCamoMap : tex.camoMap,
    normalMap: operatorStyle ? tex.spetsnazCamoNormal : tex.camoNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughness: 0.86,
    metalness: 0.03,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: operatorStyle ? armorColor : armorColor,
    map: operatorStyle ? tex.vestCorduraMap : undefined,
    normalMap: operatorStyle ? tex.vestCorduraNormal : tex.metalNormal,
    normalScale: new THREE.Vector2(operatorStyle ? 0.95 : 0.45, operatorStyle ? 0.95 : 0.45),
    roughness: operatorStyle ? 0.82 : 0.44,
    metalness: operatorStyle ? 0.06 : 0.56,
  });
  const helmetMat = operatorStyle
    ? new THREE.MeshStandardMaterial({
        color: armorColor,
        map: tex.altynHelmetMap,
        normalMap: tex.altynHelmetNormal,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughness: 0.78,
        metalness: 0.06,
      })
    : armorMat;
  const pouchMat = new THREE.MeshStandardMaterial({
    color: operatorStyle ? 0xd2cec2 : 0x48443a,
    map: operatorStyle ? tex.vestCorduraMap : undefined,
    normalMap: operatorStyle ? tex.vestCorduraNormal : undefined,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.88,
    metalness: 0.04,
  });
  const strapMat = getSharedMat('h_strap_op', () =>
    new THREE.MeshStandardMaterial({ color: 0x424038, roughness: 0.9, metalness: 0.05 })
  );
  const bootMat = getSharedMat('h_boot_v2', () =>
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.bootLeatherMap,
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  const soleMat = getSharedMat('h_sole_v2', () =>
    new THREE.MeshStandardMaterial({ color: 0x202224, roughness: 0.92, metalness: 0.04 })
  );
  const steelMat = getSharedMat('h_steel_v4', () =>
    new THREE.MeshStandardMaterial({
      color: 0x5d6159,
      roughness: 0.56,
      metalness: 0.28,
    })
  );
  const balaclavaMat = getSharedMat('h_bala_v2', () =>
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.balaclavaKnitMap,
      normalMap: tex.balaclavaKnitNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  const faceMat = getSharedMat('h_face_v2', () =>
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.spetsnazFaceMap,
      roughness: 0.78,
      metalness: 0.02,
    })
  );
  const skinMat = getSharedMat(`h_skin_${skinColor}`, () =>
    new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.68, metalness: 0.02 })
  );
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: isBoss ? 0.95 : hasGlowVisor ? 0.5 : operatorStyle ? 0.16 : 0.35,
    roughness: operatorStyle ? 0.68 : 0.28,
    metalness: operatorStyle ? 0.1 : 0.45,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: hasGlowVisor ? accentColor : operatorStyle ? 0x1d262e : 0x1c2c38,
    emissive: hasGlowVisor ? accentColor : 0x060a0d,
    emissiveIntensity: isBoss ? 1.5 : hasGlowVisor ? 0.95 : 0.08,
    roughness: operatorStyle ? 0.14 : 0.16,
    metalness: operatorStyle ? 0.85 : 0.82,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: operatorStyle ? 0x5c5b52 : accentColor,
    emissive: operatorStyle ? 0x000000 : accentColor,
    emissiveIntensity: isBoss ? 1.35 : hasGlowVisor ? 0.75 : operatorStyle ? 0.0 : 0.28,
    roughness: operatorStyle ? 0.84 : 0.22,
  });

  const wKey = widthScale.toFixed(2);
  const antH = isBoss ? 0.72 : isMarksman ? 0.64 : 0.38;
  const pauldronR = isBoss ? 0.155 : isHeavy ? 0.13 : 0.095;
  const pKey = pauldronR.toFixed(3);

  // --- Shared beveled ballistic plate shape (authentic shooter's-cut angled upper corners) ---
  const makePlateGeo = (w: number, h: number, d: number, key: string) =>
    getSharedGeo(key, () => {
      const hw = w * 0.5;
      const hh = h * 0.5;
      const c = Math.min(w * 0.24, h * 0.2);
      const s = new THREE.Shape();
      s.moveTo(-hw + 0.02, -hh);
      s.lineTo(hw - 0.02, -hh);
      s.quadraticCurveTo(hw, -hh, hw, -hh + 0.02);
      s.lineTo(hw, hh - c);
      s.lineTo(hw - c, hh);
      s.lineTo(-hw + c, hh);
      s.lineTo(-hw, hh - c);
      s.lineTo(-hw, -hh + 0.02);
      s.quadraticCurveTo(-hw, -hh, -hw + 0.02, -hh);
      const g = new THREE.ExtrudeGeometry(s, {
        depth: d,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.016,
        bevelSegments: 3,
      });
      g.center();
      return g;
    });

  // --- Articulated anatomical legs (Natural shoulder-width stance, sculpted LatheGeometry muscles, full laced combat boots) ---
  // Note: Inside +Z-facing modelPivot, character's RIGHT side is -X (side = -1) and LEFT is +X (side = +1).
  const hipX = operatorStyle ? 0.106 * widthScale : 0.135 * widthScale;

  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * hipX, 0.88, 0);

    const hipJoint = new THREE.Mesh(
      getSharedGeo(`h_hip_v2_${wKey}`, () => new THREE.SphereGeometry(0.106 * widthScale, 14, 10)),
      suitMat
    );
    hipJoint.scale.set(1.0, 1.05, 1.08);
    hip.add(hipJoint);

    // Muscular contoured thigh (wider upper thigh tapering cleanly into knee)
    const thighGeo = getSharedGeo(`h_thigh_v2_${wKey}`, () => {
      const pts = [
        new THREE.Vector2(0.068 * widthScale, -0.43),
        new THREE.Vector2(0.078 * widthScale, -0.34),
        new THREE.Vector2(0.098 * widthScale, -0.2),
        new THREE.Vector2(0.108 * widthScale, -0.07),
        new THREE.Vector2(0.106 * widthScale, 0.02),
      ];
      return new THREE.LatheGeometry(pts, 16);
    });
    const thigh = new THREE.Mesh(thighGeo, suitMat);
    thigh.scale.set(0.98, 1, 1.08);
    thigh.castShadow = castShadows;
    thigh.receiveShadow = true;
    hip.add(thigh);

    // Tactical drop-leg harness straps & cargo pockets (right thigh holster with pistol grip!)
    const thighStrap = new THREE.Mesh(
      getSharedGeo(`h_tstrap_v2_${wKey}`, () => new THREE.CylinderGeometry(0.104 * widthScale, 0.1 * widthScale, 0.032, 16)),
      strapMat
    );
    thighStrap.scale.set(1.0, 1, 1.09);
    thighStrap.position.y = -0.15;
    hip.add(thighStrap);

    const thighStrap2 = new THREE.Mesh(
      getSharedGeo(`h_tstrap2_v2_${wKey}`, () => new THREE.CylinderGeometry(0.096 * widthScale, 0.093 * widthScale, 0.026, 16)),
      strapMat
    );
    thighStrap2.scale.set(1.0, 1, 1.09);
    thighStrap2.position.y = -0.24;
    hip.add(thighStrap2);

    if (side === -1) {
      // Right thigh: drop-leg tactical pistol holster + dark grip peeking out
      const holster = new THREE.Mesh(getSharedGeo('h_holster', () => new THREE.BoxGeometry(0.048, 0.16, 0.09)), bootMat);
      holster.position.set(-0.104 * widthScale, -0.19, 0.015);
      holster.rotation.z = 0.05;
      hip.add(holster);
      const pistolGrip = new THREE.Mesh(getSharedGeo('h_pgrip', () => new THREE.BoxGeometry(0.03, 0.055, 0.046)), steelMat);
      pistolGrip.position.set(-0.106 * widthScale, -0.095, -0.01);
      pistolGrip.rotation.x = -0.35;
      hip.add(pistolGrip);
    } else {
      // Left thigh: flat bellows cargo pocket + strap
      const cargo = new THREE.Mesh(getSharedGeo('h_cargo_v2', () => new THREE.BoxGeometry(0.04, 0.145, 0.108)), suitMat);
      cargo.position.set(0.098 * widthScale, -0.19, 0.012);
      hip.add(cargo);
      const cargoFlap = new THREE.Mesh(getSharedGeo('h_cargo_flap', () => new THREE.BoxGeometry(0.044, 0.042, 0.11)), pouchMat);
      cargoFlap.position.set(0.1 * widthScale, -0.135, 0.012);
      hip.add(cargoFlap);
    }

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const kneeSphere = new THREE.Mesh(
      getSharedGeo(`h_knee_v2_${wKey}`, () => new THREE.SphereGeometry(0.074 * widthScale, 14, 10)),
      suitMat
    );
    knee.add(kneeSphere);

    // Molded tactical kneepads (padded Cordura cushion + matte polymer shell + straps)
    const kneeCushion = new THREE.Mesh(
      getSharedGeo(`h_kcush_${wKey}`, () => new THREE.BoxGeometry(0.096 * widthScale, 0.125, 0.042)),
      pouchMat
    );
    kneeCushion.position.set(0, 0, 0.056 * widthScale);
    knee.add(kneeCushion);

    const kneeShell = new THREE.Mesh(
      getSharedGeo(`h_kshell_${wKey}`, () => new THREE.SphereGeometry(0.062 * widthScale, 14, 10)),
      operatorStyle ? bootMat : steelMat
    );
    kneeShell.position.set(0, 0, 0.068 * widthScale);
    kneeShell.scale.set(0.88, 1.0, 0.45);
    knee.add(kneeShell);

    const kneeStrap = new THREE.Mesh(
      getSharedGeo(`h_kstrap_v2_${wKey}`, () => new THREE.CylinderGeometry(0.076 * widthScale, 0.076 * widthScale, 0.024, 14)),
      strapMat
    );
    kneeStrap.position.y = 0.018;
    knee.add(kneeStrap);

    // Sculpted calf muscle (wider upper calf tapering down into padded boot collar)
    const calfGeo = getSharedGeo(`h_calf_v2_${wKey}`, () => {
      const pts = [
        new THREE.Vector2(0.056 * widthScale, -0.34),
        new THREE.Vector2(0.068 * widthScale, -0.25),
        new THREE.Vector2(0.08 * widthScale, -0.14),
        new THREE.Vector2(0.075 * widthScale, -0.04),
        new THREE.Vector2(0.068 * widthScale, 0.01),
      ];
      return new THREE.LatheGeometry(pts, 16);
    });
    const calf = new THREE.Mesh(calfGeo, suitMat);
    calf.scale.set(0.95, 1, 1.08);
    calf.castShadow = castShadows;
    calf.receiveShadow = true;
    knee.add(calf);

    // Articulated ankle pivot at base of calf (y = -0.36 from knee; sole bottom = -0.10 -> ground y = 0.00!)
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.36, 0);
    knee.add(ankle);

    // Full realistic laced tactical combat boot (NO bare skin toes!)
    const bootShaft = new THREE.Mesh(
      getSharedGeo('h_bshaft_v2', () => new THREE.CylinderGeometry(0.068, 0.062, 0.145, 14)),
      bootMat
    );
    bootShaft.position.set(0, 0.03, -0.004);
    bootShaft.castShadow = castShadows;
    ankle.add(bootShaft);

    const bootCollar = new THREE.Mesh(
      getSharedGeo('h_bcollar_v2', () => new THREE.TorusGeometry(0.065, 0.014, 8, 16)),
      strapMat
    );
    bootCollar.rotation.x = Math.PI / 2;
    bootCollar.position.set(0, 0.095, -0.004);
    ankle.add(bootCollar);

    // Sculpted boot heel & midfoot vamp
    const bootHeel = new THREE.Mesh(
      getSharedGeo('h_bheel_v2', () => new THREE.BoxGeometry(0.106, 0.092, 0.125)),
      bootMat
    );
    bootHeel.position.set(0, -0.042, -0.004);
    ankle.add(bootHeel);

    const bootVamp = new THREE.Mesh(
      getSharedGeo('h_bvamp_v2', () => new THREE.BoxGeometry(0.102, 0.068, 0.135)),
      bootMat
    );
    bootVamp.position.set(0, -0.05, 0.088);
    bootVamp.rotation.x = 0.22;
    ankle.add(bootVamp);

    // Rounded reinforced boot toe box
    const bootToe = new THREE.Mesh(
      getSharedGeo('h_btoe_v2', () => new THREE.SphereGeometry(0.056, 14, 10)),
      soleMat
    );
    bootToe.position.set(0, -0.062, 0.145);
    bootToe.scale.set(0.92, 0.68, 1.02);
    ankle.add(bootToe);

    // Horizontal lace bars across boot tongue
    for (let li = 0; li < 4; li++) {
      const lace = new THREE.Mesh(getSharedGeo('h_blace', () => new THREE.BoxGeometry(0.058, 0.009, 0.012)), soleMat);
      lace.position.set(0, 0.04 - li * 0.022, 0.058 + li * 0.012);
      ankle.add(lace);
    }

    // Thick lugged tactical rubber outsole (bottom sits flush at y = 0.88 - 0.42 - 0.36 - 0.10 = 0.00!)
    const sole = new THREE.Mesh(
      getSharedGeo('h_bsole_v2', () => new THREE.BoxGeometry(0.114, 0.032, 0.268)),
      soleMat
    );
    sole.position.set(0, -0.084, 0.058);
    sole.castShadow = castShadows;
    ankle.add(sole);

    // Slight natural outward boot toe splay (~7 deg)
    hip.rotation.y = side * 0.11;

    modelPivot.add(hip);
    return { hip, knee, ankle };
  };

  const rightLegRig = makeLeg(-1); // Character right = -X facing +Z
  const leftLegRig = makeLeg(1);   // Character left  = +X facing +Z

  // --- Torso / Spine Group (Smooth Pelvis -> War-Belt -> Athletic V-Taper Torso -> Plate Carrier -> Assault Pack -> Head -> Arms) ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 0.88;
  modelPivot.add(torsoGroup);

  // Smooth anatomical pelvis/hip LatheGeometry (eliminates boxy rectangular waist gap!)
  const pelvisGeo = getSharedGeo(`h_pelvis_v2_${wKey}`, () => {
    const pts = [
      new THREE.Vector2(0.01, -0.05),
      new THREE.Vector2(0.165 * widthScale, -0.03),
      new THREE.Vector2(0.206 * widthScale, 0.04),
      new THREE.Vector2(0.2 * widthScale, 0.13),
      new THREE.Vector2(0.184 * widthScale, 0.18),
    ];
    return new THREE.LatheGeometry(pts, 18);
  });
  const pelvis = new THREE.Mesh(pelvisGeo, suitMat);
  pelvis.scale.set(1.06, 1, 0.78);
  pelvis.castShadow = castShadows;
  pelvis.receiveShadow = true;
  torsoGroup.add(pelvis);

  // Tactical padded war-belt + cobra buckle + front/side/rear pouches
  const belt = new THREE.Mesh(
    getSharedGeo(`h_belt_v2_${wKey}`, () => new THREE.CylinderGeometry(0.206 * widthScale, 0.21 * widthScale, 0.068, 18)),
    strapMat
  );
  belt.scale.set(1.08, 1, 0.81);
  belt.position.y = 0.135;
  torsoGroup.add(belt);

  const beltBuckle = new THREE.Mesh(getSharedGeo('h_bbuckle', () => new THREE.BoxGeometry(0.056, 0.052, 0.026)), steelMat);
  beltBuckle.position.set(0, 0.135, 0.172);
  torsoGroup.add(beltBuckle);

  // Side hip pouches & rear IFAK med kit + dump pouch (realistic silhouette from back!)
  for (const s of [-1, 1]) {
    const hipPouch = new THREE.Mesh(getSharedGeo('h_hpouch', () => new THREE.BoxGeometry(0.056, 0.115, 0.115)), pouchMat);
    hipPouch.position.set(s * 0.22 * widthScale, 0.115, 0.015);
    hipPouch.rotation.z = -s * 0.1;
    torsoGroup.add(hipPouch);
  }
  const ifakPouch = new THREE.Mesh(getSharedGeo('h_ifak', () => new THREE.BoxGeometry(0.14, 0.11, 0.082)), pouchMat);
  ifakPouch.position.set(0.06 * widthScale, 0.115, -0.178);
  torsoGroup.add(ifakPouch);
  const dumpPouch = new THREE.Mesh(getSharedGeo('h_dump', () => new THREE.BoxGeometry(0.115, 0.155, 0.068)), strapMat);
  dumpPouch.position.set(-0.11 * widthScale, 0.075, -0.168);
  dumpPouch.rotation.x = 0.08;
  torsoGroup.add(dumpPouch);

  // Athletic V-taper torso with broad realistic masculine shoulders & sloped trapezius
  const torsoGeo = getSharedGeo(`h_torso_v3_${wKey}`, () => {
    const torsoProfile = [
      new THREE.Vector2(0.01, 0.12),
      new THREE.Vector2(0.186 * widthScale, 0.14),
      new THREE.Vector2(0.194 * widthScale, 0.26),
      new THREE.Vector2(0.232 * widthScale, 0.41),
      new THREE.Vector2(0.256 * widthScale, 0.54),
      new THREE.Vector2(0.206 * widthScale, 0.635),
      new THREE.Vector2(0.105, 0.67),
    ];
    return new THREE.LatheGeometry(torsoProfile, 22);
  });
  const torso = new THREE.Mesh(torsoGeo, suitMat);
  torso.scale.set(1.08, 1, 0.74);
  torso.castShadow = castShadows;
  torso.receiveShadow = true;
  torsoGroup.add(torso);

  // Contoured ballistic plate carrier (separate shooter's-cut front & back plates + side cummerbunds!)
  const chestW = (operatorStyle ? 0.36 : 0.39) * widthScale;
  const chestPlate = new THREE.Mesh(
    operatorStyle
      ? makePlateGeo(chestW, 0.4, 0.04, `h_fplate_op_v2_${wKey}`)
      : getSharedGeo(`h_chest_${wKey}`, () => new THREE.BoxGeometry(chestW, 0.38, 0.31)),
    armorMat
  );
  chestPlate.position.set(0, 0.395, operatorStyle ? 0.125 : 0.01);
  chestPlate.castShadow = castShadows;
  chestPlate.receiveShadow = true;
  torsoGroup.add(chestPlate);

  if (operatorStyle) {
    // Rear shooter's-cut ballistic plate
    const backPlate = new THREE.Mesh(
      makePlateGeo(chestW, 0.41, 0.044, `h_bplate_op_v2_${wKey}`),
      armorMat
    );
    backPlate.position.set(0, 0.41, -0.145);
    backPlate.castShadow = castShadows;
    backPlate.receiveShadow = true;
    torsoGroup.add(backPlate);

    // Side MOLLE cummerbund panels hugging waist/ribs
    for (const s of [-1, 1]) {
      const cb = new THREE.Mesh(getSharedGeo(`h_cb_${wKey}`, () => new THREE.BoxGeometry(0.056, 0.19, 0.285)), pouchMat);
      cb.position.set(s * 0.2 * widthScale, 0.34, 0);
      torsoGroup.add(cb);
    }

    // Heavy Spetsnaz U-shaped ballistic neck/shoulder collar yoke wrapping FORWARD across upper chest!
    // Built explicitly with CatmullRomCurve3 so bottom U-loop cradles the 5 throat ribs right ABOVE X-buckle.
    const yokeGeo = getSharedGeo('h_yoke_curve_v6', () => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.158, 0.638, 0.05),
        new THREE.Vector3(-0.15, 0.618, 0.14),
        new THREE.Vector3(-0.106, 0.542, 0.184),
        new THREE.Vector3(0.0, 0.514, 0.192),
        new THREE.Vector3(0.106, 0.542, 0.184),
        new THREE.Vector3(0.15, 0.618, 0.14),
        new THREE.Vector3(0.158, 0.638, 0.05),
      ]);
      return new THREE.TubeGeometry(curve, 28, 0.023, 10, false);
    });
    const yoke = new THREE.Mesh(yokeGeo, helmetMat);
    yoke.castShadow = castShadows;
    torsoGroup.add(yoke);

    // Side buckle anchor tabs holding yoke onto shoulder straps
    for (const s of [-1, 1]) {
      const tab = new THREE.Mesh(getSharedGeo('h_yoketab_v5', () => new THREE.BoxGeometry(0.046, 0.036, 0.046)), strapMat);
      tab.position.set(s * 0.168, 0.625, 0.088);
      tab.rotation.z = -s * 0.18;
      torsoGroup.add(tab);
    }

    // Thick rear neck protector collar curving around back of neck
    const backCollar = new THREE.Mesh(
      getSharedGeo('h_bcollar_neck_v2', () => new THREE.CylinderGeometry(0.14, 0.16, 0.11, 16, 1, false, Math.PI * 0.5, Math.PI * 1.0)),
      helmetMat
    );
    backCollar.position.set(0, 0.642, -0.015);
    torsoGroup.add(backCollar);

    // 5 vertical ribbed throat-guard pads neatly nested inside the U-collar!
    for (let r = 0; r < 5; r++) {
      const rib = new THREE.Mesh(getSharedGeo('h_throat_rib_v6', () => new THREE.CylinderGeometry(0.017, 0.017, 0.072, 10)), pouchMat);
      const t = (r - 2) * 0.036;
      rib.position.set(t, 0.58, 0.172 - Math.abs(r - 2) * 0.008);
      rib.rotation.x = -0.22;
      torsoGroup.add(rib);
    }

    // Central vertical webbing strap + X-stitched buckle clearly exposed BELOW the U-collar loop!
    const centerStrap = new THREE.Mesh(getSharedGeo('h_cstrap_v5', () => new THREE.BoxGeometry(0.052, 0.24, 0.022)), strapMat);
    centerStrap.position.set(0, 0.425, 0.168);
    torsoGroup.add(centerStrap);
    const buckleX = new THREE.Mesh(getSharedGeo('h_xbuckle_v5', () => new THREE.BoxGeometry(0.068, 0.068, 0.026)), helmetMat);
    buckleX.position.set(0, 0.452, 0.186);
    torsoGroup.add(buckleX);
    // Crisp X-stitch bars on front admin buckle
    for (const ang of [0.78, -0.78]) {
      const xBar = new THREE.Mesh(getSharedGeo('h_xbar', () => new THREE.BoxGeometry(0.052, 0.008, 0.008)), strapMat);
      xBar.position.set(0, 0.452, 0.201);
      xBar.rotation.z = ang;
      torsoGroup.add(xBar);
    }

    // Padded contoured shoulder straps connecting front & back plates
    for (const s of [-1, 1]) {
      const shPad = new THREE.Mesh(getSharedGeo('h_shpad_v2', () => new THREE.BoxGeometry(0.098, 0.056, 0.3)), armorMat);
      shPad.position.set(s * 0.156 * widthScale, 0.622, 0.002);
      shPad.rotation.z = -s * 0.22;
      shPad.castShadow = castShadows;
      torsoGroup.add(shPad);
    }

    // Authentic diagonal utility chest pouch + flap (matches operator photo!)
    const diagPouch = new THREE.Mesh(getSharedGeo('h_dpouch_v5', () => new THREE.BoxGeometry(0.118, 0.138, 0.056)), pouchMat);
    diagPouch.position.set(-0.08, 0.335, 0.184);
    diagPouch.rotation.z = 0.34;
    torsoGroup.add(diagPouch);
    const diagFlap = new THREE.Mesh(getSharedGeo('h_dflap_v5', () => new THREE.BoxGeometry(0.124, 0.058, 0.062)), armorMat);
    diagFlap.position.set(-0.062, 0.386, 0.19);
    diagFlap.rotation.z = 0.34;
    torsoGroup.add(diagFlap);

    // Upright AK double mag pouch on left chest + smaller grenade pouch
    const magPouch1 = new THREE.Mesh(getSharedGeo('h_mpouch_v5', () => new THREE.BoxGeometry(0.072, 0.145, 0.056)), armorMat);
    magPouch1.position.set(0.08, 0.332, 0.182);
    magPouch1.rotation.y = -0.14;
    torsoGroup.add(magPouch1);
    const magPouch2 = new THREE.Mesh(getSharedGeo('h_mpouch2_v5', () => new THREE.BoxGeometry(0.062, 0.122, 0.052)), pouchMat);
    magPouch2.position.set(0.148, 0.324, 0.164);
    magPouch2.rotation.y = -0.36;
    torsoGroup.add(magPouch2);

    // Left-shoulder PTT radio mic & curved comms cable looping cleanly over U-collar into left ear-guard!
    const ptt = new THREE.Mesh(getSharedGeo('h_ptt_v5', () => new THREE.BoxGeometry(0.032, 0.095, 0.026)), soleMat);
    ptt.position.set(0.168, 0.485, 0.166);
    ptt.rotation.z = -0.24;
    torsoGroup.add(ptt);
    const wireGeo = getSharedGeo('h_pttwire_v5', () => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.166, 0.532, 0.166),
        new THREE.Vector3(0.18, 0.585, 0.146),
        new THREE.Vector3(0.164, 0.65, 0.095),
        new THREE.Vector3(0.132, 0.725, 0.048),
        new THREE.Vector3(0.132, 0.79, 0.015),
      ]);
      return new THREE.TubeGeometry(curve, 14, 0.0055, 6, false);
    });
    torsoGroup.add(new THREE.Mesh(wireGeo, soleMat));
  } else {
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
  }
  const core = new THREE.Mesh(
    getSharedGeo(`h_core_${isBoss ? 'b' : 'n'}`, () =>
      new THREE.BoxGeometry(isBoss ? 0.24 : 0.16, isBoss ? 0.095 : 0.055, 0.045)
    ),
    coreMat
  );
  core.position.set(0, 0.49, 0.175);
  if (operatorStyle) core.visible = false;
  torsoGroup.add(core);

  // --- Sculpted Multi-Compartment Tactical Assault Pack (ZERO boxy gray rectangle / NO neon bar!) ---
  const packMain = new THREE.Mesh(
    makePlateGeo(0.285 * widthScale, 0.35, isBoss ? 0.15 : 0.1, `h_pack_v2_${wKey}_${isBoss ? 'b' : 'n'}`),
    pouchMat
  );
  packMain.position.set(0, 0.425, -0.225);
  packMain.castShadow = castShadows;
  packMain.receiveShadow = true;
  torsoGroup.add(packMain);

  // Upper rounded admin flap pocket
  const packAdmin = new THREE.Mesh(
    makePlateGeo(0.23 * widthScale, 0.135, 0.042, `h_pack_adm_${wKey}`),
    armorMat
  );
  packAdmin.position.set(0, 0.49, -0.285);
  torsoGroup.add(packAdmin);

  // Lower utility / med compartment
  const packLower = new THREE.Mesh(
    makePlateGeo(0.24 * widthScale, 0.125, 0.048, `h_pack_low_${wKey}`),
    strapMat
  );
  packLower.position.set(0, 0.325, -0.286);
  torsoGroup.add(packLower);

  // Compact rolled ground-pad / poncho strap tucked under pack
  const bedroll = new THREE.Mesh(
    getSharedGeo(`h_broll_v2_${wKey}`, () => new THREE.CylinderGeometry(0.052, 0.052, 0.26 * widthScale, 12)),
    suitMat
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.23, -0.225);
  torsoGroup.add(bedroll);

  // Side hydration / radio pouches & vertical compression straps + top drag handle
  for (const s of [-1, 1]) {
    const sp = new THREE.Mesh(getSharedGeo('h_pkside', () => new THREE.BoxGeometry(0.056, 0.24, 0.088)), armorMat);
    sp.position.set(s * 0.158 * widthScale, 0.39, -0.22);
    torsoGroup.add(sp);

    const vStrap = new THREE.Mesh(getSharedGeo('h_pkstrap', () => new THREE.BoxGeometry(0.022, 0.37, 0.016)), strapMat);
    vStrap.position.set(s * 0.082 * widthScale, 0.42, -0.312);
    torsoGroup.add(vStrap);
  }
  const dragHandle = new THREE.Mesh(getSharedGeo('h_dhandle', () => new THREE.BoxGeometry(0.11, 0.024, 0.026)), strapMat);
  dragHandle.position.set(0, 0.618, -0.195);
  torsoGroup.add(dragHandle);

  // Subtle small Velcro team/faction ID patch (replaces loud glowing yellow rectangle!)
  const badge = new THREE.Mesh(
    getSharedGeo('h_badge_v2', () => new THREE.BoxGeometry(0.098, 0.036, 0.012)),
    accentMat
  );
  badge.position.set(0, 0.508, -0.324);
  torsoGroup.add(badge);

  // Thin flexible whip radio antenna tucked neatly behind right shoulder
  const antenna = new THREE.Mesh(
    getSharedGeo(`h_ant_${antH.toFixed(2)}`, () => new THREE.CylinderGeometry(0.005, 0.009, antH, 6)),
    soleMat
  );
  antenna.position.set(-0.125 * widthScale, 0.63 + antH * 0.46, -0.235);
  antenna.rotation.x = -0.12;
  antenna.rotation.z = 0.06;
  torsoGroup.add(antenna);

  // --- Sculpted Neck, Realistic 3-Hole Knit Balaclava Face, Exact-Hemisphere Quilted Altyn Helmet & Tight Matte Visor ---
  const neck = new THREE.Mesh(
    getSharedGeo('h_neck_v3', () => new THREE.CylinderGeometry(0.088, 0.112, 0.155, 16)),
    operatorStyle ? balaclavaMat : bootMat
  );
  neck.position.set(0, 0.688, 0.006);
  torsoGroup.add(neck);

  // Realistic adult male head-to-shoulder scale (0.84x for operatorStyle removes bobblehead ratio!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.695, 0.006);
  if (operatorStyle) headGroup.scale.setScalar(0.84);
  torsoGroup.add(headGroup);

  const headMesh = new THREE.Mesh(
    getSharedGeo('h_head_v5', () => new THREE.SphereGeometry(0.142, 22, 16)),
    operatorStyle ? balaclavaMat : skinMat
  );
  headMesh.position.set(0, operatorStyle ? 0.128 : 0.12, operatorStyle ? 0.006 : 0.006);
  headMesh.scale.set(operatorStyle ? 0.88 : 0.92, operatorStyle ? 1.07 : 1.05, 0.98);
  headGroup.add(headMesh);

  let helmet: THREE.Mesh;
  let visor: THREE.Mesh;
  let alphaGearGroup: THREE.Group | null = null;
  let bravoGearGroup: THREE.Group | null = null;

  if (operatorStyle) {
    // High-res curved front face patch mapped onto tex.spetsnazFaceMap (realistic eyes, brows, nose bridge, lips!)
    // Eye centers sit at local y = 0.128 + (1 - 186/512 - 0.5)*0.184 = 0.153; eyebrows at ~0.165.
    const facePatch = new THREE.Mesh(
      getSharedGeo('h_op_facepatch_v5', () => {
        const geo = new THREE.PlaneGeometry(0.172, 0.184, 18, 18);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const rCurve = Math.max(0, 1 - (x * x) / (0.132 * 0.132) - (y * y) / (0.16 * 0.16));
          const noseRidge = Math.exp(-x * x * 1300) * Math.exp(-(y + 0.004) * (y + 0.004) * 620) * 0.026;
          const browRidge = Math.exp(-(y - 0.036) * (y - 0.036) * 1400) * 0.009;
          const chinTuck = y < -0.052 ? -(Math.abs(y + 0.052) * 0.28) : 0;
          pos.setZ(i, Math.sqrt(rCurve) * 0.068 + noseRidge + browRidge + chinTuck);
        }
        geo.computeVertexNormals();
        return geo;
      }),
      faceMat
    );
    facePatch.position.set(0, 0.128, 0.094);
    headGroup.add(facePatch);

    // Subtle 3D sculpted knit nose ridge right below the brow for authentic 3/4 side silhouette
    const noseTip = new THREE.Mesh(getSharedGeo('h_op_nosetip_v5', () => new THREE.SphereGeometry(0.014, 10, 8)), balaclavaMat);
    noseTip.position.set(0, 0.118, 0.169);
    noseTip.scale.set(0.84, 1.18, 1.05);
    headGroup.add(noseTip);

    // Chinstraps & comms boom microphone curving cleanly to left mouth corner
    for (const s of [-1, 1]) {
      const strap = new THREE.Mesh(getSharedGeo('h_op_cstrap_v5', () => new THREE.BoxGeometry(0.015, 0.128, 0.02)), strapMat);
      strap.position.set(s * 0.114, 0.088, 0.044);
      strap.rotation.z = s * 0.36;
      strap.rotation.x = -0.18;
      headGroup.add(strap);
    }
    const micCurve = getSharedGeo('h_op_mic_v5', () => {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.148, 0.112, 0.02),
        new THREE.Vector3(0.132, 0.084, 0.106),
        new THREE.Vector3(0.068, 0.078, 0.148),
      ]);
      return new THREE.TubeGeometry(c, 10, 0.0055, 6, false);
    });
    headGroup.add(new THREE.Mesh(micCurve, soleMat));
    const micFoam = new THREE.Mesh(getSharedGeo('h_op_micfoam_v5', () => new THREE.SphereGeometry(0.01, 8, 6)), soleMat);
    micFoam.position.set(0.064, 0.078, 0.151);
    micFoam.scale.set(1.25, 0.85, 0.85);
    headGroup.add(micFoam);

    // --- DISTINCT FACTION HEADGEAR: Alpha (Heavy Altyn + Raised Steel Visor) vs Bravo (High-Cut FAST + NVG + Armored Respirator + Red Goggles) ---
    alphaGearGroup = new THREE.Group();
    headGroup.add(alphaGearGroup);

    // Wide low-crowned Quilted Altyn / K6-3 Ballistic Helmet Dome (exact hemisphere phiLength = 0.5*PI!)
    // Brim bottom sits cleanly at y = 0.192 - 0.02 = 0.172 -> FULL eyebrows (0.165) & FULL eyes (0.153) uncovered!
    helmet = new THREE.Mesh(
      getSharedGeo('h_op_helmet_v5', () => new THREE.SphereGeometry(0.182, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      helmetMat
    );
    helmet.position.set(0, 0.194, -0.008);
    helmet.scale.set(1.04, 0.88, 1.08);
    helmet.castShadow = castShadows;
    helmet.receiveShadow = true;
    alphaGearGroup.add(helmet);

    // Flared lower padded brim hugging cleanly across forehead right ABOVE the eyebrows!
    const helmBrim = new THREE.Mesh(
      getSharedGeo('h_op_brim_v5', () => new THREE.TorusGeometry(0.178, 0.02, 12, 30)),
      helmetMat
    );
    helmBrim.rotation.x = Math.PI / 2;
    helmBrim.position.set(0, 0.192, -0.008);
    helmBrim.scale.set(1.04, 1.08, 1.0);
    alphaGearGroup.add(helmBrim);

    // Thin tactical team/faction band ONLY on sides/rear so front matte Altyn matches reference photo!
    const helmBand = new THREE.Mesh(
      getSharedGeo('h_op_hband_v6', () => new THREE.CylinderGeometry(0.182, 0.184, 0.012, 28, 1, true, Math.PI * 0.42, Math.PI * 1.16)),
      accentMat
    );
    helmBand.position.set(0, 0.214, -0.008);
    helmBand.scale.set(1.042, 1.0, 1.082);
    alphaGearGroup.add(helmBand);

    for (const s of [-1, 1]) {
      const earGuard = new THREE.Mesh(
        getSharedGeo('h_op_earg_v5', () => new THREE.SphereGeometry(0.088, 14, 12)),
        helmetMat
      );
      earGuard.position.set(s * 0.156, 0.132, -0.016);
      earGuard.scale.set(0.42, 0.96, 1.16);
      earGuard.castShadow = castShadows;
      alphaGearGroup.add(earGuard);

      // Machined olive-steel pivot knob bolted right into sides of Altyn shell
      const hingeKnob = new THREE.Mesh(
        getSharedGeo('h_op_hinge_v5', () => new THREE.CylinderGeometry(0.021, 0.023, 0.032, 12)),
        steelMat
      );
      hingeKnob.rotation.z = Math.PI / 2;
      hingeKnob.position.set(s * 0.196, 0.186, 0.006);
      alphaGearGroup.add(hingeKnob);

      const boltCap = new THREE.Mesh(
        getSharedGeo('h_op_bolt_v2', () => new THREE.CylinderGeometry(0.012, 0.012, 0.038, 8)),
        soleMat
      );
      boltCap.rotation.z = Math.PI / 2;
      boltCap.position.set(s * 0.198, 0.186, 0.006);
      alphaGearGroup.add(boltCap);
    }

    // --- THICK, SOLID, BROAD Raised Altyn Ballistic Visor tilted tightly over the upper dome ---
    const shieldPivot = new THREE.Group();
    shieldPivot.position.set(0, 0.186, 0.006);
    shieldPivot.rotation.x = -0.46; // Low tight raised Altyn visor silhouette matching reference!
    alphaGearGroup.add(shieldPivot);

    // Solid thick armored visor face-shield arch constructed as a smooth 32-segment extruded cross-section
    const buildThickArc = (innerR: number, outerR: number, height: number, phiLen: number, key: string) =>
      getSharedGeo(key, () => {
        const s = new THREE.Shape();
        const segs = 32;
        const start = -phiLen * 0.5;
        for (let i = 0; i <= segs; i++) {
          const a = start + (i / segs) * phiLen;
          const x = Math.sin(a) * outerR;
          const y = -Math.cos(a) * outerR;
          if (i === 0) s.moveTo(x, y);
          else s.lineTo(x, y);
        }
        for (let i = segs; i >= 0; i--) {
          const a = start + (i / segs) * phiLen;
          s.lineTo(Math.sin(a) * innerR, -Math.cos(a) * innerR);
        }
        s.closePath();
        const g = new THREE.ExtrudeGeometry(s, {
          depth: height,
          bevelEnabled: true,
          bevelThickness: 0.006,
          bevelSize: 0.004,
          bevelSegments: 2,
        });
        // Rotate extrusion axis from +Z to +Y so -Y becomes +Z front with proper outward winding
        g.rotateX(-Math.PI / 2);
        g.computeVertexNormals();
        return g;
      });

    // Lower armored steel lip + upper heavy ballistic visor brow shell
    const visorUpper = new THREE.Mesh(
      buildThickArc(0.196, 0.215, 0.052, Math.PI * 0.96, 'h_op_vupper_v5'),
      steelMat
    );
    visorUpper.position.set(0, 0.112, 0.004);
    visorUpper.castShadow = castShadows;
    shieldPivot.add(visorUpper);

    const visorLower = new THREE.Mesh(
      buildThickArc(0.196, 0.215, 0.02, Math.PI * 0.94, 'h_op_vlower_v5'),
      helmetMat
    );
    visorLower.position.set(0, 0.068, 0.004);
    shieldPivot.add(visorLower);

    // Armored curved visor brow cap closing the top edge so rear 3P view looks solid and hefty!
    const visorTopCap = new THREE.Mesh(
      buildThickArc(0.174, 0.217, 0.018, Math.PI * 0.96, 'h_op_vtop_v5'),
      helmetMat
    );
    visorTopCap.position.set(0, 0.162, 0.002);
    shieldPivot.add(visorTopCap);

    // Recessed ballistic viewport glass slit inside the steel frame
    visor = new THREE.Mesh(
      buildThickArc(0.193, 0.205, 0.028, Math.PI * 0.72, 'h_op_vglass_v5'),
      visorMat
    );
    visor.position.set(0, 0.088, 0.006);
    shieldPivot.add(visor);

    // Short solid steel hinge arms bolted cleanly from visor sides straight into helmet pivot knobs
    for (const s of [-1, 1]) {
      const sArm = new THREE.Mesh(getSharedGeo('h_op_sarm_v5', () => new THREE.BoxGeometry(0.021, 0.14, 0.04)), steelMat);
      sArm.position.set(s * 0.203, 0.072, 0.002);
      shieldPivot.add(sArm);
    }

    // --- BRAVO RECON-ASSAULT SILHOUETTE (High-Cut FAST Helmet + Panoramic Dual NVG + Crimson Goggles + Armored Respirator + Whip Antenna) ---
    bravoGearGroup = new THREE.Group();
    bravoGearGroup.visible = false;
    headGroup.add(bravoGearGroup);

    const bShellMat = getSharedMat('h_bravo_shell', () =>
      new THREE.MeshStandardMaterial({ color: 0x3b312d, roughness: 0.56, metalness: 0.24 })
    );
    const bMetalMat = getSharedMat('h_bravo_metal', () =>
      new THREE.MeshStandardMaterial({ color: 0x1d1c1e, roughness: 0.34, metalness: 0.78 })
    );
    const bRedGlassMat = getSharedMat('h_bravo_goggle', () =>
      new THREE.MeshStandardMaterial({
        color: 0xd92e2e,
        emissive: 0xaa1a1a,
        emissiveIntensity: 0.85,
        roughness: 0.12,
        metalness: 0.65,
      })
    );

    const bDome = new THREE.Mesh(
      getSharedGeo('h_bravo_dome', () => new THREE.SphereGeometry(0.168, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54)),
      bShellMat
    );
    bDome.position.set(0, 0.188, -0.01);
    bDome.scale.set(0.98, 1.0, 1.12);
    bDome.castShadow = castShadows;
    bravoGearGroup.add(bDome);

    // Side ARC accessory rails + comms headset earcups
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(getSharedGeo('h_bravo_rail', () => new THREE.BoxGeometry(0.02, 0.04, 0.17)), bMetalMat);
      rail.position.set(s * 0.158, 0.205, -0.01);
      bravoGearGroup.add(rail);

      const cup = new THREE.Mesh(getSharedGeo('h_bravo_cup', () => new THREE.CylinderGeometry(0.056, 0.052, 0.042, 14)), bMetalMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(s * 0.156, 0.128, -0.012);
      bravoGearGroup.add(cup);

      // Bright crimson team IFF strobe on side rail
      const strobe = new THREE.Mesh(getSharedGeo('h_bravo_strobe', () => new THREE.BoxGeometry(0.024, 0.028, 0.046)), accentMat);
      strobe.position.set(s * 0.168, 0.228, -0.02);
      bravoGearGroup.add(strobe);
    }

    // Center helmet crest fin / rear counterweight pouch
    const bCounter = new THREE.Mesh(getSharedGeo('h_bravo_cw', () => new THREE.BoxGeometry(0.13, 0.068, 0.065)), bShellMat);
    bCounter.position.set(0, 0.195, -0.175);
    bravoGearGroup.add(bCounter);

    // High-profile crimson team headband around rear/crown
    const bBand = new THREE.Mesh(
      getSharedGeo('h_bravo_band', () => new THREE.BoxGeometry(0.036, 0.022, 0.22)),
      accentMat
    );
    bBand.position.set(0, 0.342, -0.01);
    bravoGearGroup.add(bBand);

    // Panoramic dual-tube Night Vision Goggles (NVG) flipped up on brow shroud
    const nvgShroud = new THREE.Mesh(getSharedGeo('h_bravo_shroud', () => new THREE.BoxGeometry(0.062, 0.052, 0.038)), bMetalMat);
    nvgShroud.position.set(0, 0.238, 0.168);
    bravoGearGroup.add(nvgShroud);
    const nvgArm = new THREE.Mesh(getSharedGeo('h_bravo_narm', () => new THREE.BoxGeometry(0.032, 0.065, 0.06)), bMetalMat);
    nvgArm.position.set(0, 0.275, 0.192);
    nvgArm.rotation.x = -0.35;
    bravoGearGroup.add(nvgArm);
    for (const s of [-1, 1]) {
      const tube = new THREE.Mesh(getSharedGeo('h_bravo_ntube', () => new THREE.CylinderGeometry(0.026, 0.03, 0.095, 12)), bMetalMat);
      tube.rotation.x = Math.PI / 2 - 0.38;
      tube.position.set(s * 0.044, 0.305, 0.205);
      bravoGearGroup.add(tube);
      const lens = new THREE.Mesh(getSharedGeo('h_bravo_nlens', () => new THREE.CylinderGeometry(0.022, 0.022, 0.012, 10)), bRedGlassMat);
      lens.rotation.x = Math.PI / 2 - 0.38;
      lens.position.set(s * 0.044, 0.292, 0.246);
      bravoGearGroup.add(lens);
    }

    // Wide red-tinted tactical ballistic goggles over eyes
    const bGoggleFrame = new THREE.Mesh(getSharedGeo('h_bravo_gframe', () => new THREE.BoxGeometry(0.24, 0.072, 0.058)), bMetalMat);
    bGoggleFrame.position.set(0, 0.15, 0.145);
    bravoGearGroup.add(bGoggleFrame);
    const bGoggleLens = new THREE.Mesh(getSharedGeo('h_bravo_glens', () => new THREE.BoxGeometry(0.214, 0.052, 0.02)), bRedGlassMat);
    bGoggleLens.position.set(0, 0.15, 0.17);
    bravoGearGroup.add(bGoggleLens);

    // Angular armored lower-face respirator / mandible mask + twin side filter canisters
    const bMask = new THREE.Mesh(getSharedGeo('h_bravo_mask', () => new THREE.BoxGeometry(0.185, 0.092, 0.115)), bShellMat);
    bMask.position.set(0, 0.078, 0.12);
    bravoGearGroup.add(bMask);
    for (const s of [-1, 1]) {
      const filt = new THREE.Mesh(getSharedGeo('h_bravo_filt', () => new THREE.CylinderGeometry(0.028, 0.028, 0.036, 10)), bMetalMat);
      filt.rotation.x = Math.PI / 2;
      filt.rotation.z = s * 0.35;
      filt.position.set(s * 0.072, 0.068, 0.168);
      bravoGearGroup.add(filt);
    }

    // Tall whip comms antenna rising above left shoulder/head silhouette for unmistakable enemy profile
    const ant = new THREE.Mesh(getSharedGeo('h_bravo_ant', () => new THREE.CylinderGeometry(0.005, 0.009, 0.62, 6)), bMetalMat);
    ant.position.set(-0.18, 0.44, -0.14);
    ant.rotation.z = 0.08;
    bravoGearGroup.add(ant);
    const antTip = new THREE.Mesh(getSharedGeo('h_bravo_atip', () => new THREE.SphereGeometry(0.016, 8, 8)), accentMat);
    antTip.position.set(-0.205, 0.74, -0.14);
    bravoGearGroup.add(antTip);
  } else {
    const mask = new THREE.Mesh(
      getSharedGeo('h_mask', () => new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
      bootMat
    );
    mask.position.set(0, 0.12, 0.006);
    headGroup.add(mask);

    helmet = new THREE.Mesh(
      getSharedGeo('h_helmet', () => new THREE.SphereGeometry(0.175, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.63)),
      armorMat
    );
    helmet.position.set(0, 0.145, -0.006);
    helmet.castShadow = castShadows;
    headGroup.add(helmet);

    const rim = new THREE.Mesh(getSharedGeo('h_rim', () => new THREE.TorusGeometry(0.166, 0.016, 8, 20)), bootMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0.11, -0.006);
    headGroup.add(rim);

    const earGeo = getSharedGeo('h_ear', () => new THREE.CylinderGeometry(0.048, 0.048, 0.036, 12));
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, bootMat);
      ear.rotation.z = Math.PI / 2;
      ear.position.set(s * 0.164, 0.095, -0.011);
      headGroup.add(ear);
    }

    visor = new THREE.Mesh(getSharedGeo('h_visor', () => new THREE.BoxGeometry(0.24, 0.072, 0.068)), visorMat);
    visor.position.set(0, 0.13, 0.139);
    headGroup.add(visor);

    const nvgMount = new THREE.Mesh(getSharedGeo('h_nvg', () => new THREE.BoxGeometry(0.055, 0.042, 0.042)), bootMat);
    nvgMount.position.set(0, 0.2, 0.159);
    headGroup.add(nvgMount);

    if (isBoss) {
      const crest = new THREE.Mesh(getSharedGeo('h_crest', () => new THREE.BoxGeometry(0.055, 0.16, 0.34)), accentMat);
      crest.position.set(0, 0.315, -0.016);
      headGroup.add(crest);
    }
  }

  // --- Articulated Arms flowing cleanly out of broad sloped camo shoulders (NO giant black floating ball pauldrons!) ---
  const shoulderX = (operatorStyle ? 0.244 : 0.255) * widthScale;

  const makeArm = (side: -1 | 1) => {
    const isRight = side === -1; // Facing +Z: right = -X
    const shoulder = new THREE.Group();
    shoulder.position.set(side * shoulderX, 0.555, 0);

    // Natural sloped shirt shoulder cap matching camo fatigues
    const deltoid = new THREE.Mesh(
      getSharedGeo('h_delt_v2', () => new THREE.SphereGeometry(0.088, 14, 10)),
      suitMat
    );
    deltoid.scale.set(0.95, 1.06, 1.0);
    deltoid.castShadow = castShadows;
    shoulder.add(deltoid);

    if (!operatorStyle) {
      const pauldron = new THREE.Mesh(
        getSharedGeo(`h_paul_${pKey}`, () => new THREE.SphereGeometry(pauldronR, 14, 10)),
        armorMat
      );
      pauldron.position.set(side * 0.02, 0.02, 0);
      pauldron.scale.set(0.92, 0.82, 1.04);
      pauldron.castShadow = castShadows;
      shoulder.add(pauldron);
    }

    // Subtle rectangular Velcro team/unit armband patch hugged flush onto outer upper sleeve
    const sleevePatch = new THREE.Mesh(
      getSharedGeo('h_spatch_v3', () => new THREE.BoxGeometry(0.01, 0.046, 0.062)),
      accentMat
    );
    sleevePatch.position.set(side * 0.072, -0.062, 0);
    sleevePatch.rotation.z = -side * 0.08;
    shoulder.add(sleevePatch);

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

    // Contoured upper sleeve (slightly wrinkled camo bicep/tricep)
    const upperArmGeo = getSharedGeo('h_uarm_v2', () => {
      const pts = [
        new THREE.Vector2(0.06, -0.27),
        new THREE.Vector2(0.072, -0.17),
        new THREE.Vector2(0.08, -0.06),
        new THREE.Vector2(0.078, 0.01),
      ];
      return new THREE.LatheGeometry(pts, 14);
    });
    const upperArm = new THREE.Mesh(upperArmGeo, suitMat);
    upperArm.castShadow = castShadows;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    const elbowJoint = new THREE.Mesh(getSharedGeo('h_elbj_v2', () => new THREE.SphereGeometry(0.062, 12, 8)), suitMat);
    elbow.add(elbowJoint);
    const elbowPad = new THREE.Mesh(getSharedGeo('h_elbp_v2', () => new THREE.SphereGeometry(0.052, 10, 8)), bootMat);
    elbowPad.position.set(0, 0, -0.032);
    elbowPad.scale.set(0.9, 1.0, 0.55);
    elbow.add(elbowPad);

    // Tapered forearm sleeve + cuff + tactical wristwatch on left wrist
    const forearmGeo = getSharedGeo('h_farm_v2', () => {
      const pts = [
        new THREE.Vector2(0.044, -0.24),
        new THREE.Vector2(0.054, -0.14),
        new THREE.Vector2(0.064, -0.04),
        new THREE.Vector2(0.06, 0.01),
      ];
      return new THREE.LatheGeometry(pts, 14);
    });
    const forearm = new THREE.Mesh(forearmGeo, suitMat);
    forearm.castShadow = castShadows;
    elbow.add(forearm);

    const cuff = new THREE.Mesh(getSharedGeo('h_cuff_v2', () => new THREE.CylinderGeometry(0.049, 0.046, 0.026, 12)), strapMat);
    cuff.position.y = -0.23;
    elbow.add(cuff);

    if (!isRight) {
      const watch = new THREE.Mesh(getSharedGeo('h_watch', () => new THREE.BoxGeometry(0.032, 0.022, 0.042)), soleMat);
      watch.position.set(0.038, -0.215, 0.018);
      elbow.add(watch);
    }

    const hand = new THREE.Group();
    hand.position.set(0, -0.265, 0);
    elbow.add(hand);

    // Full armored knuckle tactical leather glove (matches real Spetsnaz gear!)
    const palm = new THREE.Mesh(getSharedGeo('h_palm_v2', () => new THREE.BoxGeometry(0.064, 0.072, 0.04)), bootMat);
    hand.add(palm);
    const knuckleGuard = new THREE.Mesh(getSharedGeo('h_kguard', () => new THREE.BoxGeometry(0.066, 0.022, 0.018)), soleMat);
    knuckleGuard.position.set(0, -0.012, -0.02);
    hand.add(knuckleGuard);

    const thumbSide = isRight ? 1 : -1;
    for (let fi = 0; fi < 4; fi++) {
      const f = makeArticulatedFinger(0.032, 0.024, 0.018, 0.0085, bootMat, soleMat, -0.62, -1.15, -0.78);
      f.rotation.x += Math.PI * 0.5;
      f.position.set((fi - 1.5) * 0.014, -0.036, 0.0);
      hand.add(f);
    }
    const thumb = makeArticulatedFinger(0.03, 0.022, 0.014, 0.009, bootMat, soleMat, -0.4, -0.72, 0);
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

  // --- Detailed AK-74M / AK-12 Rifle held cleanly in both articulated gloved hands ---
  const gunPivot = new THREE.Group();
  gunPivot.position.set(-0.18 * widthScale, 0.36, 0.42);
  torsoGroup.add(gunPivot);

  const gunMat = getSharedMat('h_gun_v3', () => new THREE.MeshStandardMaterial({
    color: 0xe6ebf0,
    map: tex.weaponSteelMap,
    normalMap: tex.weaponSteelNormal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.34,
    metalness: 0.86,
  }));
  const polymerMat = getSharedMat('h_gpoly_v3', () => new THREE.MeshStandardMaterial({
    color: 0xbfc5c1,
    map: tex.weaponPolymerMap,
    normalMap: tex.weaponPolymerNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.78,
    metalness: 0.08,
  }));
  const gunLen =
    weaponType === 'heavy_cannon'
      ? 0.92
      : weaponType === 'sniper'
      ? 0.88
      : weaponType === 'lmg'
      ? 0.74
      : 0.64;

  // Receiver + top dust cover
  const gunBody = new THREE.Mesh(
    getSharedGeo(`h_gbody_v2_${weaponType}`, () =>
      new THREE.BoxGeometry(weaponType === 'heavy_cannon' ? 0.1 : 0.056, 0.078, gunLen * 0.56)
    ),
    gunMat
  );
  gunBody.position.set(0, 0, gunLen * 0.14);
  gunPivot.add(gunBody);

  // Ribbed tactical polymer handguard + gas tube
  const handguard = new THREE.Mesh(
    getSharedGeo('h_ghguard', () => new THREE.BoxGeometry(0.052, 0.068, 0.21)),
    polymerMat
  );
  handguard.position.set(0, 0.008, gunLen * 0.46);
  gunPivot.add(handguard);

  const gasTube = new THREE.Mesh(
    getSharedGeo('h_ggast', () => new THREE.CylinderGeometry(0.011, 0.011, 0.22, 8)),
    gunMat
  );
  gasTube.rotation.x = Math.PI / 2;
  gasTube.position.set(0, 0.044, gunLen * 0.52);
  gunPivot.add(gasTube);

  // Barrel + front sight block + muzzle brake
  const gunBarrel = new THREE.Mesh(
    getSharedGeo(`h_gbar_v2_${weaponType}`, () =>
      new THREE.CylinderGeometry(weaponType === 'heavy_cannon' ? 0.026 : 0.012, weaponType === 'heavy_cannon' ? 0.03 : 0.014, gunLen * 0.54, 12)
    ),
    gunMat
  );
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(0, 0.012, gunLen * 0.66);
  gunPivot.add(gunBarrel);

  const brake = new THREE.Mesh(
    getSharedGeo('h_gbrake', () => new THREE.CylinderGeometry(0.016, 0.016, 0.052, 10)),
    steelMat
  );
  brake.rotation.x = Math.PI / 2;
  brake.position.set(0, 0.012, gunLen * 0.92);
  gunPivot.add(brake);

  // Folding polymer stock
  const gunStock = new THREE.Mesh(getSharedGeo('h_gstock_v2', () => new THREE.BoxGeometry(0.038, 0.088, 0.22)), polymerMat);
  gunStock.position.set(0, -0.014, -0.145);
  gunStock.rotation.x = 0.06;
  gunPivot.add(gunStock);

  // Pistol grip
  const gunGrip = new THREE.Mesh(getSharedGeo('h_ggrip_v2', () => new THREE.BoxGeometry(0.032, 0.11, 0.044)), polymerMat);
  gunGrip.position.set(0, -0.072, -0.035);
  gunGrip.rotation.x = -0.32;
  gunPivot.add(gunGrip);

  // Authentic curved banana AK magazine (ExtrudeGeometry)
  const magGeo = getSharedGeo(`h_gmag_v2_${weaponType}`, () => {
    if (weaponType === 'lmg') {
      const g = new THREE.CylinderGeometry(0.072, 0.072, 0.055, 14);
      g.rotateX(Math.PI / 2);
      return g;
    }
    const ms = new THREE.Shape();
    ms.moveTo(-0.025, 0);
    ms.lineTo(0.025, 0);
    ms.quadraticCurveTo(0.048, -0.095, 0.088, -0.185);
    ms.lineTo(0.042, -0.195);
    ms.quadraticCurveTo(0.005, -0.1, -0.025, 0);
    const g = new THREE.ExtrudeGeometry(ms, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002, bevelSegments: 1 });
    g.center();
    g.rotateY(-Math.PI / 2);
    return g;
  });
  const gunMag = new THREE.Mesh(magGeo, polymerMat);
  gunMag.position.set(0, -0.105, weaponType === 'lmg' ? 0.12 : 0.145);
  gunPivot.add(gunMag);

  // Compact EXPS3-style holographic optic or precision marksman scope with coated lens
  const gunOptic = new THREE.Group();
  gunOptic.position.set(0, 0.064, 0.05);
  if (weaponType === 'sniper') {
    const scTube = new THREE.Mesh(getSharedGeo('h_gopt_sn_t', () => new THREE.CylinderGeometry(0.02, 0.019, 0.25, 14).rotateX(Math.PI / 2)), gunMat);
    const scBell = new THREE.Mesh(getSharedGeo('h_gopt_sn_b', () => new THREE.CylinderGeometry(0.028, 0.02, 0.075, 14).rotateX(Math.PI / 2)), gunMat);
    scBell.position.z = 0.14;
    const scTur = new THREE.Mesh(getSharedGeo('h_gopt_sn_tr', () => new THREE.CylinderGeometry(0.012, 0.012, 0.024, 12)), steelMat);
    scTur.position.y = 0.024;
    gunOptic.add(scTube, scBell, scTur);
  } else {
    const gBase = new THREE.Mesh(getSharedGeo('h_gopt_b', () => new THREE.BoxGeometry(0.042, 0.012, 0.078)), steelMat);
    gBase.position.y = -0.018;
    const gHoodL = new THREE.Mesh(getSharedGeo('h_gopt_hl', () => new THREE.BoxGeometry(0.006, 0.036, 0.056)), gunMat);
    gHoodL.position.x = -0.018;
    const gHoodR = new THREE.Mesh(getSharedGeo('h_gopt_hl', () => new THREE.BoxGeometry(0.006, 0.036, 0.056)), gunMat);
    gHoodR.position.x = 0.018;
    const gHoodT = new THREE.Mesh(getSharedGeo('h_gopt_ht', () => new THREE.BoxGeometry(0.042, 0.006, 0.056)), gunMat);
    gHoodT.position.y = 0.017;
    const gGlass = new THREE.Mesh(
      getSharedGeo('h_gopt_gl', () => new THREE.PlaneGeometry(0.032, 0.03)),
      getSharedMat('h_gopt_glm', () => new THREE.MeshBasicMaterial({ color: 0x52b6d8, transparent: true, opacity: 0.34, side: THREE.DoubleSide }))
    );
    gunOptic.add(gBase, gHoodL, gHoodR, gHoodT, gGlass);
  }
  gunPivot.add(gunOptic);

  // Back-mounted CTF carried flag pole & banner (hidden unless carrying enemy flag)
  const carriedFlagGroup = new THREE.Group();
  carriedFlagGroup.position.set(0.14 * widthScale, 0.62, -0.28);
  carriedFlagGroup.rotation.set(-0.22, 0, -0.14);
  carriedFlagGroup.visible = false;

  const poleMat = getSharedMat('h_cfpole', () => new THREE.MeshStandardMaterial({ color: 0xc2c8cc, roughness: 0.35, metalness: 0.78 }));
  const carriedPole = new THREE.Mesh(getSharedGeo('h_cf_pole', () => new THREE.CylinderGeometry(0.018, 0.02, 1.38, 8)), poleMat);
  carriedPole.position.y = 0.66;
  carriedFlagGroup.add(carriedPole);

  const carriedFlagMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 0.32,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const carriedBanner = new THREE.Mesh(getSharedGeo('h_cf_banner', () => new THREE.BoxGeometry(0.02, 0.44, 0.72)), carriedFlagMat);
  carriedBanner.position.set(0, 1.12, -0.36);
  carriedFlagGroup.add(carriedBanner);

  const carriedFinial = new THREE.Mesh(getSharedGeo('h_cf_fin', () => new THREE.SphereGeometry(0.036, 8, 8)), carriedFlagMat);
  carriedFinial.position.y = 1.36;
  carriedFlagGroup.add(carriedFinial);
  torsoGroup.add(carriedFlagGroup);

  // For operatorStyle rigs (local 3P + multiplayer remote players), build all 5 distinct weapon silhouettes
  // so opponents ALWAYS see exactly which weapon someone is holding & firing (including РПГ-7 tube + warhead!).
  const defaultRifleGroup = new THREE.Group();
  defaultRifleGroup.add(gunBody, handguard, gasTube, gunBarrel, brake, gunStock, gunGrip, gunMag, gunOptic);
  gunPivot.add(defaultRifleGroup);

  const muzzleNode = new THREE.Object3D();
  muzzleNode.position.set(0, 0.012, gunLen * 0.94);
  gunPivot.add(muzzleNode);

  let setWeaponVariant: (wId: WeaponId) => void = () => {};
  if (operatorStyle) {
    const woodMat = getSharedMat('h_gwood_v3', () => new THREE.MeshStandardMaterial({
      color: 0xd9c2ab,
      map: tex.weaponWoodMap,
      normalMap: tex.weaponWoodNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.56,
      metalness: 0.06,
    }));
    const oliveMat = getSharedMat('h_golive_v3', () => new THREE.MeshStandardMaterial({
      color: 0x4b5740,
      map: tex.weaponSteelMap,
      normalMap: tex.weaponSteelNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.52,
      metalness: 0.28,
    }));
    const brassMat = getSharedMat('h_gbrass_v3', () => new THREE.MeshStandardMaterial({
      color: 0xd9a846,
      roughness: 0.26,
      metalness: 0.9,
    }));
    const redShellMat = getSharedMat('h_gshell_v3', () => new THREE.MeshStandardMaterial({ color: 0xa82018, roughness: 0.38, metalness: 0.1 }));

    // 1. KS-23 «МОЛОТ» Realistic Pump Shotgun (blued receiver, ribbed barrel, laminated wood pump & curved stock, 4 crimson shells)
    const sgGroup = new THREE.Group();
    const sgBody = new THREE.Mesh(getSharedGeo('h_sg_body_v3', () => new THREE.BoxGeometry(0.062, 0.082, 0.29)), gunMat);
    sgBody.position.set(0, 0, 0.06);
    const sgBarrel = new THREE.Mesh(getSharedGeo('h_sg_bar_v3', () => new THREE.CylinderGeometry(0.021, 0.024, 0.48, 14).rotateX(Math.PI / 2)), gunMat);
    sgBarrel.position.set(0, 0.02, 0.36);
    const sgTube = new THREE.Mesh(getSharedGeo('h_sg_tube_v3', () => new THREE.CylinderGeometry(0.017, 0.017, 0.40, 12).rotateX(Math.PI / 2)), steelMat);
    sgTube.position.set(0, -0.02, 0.32);
    const sgClamp = new THREE.Mesh(getSharedGeo('h_sg_clmp_v3', () => new THREE.BoxGeometry(0.044, 0.072, 0.024)), steelMat);
    sgClamp.position.set(0, 0.0, 0.51);
    const sgPump = new THREE.Mesh(getSharedGeo('h_sg_pump_v3', () => new THREE.CylinderGeometry(0.032, 0.034, 0.18, 14).rotateX(Math.PI / 2)), woodMat);
    sgPump.position.set(0, -0.022, 0.29);
    const sgStock = new THREE.Mesh(getSharedGeo('h_sg_stk_v3', () => new THREE.BoxGeometry(0.044, 0.098, 0.27)), woodMat);
    sgStock.position.set(0, -0.026, -0.19);
    sgStock.rotation.x = 0.1;
    const sgPad = new THREE.Mesh(getSharedGeo('h_sg_pad_v3', () => new THREE.BoxGeometry(0.048, 0.106, 0.024)), polymerMat);
    sgPad.position.set(0, -0.04, -0.328);
    sgPad.rotation.x = 0.1;
    const sgGrip = new THREE.Mesh(getSharedGeo('h_sg_grp_v3', () => new THREE.BoxGeometry(0.032, 0.105, 0.044)), woodMat);
    sgGrip.position.set(0, -0.068, -0.045);
    sgGrip.rotation.x = -0.36;
    sgGroup.add(sgBody, sgBarrel, sgTube, sgClamp, sgPump, sgStock, sgPad, sgGrip);
    for (let i = 0; i < 4; i++) {
      const sh = new THREE.Mesh(getSharedGeo('h_sg_sh_v3', () => new THREE.CylinderGeometry(0.011, 0.011, 0.056, 8)), redShellMat);
      sh.position.set(0.038, 0.004, 0.02 + i * 0.03);
      sgGroup.add(sh);
    }
    sgGroup.visible = false;
    gunPivot.add(sgGroup);

    // 2. SV-98 «ПРИЗРАК» Realistic Bolt-Action Sniper Rifle (olive chassis, suppressed barrel, turret scope, bipod)
    const snGroup = new THREE.Group();
    const snChassis = new THREE.Mesh(getSharedGeo('h_sn_chas_v3', () => new THREE.BoxGeometry(0.052, 0.072, 0.46)), oliveMat);
    snChassis.position.set(0, -0.004, 0.12);
    const snBarrel = new THREE.Mesh(getSharedGeo('h_sn_bar_v3', () => new THREE.CylinderGeometry(0.013, 0.016, 0.56, 14).rotateX(Math.PI / 2)), gunMat);
    snBarrel.position.set(0, 0.02, 0.49);
    const snSupp = new THREE.Mesh(getSharedGeo('h_sn_sup_v3', () => new THREE.CylinderGeometry(0.022, 0.022, 0.22, 14).rotateX(Math.PI / 2)), steelMat);
    snSupp.position.set(0, 0.02, 0.85);
    const snScope = new THREE.Mesh(getSharedGeo('h_sn_scp_v3', () => new THREE.CylinderGeometry(0.02, 0.02, 0.26, 14).rotateX(Math.PI / 2)), gunMat);
    snScope.position.set(0, 0.082, 0.11);
    const snBell = new THREE.Mesh(getSharedGeo('h_sn_bel_v3', () => new THREE.CylinderGeometry(0.03, 0.021, 0.085, 14).rotateX(Math.PI / 2)), steelMat);
    snBell.position.set(0, 0.082, 0.26);
    const snTur = new THREE.Mesh(getSharedGeo('h_sn_tur_v3', () => new THREE.CylinderGeometry(0.013, 0.013, 0.024, 12)), steelMat);
    snTur.position.set(0, 0.106, 0.11);
    const snMount = new THREE.Mesh(getSharedGeo('h_sn_mnt_v3', () => new THREE.BoxGeometry(0.024, 0.044, 0.15)), steelMat);
    snMount.position.set(0, 0.052, 0.1);
    const snStock = new THREE.Mesh(getSharedGeo('h_sn_stk_v3', () => new THREE.BoxGeometry(0.044, 0.1, 0.27)), oliveMat);
    snStock.position.set(0, -0.022, -0.19);
    const snPad = new THREE.Mesh(getSharedGeo('h_sn_pad_v3', () => new THREE.BoxGeometry(0.048, 0.112, 0.022)), polymerMat);
    snPad.position.set(0, -0.026, -0.33);
    const snMag = new THREE.Mesh(getSharedGeo('h_sn_mag_v3', () => new THREE.BoxGeometry(0.032, 0.095, 0.076)), steelMat);
    snMag.position.set(0, -0.074, 0.14);
    const snBipod = new THREE.Mesh(getSharedGeo('h_sn_bip_v3', () => new THREE.BoxGeometry(0.062, 0.018, 0.19)), steelMat);
    snBipod.position.set(0, -0.042, 0.42);
    snGroup.add(snChassis, snBarrel, snSupp, snScope, snBell, snTur, snMount, snStock, snPad, snMag, snBipod);
    snGroup.visible = false;
    gunPivot.add(snGroup);

    // 3. PP-19 «ВИХРЬ» Realistic Suppressed SMG (helical Bizon drum, brass accent, skeleton stock, micro-reflex)
    const smgGroup = new THREE.Group();
    const smgBody = new THREE.Mesh(getSharedGeo('h_smg_b_v3', () => new THREE.BoxGeometry(0.05, 0.072, 0.25)), gunMat);
    smgBody.position.set(0, 0, 0.06);
    const smgTrim = new THREE.Mesh(getSharedGeo('h_smg_tr_v3', () => new THREE.BoxGeometry(0.054, 0.01, 0.16)), brassMat);
    smgTrim.position.set(0, 0.02, 0.07);
    const smgSup = new THREE.Mesh(getSharedGeo('h_smg_s_v3', () => new THREE.CylinderGeometry(0.021, 0.021, 0.2, 14).rotateX(Math.PI / 2)), steelMat);
    smgSup.position.set(0, 0.012, 0.28);
    const smgDrum = new THREE.Mesh(getSharedGeo('h_smg_dr_v3', () => new THREE.CylinderGeometry(0.032, 0.032, 0.18, 14).rotateX(Math.PI / 2)), polymerMat);
    smgDrum.position.set(0, -0.052, 0.16);
    const smgStockT = new THREE.Mesh(getSharedGeo('h_smg_st_v3', () => new THREE.CylinderGeometry(0.006, 0.006, 0.19, 8).rotateX(Math.PI / 2)), steelMat);
    smgStockT.position.set(0, 0.018, -0.15);
    const smgStockB = new THREE.Mesh(getSharedGeo('h_smg_st_v3', () => new THREE.CylinderGeometry(0.006, 0.006, 0.19, 8).rotateX(Math.PI / 2)), steelMat);
    smgStockB.position.set(0, -0.012, -0.15);
    smgStockB.rotation.x = -0.14;
    const smgOptic = new THREE.Mesh(getSharedGeo('h_smg_o_v3', () => new THREE.BoxGeometry(0.032, 0.032, 0.048)), gunMat);
    smgOptic.position.set(0, 0.052, 0.05);
    const smgGrip = new THREE.Mesh(getSharedGeo('h_smg_g_v3', () => new THREE.BoxGeometry(0.03, 0.096, 0.04)), polymerMat);
    smgGrip.position.set(0, -0.065, -0.03);
    smgGrip.rotation.x = -0.3;
    smgGroup.add(smgBody, smgTrim, smgSup, smgDrum, smgStockT, smgStockB, smgOptic, smgGrip);
    smgGroup.visible = false;
    gunPivot.add(smgGroup);

    // 4. RPG-7 «ГРОМ» Anti-Tank Launcher (flared venturi, birch wood heat shield, PG-7V lathe warhead, brass bands, PGO-7V)
    const rpgGroup = new THREE.Group();
    const rpgTube = new THREE.Mesh(getSharedGeo('h_rpg_t_v3', () => new THREE.CylinderGeometry(0.034, 0.034, 0.94, 16).rotateX(Math.PI / 2)), oliveMat);
    rpgTube.position.set(0, 0.035, -0.04);
    const rpgWood = new THREE.Mesh(getSharedGeo('h_rpg_w_v3', () => new THREE.CylinderGeometry(0.044, 0.044, 0.34, 16).rotateX(Math.PI / 2)), woodMat);
    rpgWood.position.set(0, 0.035, -0.06);
    for (const cz of [-0.21, -0.06, 0.09]) {
      const band = new THREE.Mesh(getSharedGeo('h_rpg_bnd_v3', () => new THREE.CylinderGeometry(0.046, 0.046, 0.016, 16).rotateX(Math.PI / 2)), steelMat);
      band.position.set(0, 0.035, cz);
      rpgGroup.add(band);
    }
    const rpgVenturi = new THREE.Mesh(getSharedGeo('h_rpg_v_v3', () => new THREE.CylinderGeometry(0.036, 0.066, 0.22, 18).rotateX(Math.PI / 2)), gunMat);
    rpgVenturi.position.set(0, 0.035, -0.58);
    const rpgRim = new THREE.Mesh(getSharedGeo('h_rpg_rim_v3', () => new THREE.TorusGeometry(0.064, 0.007, 8, 18)), steelMat);
    rpgRim.position.set(0, 0.035, -0.688);
    const rpgWarheadGeo = getSharedGeo('h_rpg_wh_v3', () => {
      const prof = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.022, 0.02),
        new THREE.Vector2(0.026, 0.14),
        new THREE.Vector2(0.068, 0.24),
        new THREE.Vector2(0.072, 0.30),
        new THREE.Vector2(0.046, 0.40),
        new THREE.Vector2(0.018, 0.48),
        new THREE.Vector2(0.0, 0.48),
      ];
      const g = new THREE.LatheGeometry(prof, 18);
      g.rotateX(Math.PI / 2); // Orient tip forward along +Z
      return g;
    });
    const rpgWarhead = new THREE.Mesh(rpgWarheadGeo, oliveMat);
    rpgWarhead.position.set(0, 0.035, 0.42);
    const rpgBrassBand = new THREE.Mesh(getSharedGeo('h_rpg_brs_v3', () => new THREE.TorusGeometry(0.071, 0.0055, 6, 18)), brassMat);
    rpgBrassBand.position.set(0, 0.035, 0.70);
    const rpgFuse = new THREE.Mesh(getSharedGeo('h_rpg_fz_v3', () => new THREE.CylinderGeometry(0.011, 0.017, 0.08, 10).rotateX(Math.PI / 2)), steelMat);
    rpgFuse.position.set(0, 0.035, 0.92);
    const rpgScope = new THREE.Mesh(getSharedGeo('h_rpg_sc_v3', () => new THREE.CylinderGeometry(0.018, 0.016, 0.17, 14).rotateX(Math.PI / 2)), gunMat);
    rpgScope.position.set(0.056, 0.09, 0.05);
    const rpgMount = new THREE.Mesh(getSharedGeo('h_rpg_sm_v3', () => new THREE.BoxGeometry(0.034, 0.056, 0.046)), steelMat);
    rpgMount.position.set(0.038, 0.06, 0.05);
    const rpgGrip1 = new THREE.Mesh(getSharedGeo('h_rpg_g1_v3', () => new THREE.BoxGeometry(0.03, 0.115, 0.042)), woodMat);
    rpgGrip1.position.set(0, -0.046, 0.12);
    rpgGrip1.rotation.x = -0.26;
    const rpgGrip2 = new THREE.Mesh(getSharedGeo('h_rpg_g2_v3', () => new THREE.CylinderGeometry(0.017, 0.019, 0.105, 10)), polymerMat);
    rpgGrip2.position.set(0, -0.046, -0.08);
    rpgGrip2.rotation.x = 0.18;
    rpgGroup.add(rpgTube, rpgWood, rpgVenturi, rpgRim, rpgWarhead, rpgBrassBand, rpgFuse, rpgScope, rpgMount, rpgGrip1, rpgGrip2);
    rpgGroup.visible = false;
    gunPivot.add(rpgGroup);

    const variants: Record<WeaponId, { group: THREE.Group; muzzleZ: number; muzzleY: number }> = {
      rifle: { group: defaultRifleGroup, muzzleZ: gunLen * 0.94, muzzleY: 0.012 },
      shotgun: { group: sgGroup, muzzleZ: 0.56, muzzleY: 0.018 },
      sniper: { group: snGroup, muzzleZ: 0.96, muzzleY: 0.018 },
      smg: { group: smgGroup, muzzleZ: 0.4, muzzleY: 0.01 },
      launcher: { group: rpgGroup, muzzleZ: 0.93, muzzleY: 0.035 },
    };

    setWeaponVariant = (wId: WeaponId) => {
      const target = variants[wId] ? wId : 'rifle';
      (Object.keys(variants) as WeaponId[]).forEach((k) => {
        variants[k].group.visible = k === target;
      });
      muzzleNode.position.set(0, variants[target].muzzleY, variants[target].muzzleZ);
    };
  }

  root.add(makeContactShadow(tex.contactShadowMap, 0.68 * scale * widthScale, 0.68 * scale * widthScale, isBoss ? 0.65 : 0.52));

  const setFaction = (team: TeamId | null, fallbackHex = 0x44d7f5) => {
    if (alphaGearGroup && bravoGearGroup) {
      const isBravo = team === 'bravo';
      alphaGearGroup.visible = !isBravo;
      bravoGearGroup.visible = isBravo;
    }
    if (team === 'alpha') {
      suitMat.color.setHex(0xd4e2ea); // Cool olive-slate EMR tone
      armorMat.color.setHex(0xd6dfe8);
      accentMat.color.setHex(0x3b82f6);
      accentMat.emissive.setHex(0x2563eb);
      accentMat.emissiveIntensity = 0.38;
    } else if (team === 'bravo') {
      suitMat.color.setHex(0xa89280); // Contrasting charcoal/desert-khaki fatigues
      armorMat.color.setHex(0x6e4a3d); // Heavy coyote-maroon modular carrier
      accentMat.color.setHex(0xef4444);
      accentMat.emissive.setHex(0xdc2626);
      accentMat.emissiveIntensity = 0.55;
    } else {
      suitMat.color.setHex(0xf4f4ec);
      armorMat.color.setHex(0xeeeade);
      accentMat.color.setHex(fallbackHex);
      accentMat.emissive.setHex(fallbackHex);
      accentMat.emissiveIntensity = 0.16;
    }
  };

  return {
    root,
    bodyPivot,
    modelPivot,
    torsoGroup,
    headGroup,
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
    leftAnkle: leftLegRig.ankle,
    rightAnkle: rightLegRig.ankle,
    suitMat,
    armorMat,
    accentMat,
    visorMat,
    coreMat,
    gunPivot,
    muzzleNode,
    setWeaponVariant,
    setFaction,
    rightShoulder: rightArmRig.shoulder,
    rightElbow: rightArmRig.elbow,
    leftShoulder: leftArmRig.shoulder,
    leftElbow: leftArmRig.elbow,
    carriedFlagGroup,
    carriedFlagMat,
    muzzleOffset: new THREE.Vector3(-0.15 * widthScale * scale, (0.88 + 0.58) * scale, (0.37 + gunLen * 0.92) * scale),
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

  // Bright-balanced tints so camo & Cordura textures read richly instead of crushing to black
  const armorHex =
    archetype === 'boss_juggernaut'
      ? 0x35312a
      : archetype === 'boss_valkyrie'
      ? 0x2c2e38
      : archetype === 'heavy'
      ? 0xd6cfc0
      : archetype === 'marksman'
      ? 0xcbd4d8
      : 0xd8d3c4;
  const trimHex =
    archetype === 'boss_juggernaut'
      ? 0xffa61a
      : archetype === 'boss_valkyrie'
      ? 0xff3b52
      : archetype === 'heavy'
      ? 0xe09f24
      : archetype === 'marksman'
      ? 0x38c2e0
      : 0xd94836;
  const clothHex = isBoss
    ? 0x625c54
    : archetype === 'heavy'
    ? 0xd4cebe
    : archetype === 'marksman'
    ? 0xc2ccca
    : 0xd6d4c4;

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
    hasGlowVisor: isBoss,
    operatorStyle: !isBoss,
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
    torsoGroup: rig.torsoGroup,
    headGroup: rig.headGroup,
    headMesh: rig.headMesh,
    leftLeg: rig.leftHip,
    rightLeg: rig.rightHip,
    leftKnee: rig.leftKnee,
    rightKnee: rig.rightKnee,
    leftAnkle: rig.leftAnkle,
    rightAnkle: rig.rightAnkle,
    rightShoulder: rig.rightShoulder,
    rightElbow: rig.rightElbow,
    leftShoulder: rig.leftShoulder,
    leftElbow: rig.leftElbow,
    visorMat: rig.visorMat,
    coreMat: rig.coreMat,
    gunPivot: rig.gunPivot,
    muzzleNode: rig.muzzleNode,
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
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftKnee: THREE.Object3D;
  rightKnee: THREE.Object3D;
  leftAnkle: THREE.Group;
  rightAnkle: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  gunPivot: THREE.Group;
  muzzleNode: THREE.Object3D;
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
  const suitHex = variant === 0 ? 0xeef2e8 : 0xe4edf0;
  const armorHex = variant === 0 ? 0xeeeade : 0xe2e8ea;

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
    hasGlowVisor: false,
    operatorStyle: true,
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
    torsoGroup: rig.torsoGroup,
    headGroup: rig.headGroup,
    leftLeg: rig.leftHip,
    rightLeg: rig.rightHip,
    leftKnee: rig.leftKnee,
    rightKnee: rig.rightKnee,
    leftAnkle: rig.leftAnkle,
    rightAnkle: rig.rightAnkle,
    rightShoulder: rig.rightShoulder,
    rightElbow: rig.rightElbow,
    leftShoulder: rig.leftShoulder,
    leftElbow: rig.leftElbow,
    gunPivot: rig.gunPivot,
    muzzleNode: rig.muzzleNode,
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
 * Shared helper: builds a beveled box extruded along local X (side profile in YZ plane) centered at X=0.
 */
function extrudeSideProfile(pts: Array<[number, number]>, width: number, bevel = 0.0025): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2); // Map shape (x,y) -> world (z,-y); caller specifies (-z, y)
  return geo;
}

/**
 * Shared helper: builds a realistic firearm PBR material set from TextureBundle.
 */
function makeWeaponMats(tex: TextureBundle) {
  return {
    steel: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.weaponSteelMap,
      normalMap: tex.weaponSteelNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.34,
      metalness: 0.86,
    }),
    darkSteel: new THREE.MeshStandardMaterial({
      color: 0x7b828a,
      map: tex.weaponSteelMap,
      normalMap: tex.weaponSteelNormal,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughness: 0.28,
      metalness: 0.92,
    }),
    chromeBolt: new THREE.MeshStandardMaterial({
      color: 0xbac0c8,
      normalMap: tex.weaponSteelNormal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.18,
      metalness: 0.96,
    }),
    polymer: new THREE.MeshStandardMaterial({
      color: 0xc2c8c4,
      map: tex.weaponPolymerMap,
      normalMap: tex.weaponPolymerNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.78,
      metalness: 0.08,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x1a1c1f,
      normalMap: tex.weaponPolymerNormal,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.92,
      metalness: 0.04,
    }),
    wood: new THREE.MeshStandardMaterial({
      color: 0xd9c2ab,
      map: tex.weaponWoodMap,
      normalMap: tex.weaponWoodNormal,
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughness: 0.52,
      metalness: 0.06,
    }),
    plumBakelite: new THREE.MeshStandardMaterial({
      color: 0x5c362e,
      map: tex.weaponPolymerMap,
      normalMap: tex.weaponPolymerNormal,
      normalScale: new THREE.Vector2(0.36, 0.36),
      roughness: 0.52,
      metalness: 0.14,
    }),
    fdeTan: new THREE.MeshStandardMaterial({
      color: 0x806d50,
      map: tex.weaponPolymerMap,
      normalMap: tex.weaponPolymerNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.76,
      metalness: 0.08,
    }),
    olive: new THREE.MeshStandardMaterial({
      color: 0x4b5740,
      map: tex.weaponSteelMap,
      normalMap: tex.weaponSteelNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.54,
      metalness: 0.28,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xd9a846,
      normalMap: tex.weaponSteelNormal,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughness: 0.24,
      metalness: 0.92,
    }),
    opticGlass: new THREE.MeshPhysicalMaterial({
      color: 0x52b6d8,
      transparent: true,
      opacity: 0.26,
      roughness: 0.06,
      metalness: 0.2,
      reflectivity: 0.9,
      side: THREE.DoubleSide,
    }),
    scopeLens: new THREE.MeshPhysicalMaterial({
      color: 0x359ec4,
      transparent: true,
      opacity: 0.42,
      roughness: 0.04,
      metalness: 0.25,
      reflectivity: 0.95,
    }),
  };
}

/**
 * 1. АК-12М «КОРСАР» Realistic Tactical Assault Rifle
 * Beveled stamped receiver, ribbed dust cover, exposed brushed steel bolt carrier,
 * full-length Picatinny rail, vented Zenitco M-LOK handguard with PEQ laser & tan rail panels,
 * slotted compensator brake, curved ribbed bakelite-plum mag, collapsible stock, and EXPS3 holo sight.
 */
export function buildRifleViewmodel(tex: TextureBundle): WeaponViewmodel {
  const group = new THREE.Group();
  const m = makeWeaponMats(tex);

  // Beveled stamped AK-12 lower receiver profile (x=-z, y=y)
  const recGeo = extrudeSideProfile(
    [
      [-0.145, -0.042],
      [0.245, -0.042],
      [0.252, -0.018],
      [0.245, 0.022],
      [-0.135, 0.024],
      [-0.148, 0.008],
    ],
    0.056,
    0.003
  );
  const receiver = new THREE.Mesh(recGeo, m.steel);
  group.add(receiver);

  // Reinforced front trunnion block & rear hinge block
  const trunnion = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.066, 0.066), m.darkSteel);
  trunnion.position.set(0, -0.002, -0.22);
  const rearBlock = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.064, 0.048), m.darkSteel);
  rearBlock.position.set(0, -0.006, 0.125);
  group.add(trunnion, rearBlock);

  // Ribbed curved stamped dust cover
  const dustCover = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.032, 0.355, 16, 1, false, 0, Math.PI), m.steel);
  dustCover.rotation.z = Math.PI / 2;
  dustCover.rotation.y = Math.PI / 2;
  dustCover.position.set(0, 0.021, -0.058);
  group.add(dustCover);
  for (let r = 0; r < 5; r++) {
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.0332, 0.0332, 0.008, 16, 1, false, 0, Math.PI), m.darkSteel);
    rib.rotation.z = Math.PI / 2;
    rib.rotation.y = Math.PI / 2;
    rib.position.set(0, 0.021, 0.04 - r * 0.052);
    group.add(rib);
  }

  // Ejection port recess + reciprocating brushed steel bolt carrier (`boltMesh` rest z = -0.09)
  const portShadow = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.026, 0.115), m.rubber);
  portShadow.position.set(0.028, 0.015, -0.105);
  group.add(portShadow);
  const boltMesh = new THREE.Group();
  boltMesh.position.set(0.031, 0.016, -0.09);
  const carrierBody = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.11), m.chromeBolt);
  const chStem = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.026, 8), m.chromeBolt);
  chStem.rotation.z = Math.PI / 2;
  chStem.position.set(0.014, 0, 0.015);
  const chKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.007, 0.018, 10), m.darkSteel);
  chKnob.rotation.z = Math.PI / 2;
  chKnob.position.set(0.028, 0, 0.015);
  boltMesh.add(carrierBody, chStem, chKnob);
  group.add(boltMesh);

  // Side rivets, trigger/hammer pins, AK-12 ambidextrous safety selector & mag release
  for (const [ry, rz] of [[0.004, -0.20], [-0.016, -0.195], [0.006, -0.24], [-0.016, 0.095], [0.005, 0.11]]) {
    for (const s of [-1, 1]) {
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.0038, 8, 8), m.darkSteel);
      rivet.position.set(s * 0.031, ry, rz);
      group.add(rivet);
    }
  }
  const selector = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.013, 0.115), m.darkSteel);
  selector.position.set(0.033, -0.002, 0.008);
  selector.rotation.x = -0.18;
  const selTab = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.01, 0.018), m.darkSteel);
  selTab.position.set(0.038, -0.012, -0.035);
  const magRelease = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.028, 0.012), m.darkSteel);
  magRelease.position.set(0, -0.056, -0.068);
  magRelease.rotation.x = 0.25;
  group.add(selector, selTab, magRelease);

  // Full-length machined top Picatinny rail + 22 cross-slots
  const railBase = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.011, 0.56), m.darkSteel);
  railBase.position.set(0, 0.052, -0.175);
  group.add(railBase);
  for (let i = 0; i < 22; i++) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.029, 0.007, 0.011), m.steel);
    tooth.position.set(0, 0.059, 0.095 - i * 0.0248);
    group.add(tooth);
  }

  // Hinged rear peep sight behind optic rail
  const rearSightBase = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.016, 0.026), m.darkSteel);
  rearSightBase.position.set(0, 0.064, 0.088);
  const rearDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.034, 10), m.darkSteel);
  rearDrum.rotation.z = Math.PI / 2;
  rearDrum.position.set(0, 0.066, 0.088);
  group.add(rearSightBase, rearDrum);

  // Chamfered Zenitco-style vented polymer/aluminum handguard
  const hgGeo = extrudeSideProfile(
    [
      [0.245, -0.030],
      [0.495, -0.026],
      [0.505, -0.008],
      [0.498, 0.034],
      [0.245, 0.038],
    ],
    0.054,
    0.004
  );
  const handguard = new THREE.Mesh(hgGeo, m.polymer);
  group.add(handguard);

  // Cooling vent slots + FDE tan M-LOK rail panels + lower Picatinny rail
  for (let v = 0; v < 5; v++) {
    const zPos = -0.285 - v * 0.042;
    const slotTop = new THREE.Mesh(new THREE.BoxGeometry(0.061, 0.012, 0.022), m.rubber);
    slotTop.position.set(0, 0.024, zPos);
    const slotBot = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.009, 0.022), m.rubber);
    slotBot.position.set(0, -0.016, zPos);
    group.add(slotTop, slotBot);
  }
  for (const s of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.026, 0.165), m.fdeTan);
    panel.position.set(s * 0.031, 0.002, -0.355);
    group.add(panel);
    for (let r = 0; r < 6; r++) {
      const groove = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.028, 0.005), m.rubber);
      groove.position.set(s * 0.032, 0.002, -0.295 - r * 0.024);
      group.add(groove);
    }
  }
  const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.008, 0.22), m.darkSteel);
  botRail.position.set(0, -0.034, -0.36);
  group.add(botRail);

  // Side tactical PEQ-15 laser illuminator box
  const peqBody = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.088), m.fdeTan);
  peqBody.position.set(0.044, 0.018, -0.42);
  const peqCap = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 10), m.darkSteel);
  peqCap.rotation.x = Math.PI / 2;
  peqCap.position.set(0.044, 0.018, -0.466);
  const peqLens = new THREE.Mesh(new THREE.CircleGeometry(0.0045, 10), new THREE.MeshBasicMaterial({ color: 0x3ef085 }));
  peqLens.position.set(0.044, 0.018, -0.471);
  peqLens.rotation.y = Math.PI;
  group.add(peqBody, peqCap, peqLens);

  // Heavy chrome-lined barrel, gas tube, 90° gas block, hooded front sight, cleaning rod & slotted AK-12 compensator
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0145, 0.24, 16), m.darkSteel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.014, -0.58);
  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.26, 12), m.steel);
  gasTube.rotation.x = Math.PI / 2;
  gasTube.position.set(0, 0.038, -0.42);
  const gasBlock = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.056, 0.044), m.steel);
  gasBlock.position.set(0, 0.028, -0.54);
  const cleanRod = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.34, 8), m.darkSteel);
  cleanRod.rotation.x = Math.PI / 2;
  cleanRod.position.set(0, -0.012, -0.49);
  group.add(barrel, gasTube, gasBlock, cleanRod);

  // Hooded AK front sight assembly
  const fsL = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.038, 0.018), m.steel);
  fsL.position.set(-0.012, 0.072, -0.54);
  const fsR = fsL.clone();
  fsR.position.x = 0.012;
  const fsHood = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.018, 12, 1, true, -Math.PI * 0.4, Math.PI * 0.8), m.steel);
  fsHood.rotation.x = Math.PI / 2;
  fsHood.position.set(0, 0.081, -0.54);
  const fsPost = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.0024, 0.028, 8), m.darkSteel);
  fsPost.position.set(0, 0.070, -0.54);
  group.add(fsL, fsR, fsHood, fsPost);

  // Multi-port slotted AK-12 muzzle brake/compensator
  const brakeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0155, 0.082, 16), m.steel);
  brakeBase.rotation.x = Math.PI / 2;
  brakeBase.position.set(0, 0.014, -0.715);
  const brakeBore = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.014, 12), m.rubber);
  brakeBore.rotation.x = Math.PI / 2;
  brakeBore.position.set(0, 0.014, -0.752);
  const brakeSlot1 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.010, 0.018), m.rubber);
  brakeSlot1.position.set(0, 0.014, -0.708);
  const brakeSlot2 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.010, 0.018), m.rubber);
  brakeSlot2.position.set(0, 0.014, -0.734);
  group.add(brakeBase, brakeBore, brakeSlot1, brakeSlot2);

  // Authentic curved ribbed 30-rd plum-bakelite AK-12 magazine (`magMesh` rest y = -0.105)
  const magMesh = new THREE.Group();
  magMesh.position.set(0, -0.105, -0.15);
  const magProfile = extrudeSideProfile(
    [
      [-0.032, 0.082],
      [0.034, 0.082],
      [0.056, 0.01],
      [0.095, -0.088],
      [0.032, -0.102],
      [-0.008, -0.008],
    ],
    0.031,
    0.004
  );
  const magBody = new THREE.Mesh(magProfile, m.plumBakelite);
  const magFloor = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.010, 0.072), m.darkSteel);
  magFloor.position.set(0, -0.096, -0.062);
  magFloor.rotation.x = 0.24;
  magMesh.add(magBody, magFloor);
  for (let r = 0; r < 5; r++) {
    const t = r / 4;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.039, 0.006, 0.068), m.plumBakelite);
    rib.position.set(0, 0.052 - t * 0.125, -0.005 - t * 0.044);
    rib.rotation.x = 0.14 + t * 0.3;
    magMesh.add(rib);
  }
  const magWin = new THREE.Mesh(new THREE.BoxGeometry(0.0395, 0.038, 0.010), m.brass);
  magWin.position.set(0, -0.012, -0.025);
  magWin.rotation.x = 0.26;
  magMesh.add(magWin);
  group.add(magMesh);

  // Ergonomic contoured pistol grip + angled tactical foregrip
  const gripGeo = extrudeSideProfile(
    [
      [-0.088, 0.066],
      [-0.035, 0.066],
      [-0.068, -0.062],
      [-0.118, -0.066],
    ],
    0.031,
    0.005
  );
  const grip = new THREE.Mesh(gripGeo, m.polymer);
  grip.position.set(0, -0.092, 0.01);
  const gripCap = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.01, 0.052), m.darkSteel);
  gripCap.position.set(0, -0.158, 0.102);
  gripCap.rotation.x = 0.1;
  group.add(grip, gripCap);

  const foregrip = new THREE.Mesh(extrudeSideProfile([[-0.032, 0.022], [0.028, 0.022], [0.042, -0.035], [-0.012, -0.052]], 0.028, 0.004), m.fdeTan);
  foregrip.position.set(0, -0.048, -0.355);
  group.add(foregrip);

  // Folding collapsible AK-12 telescoping stock with buffer tube, cheek riser & rubber buttpad
  const stockTube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.21, 12), m.darkSteel);
  stockTube.rotation.x = Math.PI / 2;
  stockTube.position.set(0, -0.002, 0.235);
  const stockBody = new THREE.Mesh(extrudeSideProfile([[-0.18, 0.014], [-0.34, 0.012], [-0.345, -0.098], [-0.26, -0.095], [-0.18, -0.025]], 0.036, 0.004), m.polymer);
  const buttPad = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.118, 0.018), m.rubber);
  buttPad.position.set(0, -0.044, 0.348);
  const cheekRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.125, 12, 1, false, 0, Math.PI), m.rubber);
  cheekRiser.rotation.z = Math.PI / 2;
  cheekRiser.rotation.y = Math.PI / 2;
  cheekRiser.position.set(0, 0.008, 0.27);
  group.add(stockTube, stockBody, buttPad, cheekRiser);

  // EXPS3-style holographic optic (aligned at y = 0.088) with blue AR glass & crisp EOTech reticle!
  const sightFrame = new THREE.Group();
  sightFrame.position.set(0, 0.088, -0.012);
  group.add(sightFrame);
  const sBase = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.014, 0.096), m.darkSteel);
  sBase.position.y = -0.024;
  const sHoodL = new THREE.Mesh(new THREE.BoxGeometry(0.0065, 0.044, 0.068), m.steel);
  sHoodL.position.x = -0.024;
  const sHoodR = sHoodL.clone();
  sHoodR.position.x = 0.024;
  const sHoodT = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.006, 0.068), m.steel);
  sHoodT.position.y = 0.021;
  const sBattery = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.042, 12), m.darkSteel);
  sBattery.rotation.z = Math.PI / 2;
  sBattery.position.set(0, -0.014, -0.054);
  const sWindage = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.008, 10), m.brass);
  sWindage.rotation.z = Math.PI / 2;
  sWindage.position.set(0.03, -0.008, -0.01);
  const sQdLever = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.032), m.darkSteel);
  sQdLever.position.set(-0.028, -0.024, 0.004);
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.041, 0.036), m.opticGlass);
  const reticle = new THREE.Mesh(
    new THREE.PlaneGeometry(0.032, 0.032),
    new THREE.MeshBasicMaterial({ map: tex.weaponHoloReticleMap, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  );
  reticle.position.z = 0.002;
  sightFrame.add(sBase, sHoodL, sHoodR, sHoodT, sBattery, sWindage, sQdLever, lens, reticle);

  // Trigger guard & curved trigger shoe
  const tGuardB = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.0055, 0.066), m.darkSteel);
  tGuardB.position.set(0, -0.072, 0.014);
  const tGuardF = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.032, 0.0055), m.darkSteel);
  tGuardF.position.set(0, -0.056, -0.018);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.0055, 0.024, 0.008), m.chromeBolt);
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

  const muzzleFlash = makeMuzzleFlash(tex, 0.38, 0, 0.014, -0.8);
  group.add(muzzleFlash);
  const muzzleLight = new THREE.PointLight(0xffb558, 0, 9, 2);
  muzzleLight.position.set(0, 0.04, -0.74);
  group.add(muzzleLight);

  return { group, muzzleFlash, magMesh, boltMesh, ...arms, muzzleLight, magRestY: -0.105 };
}

/**
 * 2. КС-23 «МОЛОТ» Realistic Heavy 23mm Tactical Pump Shotgun
 * Beveled blued steel receiver with recessed brushed chrome bolt, heavy fluted barrel + heat shield,
 * carved Russian laminated birch/walnut pump forend with dual action bars, curved wood stock + recoil pad,
 * 4-round crimson side-saddle shells with brass rims, and fiber-optic ghost-ring sights.
 */
export function buildShotgunViewmodel(tex: TextureBundle): WeaponViewmodel {
  const group = new THREE.Group();
  const m = makeWeaponMats(tex);
  const shellRedMat = new THREE.MeshStandardMaterial({ color: 0xa82018, roughness: 0.36, metalness: 0.1 });

  // Beveled blued steel receiver
  const recGeo = extrudeSideProfile(
    [
      [-0.125, -0.045],
      [0.20, -0.045],
      [0.208, 0.018],
      [0.185, 0.046],
      [-0.115, 0.046],
      [-0.128, 0.016],
    ],
    0.068,
    0.005
  );
  const receiver = new THREE.Mesh(recGeo, m.steel);
  group.add(receiver);

  // Recessed ejection port with gleaming chrome bolt & cross pins
  const port = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.032, 0.115), m.rubber);
  port.position.set(0.036, 0.012, -0.045);
  const boltSlide = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.026, 0.088), m.chromeBolt);
  boltSlide.position.set(0.038, 0.012, -0.052);
  group.add(port, boltSlide);
  for (const pz of [-0.01, 0.065]) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.078, 8), m.darkSteel);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0, -0.018, pz);
    group.add(pin);
  }

  // Heavy thick-walled 23mm barrel + recessed muzzle bore + ventilated top heat shield
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.0255, 0.56, 20), m.darkSteel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.024, -0.45);
  const muzzleCrown = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0045, 8, 18), m.steel);
  muzzleCrown.position.set(0, 0.024, -0.728);
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 14), m.rubber);
  bore.rotation.x = Math.PI / 2;
  bore.position.set(0, 0.024, -0.722);
  group.add(barrel, muzzleCrown, bore);

  // Lower tubular steel magazine + knurled end cap + barrel clamp
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.0185, 0.0185, 0.48, 16), m.steel);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, -0.022, -0.41);
  const tubeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.032, 16), m.darkSteel);
  tubeCap.rotation.x = Math.PI / 2;
  tubeCap.position.set(0, -0.022, -0.655);
  const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.082, 0.024), m.darkSteel);
  clamp.position.set(0, 0.002, -0.625);
  const slingRing = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0025, 6, 12), m.steel);
  slingRing.position.set(0, -0.048, -0.625);
  group.add(tube, tubeCap, clamp, slingRing);

  // Perforated barrel heat shield ribs
  const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.0275, 0.0285, 0.34, 16, 1, true, -Math.PI * 0.42, Math.PI * 0.84), m.steel);
  shield.rotation.x = Math.PI / 2;
  shield.position.set(0, 0.024, -0.37);
  group.add(shield);
  for (let i = 0; i < 6; i++) {
    const hole = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.006, 0.022), m.rubber);
    hole.position.set(0, 0.047, -0.25 - i * 0.046);
    group.add(hole);
  }

  // Carved Russian laminated wood pump forend (`pumpMesh` rest z = -0.34) with ribbed grip grooves + twin steel action bars
  const pumpMesh = new THREE.Group();
  pumpMesh.position.set(0, -0.025, -0.34);
  const pumpBody = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.215, 16), m.wood);
  pumpBody.rotation.x = Math.PI / 2;
  const pumpTrimF = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.035, 0.018, 16), m.darkSteel);
  pumpTrimF.rotation.x = Math.PI / 2;
  pumpTrimF.position.z = -0.105;
  pumpMesh.add(pumpBody, pumpTrimF);
  for (let g = 0; g < 6; g++) {
    const groove = new THREE.Mesh(new THREE.TorusGeometry(0.0345, 0.0032, 6, 16), m.wood);
    groove.position.z = -0.075 + g * 0.03;
    pumpMesh.add(groove);
  }
  for (const s of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.01, 0.24), m.chromeBolt);
    bar.position.set(s * 0.026, 0.008, 0.14);
    pumpMesh.add(bar);
  }
  group.add(pumpMesh);

  // Authentic curved Russian wood buttstock + ribbed black rubber recoil pad
  const stockGeo = extrudeSideProfile(
    [
      [-0.12, 0.02],
      [-0.185, -0.012],
      [-0.415, -0.032],
      [-0.425, -0.152],
      [-0.21, -0.105],
      [-0.135, -0.058],
    ],
    0.046,
    0.006
  );
  const stock = new THREE.Mesh(stockGeo, m.wood);
  const recoilPad = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.126, 0.028), m.rubber);
  recoilPad.position.set(0, -0.092, 0.428);
  recoilPad.rotation.x = 0.08;
  group.add(stock, recoilPad);

  // Ghost-ring rear sight with protective ears & luminous fiber-optic front bead (aligned at y = 0.058)
  const rearBase = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.01, 0.028), m.darkSteel);
  rearBase.position.set(0, 0.049, -0.05);
  const rearRing = new THREE.Mesh(new THREE.TorusGeometry(0.0105, 0.0026, 8, 20), m.darkSteel);
  rearRing.position.set(0, 0.058, -0.05);
  const rearEarL = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.022, 0.018), m.darkSteel);
  rearEarL.position.set(-0.015, 0.058, -0.05);
  const rearEarR = rearEarL.clone();
  rearEarR.position.x = 0.015;
  const beadBase = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.026), m.darkSteel);
  beadBase.position.set(0, 0.049, -0.68);
  const bead = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.018, 10), new THREE.MeshBasicMaterial({ color: 0x62ff8a }));
  bead.rotation.x = Math.PI / 2;
  bead.position.set(0, 0.058, -0.68);
  group.add(rearBase, rearRing, rearEarL, rearEarR, beadBase, bead);

  // Side-saddle carrier with 4 realistic crimson 23mm shells & brass rims (`magMesh` rest y = 0)
  const magMesh = new THREE.Group();
  const saddlePlate = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.048, 0.148), m.rubber);
  saddlePlate.position.set(-0.042, 0.002, -0.055);
  magMesh.add(saddlePlate);
  for (let i = 0; i < 4; i++) {
    const z = 0.002 - i * 0.036;
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.058, 12), shellRedMat);
    shell.position.set(-0.050, 0.006, z);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.018, 12), m.brass);
    rim.position.set(-0.050, -0.022, z);
    magMesh.add(shell, rim);
  }
  group.add(magMesh);

  // Trigger guard & trigger
  const tGuardB = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.006, 0.066), m.darkSteel);
  tGuardB.position.set(0, -0.066, 0.055);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.024, 0.008), m.chromeBolt);
  trigger.position.set(0, -0.050, 0.056);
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
 * 3. СВ-98 «ПРИЗРАК» Realistic Long-Range Bolt-Action Sniper Rifle
 * Contoured olive SV-98 chassis with thumbhole stock & adjustable cheekpiece, jewelled bolt + pear knob,
 * heavy fluted barrel + baffled suppressor, folded Harris bipod, and 1P69 scope with knurled turrets & emerald AR glass.
 */
export function buildSniperViewmodel(tex: TextureBundle): WeaponViewmodel {
  const group = new THREE.Group();
  const m = makeWeaponMats(tex);

  // Contoured olive-drab SV-98 chassis profile (extruded with bevels!)
  const chassisGeo = extrudeSideProfile(
    [
      [-0.145, -0.042],
      [0.375, -0.036],
      [0.40, -0.012],
      [0.388, 0.022],
      [-0.135, 0.022],
    ],
    0.054,
    0.004
  );
  const chassis = new THREE.Mesh(chassisGeo, m.olive);
  group.add(chassis);

  // Cylindrical milled steel receiver action + top Picatinny scope base
  const action = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.25, 16), m.steel);
  action.rotation.x = Math.PI / 2;
  action.position.set(0, 0.024, -0.06);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.011, 0.26), m.darkSteel);
  rail.position.set(0, 0.052, -0.065);
  group.add(action, rail);

  // Buttstock with cheek riser & adjustable rubber recoil pad
  const stockBody = new THREE.Mesh(extrudeSideProfile([[-0.135, 0.018], [-0.39, 0.008], [-0.395, -0.118], [-0.26, -0.112], [-0.145, -0.048]], 0.044, 0.005), m.olive);
  const cheekPad = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.14, 14, 1, false, 0, Math.PI), m.rubber);
  cheekPad.rotation.z = Math.PI / 2;
  cheekPad.rotation.y = Math.PI / 2;
  cheekPad.position.set(0, 0.016, 0.27);
  const buttPlate = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.132, 0.024), m.rubber);
  buttPlate.position.set(0, -0.055, 0.402);
  group.add(stockBody, cheekPad, buttPlate);

  // Heavy fluted precision barrel + thread collar + baffled multi-ring tactical suppressor
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.017, 0.50, 16), m.darkSteel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.024, -0.51);
  group.add(barrel);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const flute = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.34), m.steel);
    flute.position.set(Math.cos(a) * 0.014, 0.024 + Math.sin(a) * 0.014, -0.51);
    group.add(flute);
  }
  const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.0225, 0.23, 18), m.steel);
  supp.rotation.x = Math.PI / 2;
  supp.position.set(0, 0.024, -0.845);
  group.add(supp);
  for (let r = 0; r < 6; r++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0022, 6, 18), m.darkSteel);
    ring.position.set(0, 0.024, -0.755 - r * 0.036);
    group.add(ring);
  }

  // Folded Harris-style bipod beneath forend
  const bpMount = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.018, 0.044), m.darkSteel);
  bpMount.position.set(0, -0.042, -0.35);
  group.add(bpMount);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0065, 0.20, 8), m.darkSteel);
    leg.rotation.x = Math.PI / 2;
    leg.position.set(s * 0.028, -0.048, -0.45);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.016, 8), m.rubber);
    foot.rotation.x = Math.PI / 2;
    foot.position.set(s * 0.028, -0.048, -0.555);
    group.add(leg, foot);
  }

  // Precision 1P69 tactical sniper scope: dual ring mounts, stepped tube, objective bell, knurled turrets, emerald AR glass
  for (const mz of [-0.01, -0.14]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.024, 16), m.darkSteel);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.095, mz);
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.044, 0.024), m.darkSteel);
    stem.position.set(0, 0.068, mz);
    group.add(ring, stem);
  }
  const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.25, 18), m.darkSteel);
  scope.rotation.x = Math.PI / 2;
  scope.position.set(0, 0.095, -0.075);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.021, 0.095, 20), m.darkSteel);
  bell.rotation.x = Math.PI / 2;
  bell.position.set(0, 0.095, -0.245);
  const ocular = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.021, 0.062, 18), m.steel);
  ocular.rotation.x = Math.PI / 2;
  ocular.position.set(0, 0.095, 0.055);
  const elevTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.026, 16), m.steel);
  elevTurret.position.set(0, 0.123, -0.075);
  const windTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.024, 16), m.steel);
  windTurret.rotation.z = Math.PI / 2;
  windTurret.position.set(0.026, 0.095, -0.075);
  const turretBand = new THREE.Mesh(new THREE.TorusGeometry(0.0155, 0.0018, 6, 16), m.chromeBolt);
  turretBand.rotation.x = Math.PI / 2;
  turretBand.position.set(0, 0.118, -0.075);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.021, 20), m.scopeLens);
  glass.position.set(0, 0.095, 0.087);
  group.add(scope, bell, ocular, elevTurret, windTurret, turretBand, glass);

  // 10-round ribbed steel magazine (`magMesh` rest y = -0.085)
  const magMesh = new THREE.Group();
  magMesh.position.set(0, -0.085, -0.14);
  const magBody = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.105, 0.078), m.darkSteel);
  const magBase = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, 0.084), m.rubber);
  magBase.position.y = -0.054;
  magMesh.add(magBody, magBase);
  for (const s of [-1, 1]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.088, 0.012), m.steel);
    rib.position.set(s * 0.019, 0.002, 0.0);
    magMesh.add(rib);
  }
  group.add(magMesh);

  // Jewelled brushed steel bolt (`boltMesh` rest z = 0.02) + oversized pear-shaped knob
  const boltMesh = new THREE.Group();
  boltMesh.position.set(0.046, 0.026, 0.02);
  const boltShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.056, 10), m.chromeBolt);
  boltShaft.rotation.z = Math.PI / 2;
  const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 12), m.darkSteel);
  boltKnob.scale.set(1.25, 0.92, 0.92);
  boltKnob.position.set(0.034, -0.004, 0);
  boltMesh.add(boltShaft, boltKnob);
  group.add(boltMesh);

  // Ergonomic grip, trigger guard & trigger
  const grip = new THREE.Mesh(extrudeSideProfile([[-0.068, 0.04], [-0.018, 0.04], [-0.052, -0.072], [-0.098, -0.072]], 0.033, 0.005), m.polymer);
  grip.position.set(0, -0.086, 0.045);
  const tGuard = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.064), m.darkSteel);
  tGuard.position.set(0, -0.064, 0.026);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.022, 0.008), m.chromeBolt);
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
 * 4. ПП-19 «ВИХРЬ» Realistic Compact Suppressed Tactical SMG
 * Beveled stamped receiver with brass trim & charging handle, ribbed helical Bizon drum magazine,
 * integral knurled suppressor, side laser unit, skeleton folding stock, and crisp micro-reflex sight.
 */
export function buildSmgViewmodel(tex: TextureBundle): WeaponViewmodel {
  const group = new THREE.Group();
  const m = makeWeaponMats(tex);

  // Beveled compact stamped steel receiver + curved dust cover
  const recGeo = extrudeSideProfile(
    [
      [-0.088, -0.028],
      [0.195, -0.028],
      [0.20, 0.016],
      [0.188, 0.044],
      [-0.082, 0.044],
      [-0.092, 0.014],
    ],
    0.052,
    0.004
  );
  const body = new THREE.Mesh(recGeo, m.steel);
  group.add(body);

  // Brushed brass tactical receiver inlay strip + charging handle
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.057, 0.009, 0.175), m.brass);
  stripe.position.set(0, 0.025, -0.068);
  const boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.026, 8), m.chromeBolt);
  boltHandle.rotation.z = Math.PI / 2;
  boltHandle.position.set(0.036, 0.018, -0.095);
  group.add(stripe, boltHandle);

  // Top compact Picatinny rail teeth
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.008, 0.22), m.darkSteel);
  rail.position.set(0, 0.050, -0.055);
  group.add(rail);
  for (let i = 0; i < 8; i++) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.005, 0.01), m.steel);
    tooth.position.set(0, 0.056, 0.03 - i * 0.024);
    group.add(tooth);
  }

  // Integral ribbed/knurled tactical suppressor
  const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.0215, 0.0215, 0.195, 18), m.darkSteel);
  supp.rotation.x = Math.PI / 2;
  supp.position.set(0, 0.014, -0.308);
  const suppCap = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 12), m.rubber);
  suppCap.rotation.x = Math.PI / 2;
  suppCap.position.set(0, 0.014, -0.402);
  group.add(supp, suppCap);
  for (let r = 0; r < 5; r++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0022, 6, 18), m.steel);
    ring.position.set(0, 0.014, -0.232 - r * 0.034);
    group.add(ring);
  }

  // Signature ribbed helical Bizon cylindrical magazine (`magMesh` rest y = -0.055)
  const magMesh = new THREE.Group();
  magMesh.position.set(0, -0.055, -0.18);
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.195, 18), m.polymer);
  cyl.rotation.x = Math.PI / 2;
  const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.016, 16), m.darkSteel);
  endCap.rotation.x = Math.PI / 2;
  endCap.position.z = -0.098;
  magMesh.add(cyl, endCap);
  for (let r = 0; r < 6; r++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.0345, 0.0026, 6, 16), m.darkSteel);
    rib.position.z = 0.07 - r * 0.028;
    magMesh.add(rib);
  }
  group.add(magMesh);

  // Skeleton side-folding triangle steel stock
  const stTop = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.21, 8), m.darkSteel);
  stTop.rotation.x = Math.PI / 2;
  stTop.position.set(0, 0.022, 0.19);
  const stBot = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.215, 8), m.darkSteel);
  stBot.rotation.x = Math.PI / 2 + 0.14;
  stBot.position.set(0, -0.008, 0.19);
  const stPad = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.088, 0.016), m.rubber);
  stPad.position.set(0, -0.006, 0.296);
  group.add(stTop, stBot, stPad);

  // Side tactical laser module with glowing green diode
  const lBox = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.056), m.darkSteel);
  lBox.position.set(0.034, 0.012, -0.155);
  const laser = new THREE.Mesh(new THREE.CircleGeometry(0.004, 10), new THREE.MeshBasicMaterial({ color: 0x45ff98 }));
  laser.position.set(0.034, 0.012, -0.184);
  laser.rotation.y = Math.PI;
  group.add(lBox, laser);

  // Compact open-hood micro-reflex sight (aligned at y = 0.072) with crisp green dot texture!
  const smgSight = new THREE.Group();
  smgSight.position.set(0, 0.072, -0.03);
  const sBase = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.011, 0.052), m.darkSteel);
  sBase.position.y = -0.019;
  const sHoodL = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.032, 0.032), m.steel);
  sHoodL.position.x = -0.0165;
  const sHoodR = sHoodL.clone();
  sHoodR.position.x = 0.0165;
  const sHoodT = new THREE.Mesh(new THREE.BoxGeometry(0.037, 0.004, 0.032), m.steel);
  sHoodT.position.y = 0.015;
  const sGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.026), m.opticGlass);
  const sDot = new THREE.Mesh(
    new THREE.PlaneGeometry(0.018, 0.018),
    new THREE.MeshBasicMaterial({ map: tex.weaponDotReticleMap, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  );
  sDot.position.z = 0.002;
  smgSight.add(sBase, sHoodL, sHoodR, sHoodT, sGlass, sDot);
  group.add(smgSight);

  const grip = new THREE.Mesh(extrudeSideProfile([[-0.068, 0.044], [-0.024, 0.044], [-0.054, -0.064], [-0.094, -0.064]], 0.03, 0.004), m.polymer);
  grip.position.set(0, -0.072, 0.01);
  const tGuard = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.056), m.darkSteel);
  tGuard.position.set(0, -0.056, -0.002);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.022, 0.007), m.chromeBolt);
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
 * 5. РПГ-7 «ГРОМ» Realistic Shoulder-Fired Anti-Tank Rocket Launcher
 * Parkerized ordnance steel tube, ribbed flared rear venturi exhaust nozzle, authentic laminated birch
 * wood heat-shield with riveted steel bands, detailed PG-7V HEAT warhead + brass fuse collar + piezo spike,
 * dual ergonomic grips + trigger housing, illuminated iron sights, and detailed PGO-7V optical sight.
 */
export function buildLauncherViewmodel(tex: TextureBundle, isPickup = false): WeaponViewmodel {
  const group = new THREE.Group();
  const m = makeWeaponMats(tex);

  // 1. Long parkerized steel main launch tube + hollow darkened muzzle bore
  const mainTube = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.66, 20), m.olive);
  mainTube.rotation.x = Math.PI / 2;
  mainTube.position.set(0, 0.016, 0.01);
  const muzzleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.036, 0.048, 20), m.darkSteel);
  muzzleCollar.rotation.x = Math.PI / 2;
  muzzleCollar.position.set(0, 0.016, -0.315);
  const muzzleRim = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.004, 8, 20), m.steel);
  muzzleRim.position.set(0, 0.016, -0.338);
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.024, 16), m.rubber);
  bore.rotation.x = Math.PI / 2;
  bore.position.set(0, 0.016, -0.335);
  group.add(mainTube, muzzleCollar, muzzleRim, bore);

  // 2. Iconic flared rear venturi exhaust nozzle cone with cooling rings
  const venturiNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.031, 0.055, 20), m.darkSteel);
  venturiNeck.rotation.x = Math.PI / 2;
  venturiNeck.position.set(0, 0.016, 0.35);
  const venturiCone = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.062, 0.185, 22), m.darkSteel);
  venturiCone.rotation.x = Math.PI / 2;
  venturiCone.position.set(0, 0.016, 0.455);
  const venturiRim = new THREE.Mesh(new THREE.TorusGeometry(0.061, 0.0065, 8, 22), m.steel);
  venturiRim.position.set(0, 0.016, 0.545);
  group.add(venturiNeck, venturiCone, venturiRim);

  // 3. Wrapped Russian laminated birch wood heat-shield sleeve + riveted steel clamping bands
  const woodShield = new THREE.Mesh(new THREE.CylinderGeometry(0.0405, 0.0405, 0.255, 20), m.wood);
  woodShield.rotation.x = Math.PI / 2;
  woodShield.position.set(0, 0.016, 0.145);
  group.add(woodShield);
  for (const cz of [0.025, 0.145, 0.265]) {
    const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.016, 20), m.darkSteel);
    clamp.rotation.x = Math.PI / 2;
    clamp.position.set(0, 0.016, cz);
    const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.018), m.chromeBolt);
    bolt.position.set(0, -0.044, cz);
    group.add(clamp, bolt);
  }
  const frontBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0355, 0.0355, 0.036, 18), m.darkSteel);
  frontBand.rotation.x = Math.PI / 2;
  frontBand.position.set(0, 0.016, -0.17);
  group.add(frontBand);

  // 4. Authentic PG-7V HEAT protruding rocket warhead (`magMesh` animates out/in on reload!)
  const magMesh = new THREE.Group();
  magMesh.position.set(0, 0.016, 0);
  const warheadProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.022, 0.01),
    new THREE.Vector2(0.027, 0.065),
    new THREE.Vector2(0.060, 0.135),
    new THREE.Vector2(0.069, 0.175),
    new THREE.Vector2(0.067, 0.215),
    new THREE.Vector2(0.044, 0.29),
    new THREE.Vector2(0.021, 0.355),
    new THREE.Vector2(0.012, 0.375),
    new THREE.Vector2(0.0, 0.375),
  ];
  const warheadGeo = new THREE.LatheGeometry(warheadProfile, 26);
  warheadGeo.rotateX(-Math.PI / 2);
  const warheadBody = new THREE.Mesh(warheadGeo, m.olive);
  warheadBody.position.set(0, 0, -0.31);
  const fuseCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.019, 0.028, 14), m.brass);
  fuseCollar.rotation.x = Math.PI / 2;
  fuseCollar.position.set(0, 0, -0.695);
  const fuseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, 0.056, 12), m.darkSteel);
  fuseCap.rotation.x = Math.PI / 2;
  fuseCap.position.set(0, 0, -0.732);
  const tipStripe = new THREE.Mesh(new THREE.TorusGeometry(0.0685, 0.0048, 6, 26), m.brass);
  tipStripe.position.set(0, 0, -0.505);
  const rearRing = new THREE.Mesh(new THREE.TorusGeometry(0.0665, 0.0036, 6, 26), m.darkSteel);
  rearRing.position.set(0, 0, -0.468);
  magMesh.add(warheadBody, fuseCollar, fuseCap, tipStripe, rearRing);
  group.add(magMesh);

  // 5. Rear firing box, hammer spur, laminated wood pistol grip & trigger guard
  const triggerBox = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.038, 0.145), m.darkSteel);
  triggerBox.position.set(0, -0.024, -0.07);
  const grip = new THREE.Mesh(extrudeSideProfile([[-0.012, 0.045], [0.036, 0.045], [0.012, -0.068], [-0.038, -0.068]], 0.029, 0.004), m.wood);
  grip.position.set(0, -0.088, -0.02);
  const tGuard = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.062), m.darkSteel);
  tGuard.position.set(0, -0.072, -0.075);
  const tGuardF = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.006), m.darkSteel);
  tGuardF.position.set(0, -0.056, -0.105);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.022, 0.008), m.chromeBolt);
  trigger.position.set(0, -0.054, -0.072);
  trigger.rotation.x = 0.3;
  group.add(triggerBox, grip, tGuard, tGuardF, trigger);

  // Forward ribbed rubber vertical grip
  const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.0185, 0.0205, 0.108, 14), m.rubber);
  foregrip.position.set(0, -0.066, -0.235);
  foregrip.rotation.x = -0.1;
  const fgMount = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.024, 0.044), m.darkSteel);
  fgMount.position.set(0, -0.022, -0.235);
  group.add(foregrip, fgMount);

  // 6. Open rear U-notch leaf sight & illuminated front aiming post (aligned at y = 0.088)
  const frontSightBase = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.018, 0.026), m.darkSteel);
  frontSightBase.position.set(0, 0.052, -0.285);
  const frontSightLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.036, 0.008), m.darkSteel);
  frontSightLeaf.position.set(0, 0.070, -0.285);
  const frontSightTip = new THREE.Mesh(new THREE.SphereGeometry(0.0036, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff922b }));
  frontSightTip.position.set(0, 0.088, -0.285);
  const rearSightEarL = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.034, 0.018), m.darkSteel);
  rearSightEarL.position.set(-0.010, 0.076, -0.05);
  const rearSightEarR = rearSightEarL.clone();
  rearSightEarR.position.x = 0.010;
  const rearSightFloor = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.016, 0.018), m.darkSteel);
  rearSightFloor.position.set(0, 0.056, -0.05);
  group.add(frontSightBase, frontSightLeaf, frontSightTip, rearSightEarL, rearSightEarR, rearSightFloor);

  // 7. Detailed side-mounted PGO-7V optical sight with adjustment drums & rubber eye cup
  const opticBracket = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.068, 0.052), m.darkSteel);
  opticBracket.position.set(-0.044, 0.048, -0.06);
  opticBracket.rotation.z = -0.24;
  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0155, 0.168, 16), m.olive);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(-0.062, 0.084, -0.045);
  const scopeTurret = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 12), m.darkSteel);
  scopeTurret.position.set(-0.062, 0.104, -0.045);
  const eyeCup = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.016, 0.042, 16), m.rubber);
  eyeCup.rotation.x = Math.PI / 2;
  eyeCup.position.set(-0.062, 0.084, 0.054);
  const scopeLens = new THREE.Mesh(new THREE.CircleGeometry(0.0145, 16), m.scopeLens);
  scopeLens.position.set(-0.062, 0.084, -0.129);
  scopeLens.rotation.y = Math.PI;
  group.add(opticBracket, scopeTube, scopeTurret, eyeCup, scopeLens);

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
  headGroup: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightAnkle: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  suitMat: THREE.MeshStandardMaterial;
  armorMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  weaponPivot: THREE.Group;
  muzzleNode: THREE.Object3D;
  setWeaponVariant: (weaponId: WeaponId) => void;
  setFaction: (team: TeamId | null, fallbackHex?: number) => void;
  carriedFlagGroup: THREE.Group;
  carriedFlagMat: THREE.MeshStandardMaterial;
}

export function setOperatorTeamColor(rig: PlayerOperatorRig, team: TeamId | null, fallbackHex = '#44d7f5') {
  rig.setFaction(team, new THREE.Color(fallbackHex).getHex());
}

export function setOperatorCarriedFlag(rig: PlayerOperatorRig, flagTeam: TeamId | null) {
  if (!flagTeam) {
    rig.carriedFlagGroup.visible = false;
    return;
  }
  const col = flagTeam === 'alpha' ? 0x3b82f6 : 0xef4444;
  rig.carriedFlagMat.color.setHex(col);
  rig.carriedFlagMat.emissive.setHex(col);
  rig.carriedFlagGroup.visible = true;
}

/**
 * Full high-detail third-person Operator character rig sharing the exact same
 * unified anatomical rig builder as all enemies (facing -Z forward).
 */
export function buildPlayerOperatorRig(tex: TextureBundle, cls: OperatorClassDef): PlayerOperatorRig {
  const rig = buildUnifiedHumanoidRig({
    tex,
    castShadows: true,
    suitColor: 0xf4f4ec,
    armorColor: 0xeeeade,
    accentColor: new THREE.Color(cls.accent).getHex(),
    skinColor: 0xc89b7e,
    scale: 1.0,
    widthScale: 1.0,
    isBoss: false,
    hasGlowVisor: false,
    operatorStyle: true,
    weaponType: 'rifle',
    faceMinusZ: true,
  });

  return {
    root: rig.root,
    torsoGroup: rig.torsoGroup,
    headGroup: rig.headGroup,
    leftHip: rig.leftHip,
    rightHip: rig.rightHip,
    leftKnee: rig.leftKnee,
    rightKnee: rig.rightKnee,
    leftAnkle: rig.leftAnkle,
    rightAnkle: rig.rightAnkle,
    rightShoulder: rig.rightShoulder,
    rightElbow: rig.rightElbow,
    leftShoulder: rig.leftShoulder,
    leftElbow: rig.leftElbow,
    suitMat: rig.suitMat,
    armorMat: rig.armorMat,
    accentMat: rig.accentMat,
    weaponPivot: rig.gunPivot,
    muzzleNode: rig.muzzleNode,
    setWeaponVariant: rig.setWeaponVariant,
    setFaction: rig.setFaction,
    carriedFlagGroup: rig.carriedFlagGroup,
    carriedFlagMat: rig.carriedFlagMat,
  };
}

export interface RemotePlayerRig extends PlayerOperatorRig {
  bodyPivot: THREE.Group;
  headHit: THREE.Mesh;
  torsoHit: THREE.Mesh;
  legsHit: THREE.Mesh;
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
    suitColor: 0xf4f4ec,
    armorColor: 0xeeeade,
    accentColor: new THREE.Color(cls.accent).getHex(),
    skinColor: 0xc89b7e,
    scale: 1.0,
    widthScale: 1.0,
    isBoss: false,
    hasGlowVisor: false,
    operatorStyle: true,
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
  badgeSprite.position.set(0, 2.38, 0);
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
    headGroup: rig.headGroup,
    leftHip: rig.leftHip,
    rightHip: rig.rightHip,
    leftKnee: rig.leftKnee,
    rightKnee: rig.rightKnee,
    leftAnkle: rig.leftAnkle,
    rightAnkle: rig.rightAnkle,
    rightShoulder: rig.rightShoulder,
    rightElbow: rig.rightElbow,
    leftShoulder: rig.leftShoulder,
    leftElbow: rig.leftElbow,
    suitMat: rig.suitMat,
    armorMat: rig.armorMat,
    accentMat: rig.accentMat,
    weaponPivot: rig.gunPivot,
    muzzleNode: rig.muzzleNode,
    setWeaponVariant: rig.setWeaponVariant,
    setFaction: rig.setFaction,
    carriedFlagGroup: rig.carriedFlagGroup,
    carriedFlagMat: rig.carriedFlagMat,
    headHit,
    torsoHit,
    legsHit,
    hitMeshes,
    flashMaterials: [rig.armorMat, rig.suitMat, rig.accentMat],
    badgeSprite,
    updateBadge,
  };
}

/**
 * High-visibility flying RPG-7 PG-7V rocket mesh oriented nose-forward along local +Z
 * so `rocket.lookAt(x + vx, y + vy, z + vz)` aligns the warhead and exhaust flame with its true trajectory.
 */
export function buildRocketProjectileMesh(): THREE.Group {
  const g = new THREE.Group();
  const oliveMat = getSharedMat('r_olive_v2', () => new THREE.MeshStandardMaterial({ color: 0x4b5740, roughness: 0.52, metalness: 0.34 }));
  const steelMat = getSharedMat('r_steel_v2', () => new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.36, metalness: 0.78 }));
  const brassMat = getSharedMat('r_brass_v2', () => new THREE.MeshStandardMaterial({ color: 0xd9a846, roughness: 0.24, metalness: 0.92 }));
  const flameOuterMat = getSharedMat('r_flame_o', () => new THREE.MeshBasicMaterial({ color: 0xff7b1c, transparent: true, opacity: 0.92 }));
  const flameCoreMat = getSharedMat('r_flame_c', () => new THREE.MeshBasicMaterial({ color: 0xfff0a0 }));

  const shaft = new THREE.Mesh(getSharedGeo('r_shaft', () => new THREE.CylinderGeometry(0.036, 0.036, 0.44, 12).rotateX(Math.PI / 2)), steelMat);
  shaft.position.z = -0.14;
  const warheadGeo = getSharedGeo('r_wh_lathe', () => {
    const prof = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.038, 0.01),
      new THREE.Vector2(0.088, 0.14),
      new THREE.Vector2(0.092, 0.21),
      new THREE.Vector2(0.060, 0.33),
      new THREE.Vector2(0.022, 0.42),
      new THREE.Vector2(0.0, 0.42),
    ];
    const geo = new THREE.LatheGeometry(prof, 18);
    geo.rotateX(Math.PI / 2);
    return geo;
  });
  const warhead = new THREE.Mesh(warheadGeo, oliveMat);
  warhead.position.z = 0.02;
  const band = new THREE.Mesh(getSharedGeo('r_band', () => new THREE.TorusGeometry(0.091, 0.006, 6, 18)), brassMat);
  band.position.z = 0.21;
  const fuseCollar = new THREE.Mesh(getSharedGeo('r_fc', () => new THREE.CylinderGeometry(0.018, 0.024, 0.034, 10).rotateX(Math.PI / 2)), brassMat);
  fuseCollar.position.z = 0.45;
  const fuse = new THREE.Mesh(getSharedGeo('r_fuse', () => new THREE.CylinderGeometry(0.011, 0.016, 0.065, 10).rotateX(Math.PI / 2)), steelMat);
  fuse.position.z = 0.49;

  // 4 Swept stabilizer tail fins
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(getSharedGeo('r_fin', () => new THREE.BoxGeometry(0.20, 0.011, 0.14)), steelMat);
    fin.position.z = -0.29;
    fin.rotation.z = (i * Math.PI) / 4;
    g.add(fin);
  }

  // Bright multi-layer exhaust plume pointing backward (-Z)
  const flameOuter = new THREE.Mesh(getSharedGeo('r_flm_o', () => new THREE.ConeGeometry(0.10, 0.72, 12).rotateX(-Math.PI / 2)), flameOuterMat);
  flameOuter.position.z = -0.68;
  const flameCore = new THREE.Mesh(getSharedGeo('r_flm_c', () => new THREE.ConeGeometry(0.052, 0.40, 10).rotateX(-Math.PI / 2)), flameCoreMat);
  flameCore.position.z = -0.52;

  g.add(shaft, warhead, band, fuseCollar, fuse, flameOuter, flameCore);
  return g;
}

export interface CivilianVehicleRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Object3D[];
  steeringWheel: THREE.Group;
  headlightMats: THREE.MeshBasicMaterial[];
  taillightMats: THREE.MeshBasicMaterial[];
  driverEyeLocal: THREE.Vector3;
  driverSeatLocal: THREE.Vector3;
  driverScale: number;
  driverHandsGroup: THREE.Group;
  setDriverArmsVisible: (visible: boolean, steerAngle: number) => void;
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
  const isJeep = def.kind === 'jeep';
  const isPickup = def.kind === 'pickup';
  const isTruck = def.kind === 'truck';
  const bodyW = isTruck ? 2.48 : isJeep ? 2.12 : isPickup ? 2.0 : isSuv ? 1.94 : 1.78;
  const bodyL = isTruck ? 6.6 : isPickup ? 4.82 : isJeep ? 4.62 : isSuv ? 4.35 : 3.85;
  const hoodY = isTruck ? 1.56 : isJeep ? 1.24 : isPickup ? 1.12 : isSuv ? 1.05 : 0.88;
  const roofY = isTruck ? 2.52 : isJeep ? 2.02 : isPickup ? 1.84 : isSuv ? 1.78 : 1.54;

  const paintMat = getSharedMat(
    `veh_paint_${def.color}_${isTruck || isJeep ? 'matte' : 'gloss'}`,
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(def.color).multiplyScalar(0.84),
        roughness: isTruck || isJeep ? 0.56 : 0.22,
        metalness: isTruck || isJeep ? 0.34 : 0.68,
      })
  );
  const trimMat = getSharedMat('veh_trim', () => new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.62, metalness: 0.25 }));
  const chromeMat = getSharedMat('veh_chrome', () => new THREE.MeshStandardMaterial({ color: 0xcad2da, roughness: 0.16, metalness: 0.94 }));
  const interiorMat = getSharedMat('veh_interior', () => new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.88, metalness: 0.05 }));
  const leatherMat = getSharedMat('veh_leather', () => new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.58, metalness: 0.08 }));
  const tireMat = getSharedMat('veh_tire', () => new THREE.MeshStandardMaterial({ color: 0x141618, roughness: 0.94, metalness: 0.04 }));
  const glassMat = getSharedMat('veh_glass', () =>
    new THREE.MeshStandardMaterial({
      color: 0x223646,
      roughness: 0.1,
      metalness: 0.22,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  // Lower chassis floor, front/rear skid plates, and side rocker skirts
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.12, 0.22, bodyL - 0.18), trimMat);
  chassis.position.y = 0.4;
  chassis.castShadow = castShadows;
  chassis.receiveShadow = true;
  bodyPivot.add(chassis);

  const skidPlateMat = getSharedMat('veh_skid', () => new THREE.MeshStandardMaterial({ color: 0x5c646c, roughness: 0.42, metalness: 0.78 }));
  const rubberMat = getSharedMat('veh_rubber', () => new THREE.MeshStandardMaterial({ color: 0x111315, roughness: 0.9, metalness: 0.05 }));
  const amberMat = getSharedMat('veh_amber', () => new THREE.MeshBasicMaterial({ color: 0xffa020 }));
  const drlMat = getSharedMat('veh_drl', () => new THREE.MeshBasicMaterial({ color: 0xebf5ff }));
  const caliperMat = getSharedMat(
    isTruck || isJeep ? 'veh_cal_dark' : 'veh_cal_red',
    () =>
      new THREE.MeshStandardMaterial({
        color: isTruck || isJeep ? 0x2f3336 : 0xb82420,
        roughness: 0.36,
        metalness: 0.45,
      })
  );
  const screenMat = getSharedMat('veh_screen', () => new THREE.MeshBasicMaterial({ color: 0x2a76a8 }));
  const reverseMat = getSharedMat('veh_reverse', () => new THREE.MeshBasicMaterial({ color: 0xf0f4f8 }));

  // Front engine bay block + sculpted raised power-dome hood
  const frontBlock = new THREE.Mesh(new THREE.BoxGeometry(bodyW, hoodY - 0.44, 1.38), paintMat);
  frontBlock.position.set(0, 0.44 + (hoodY - 0.44) * 0.5, -bodyL * 0.5 + 0.69);
  frontBlock.castShadow = castShadows;
  frontBlock.receiveShadow = true;
  bodyPivot.add(frontBlock);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.06, 0.1, 1.34), paintMat);
  hood.position.set(0, hoodY - 0.02, -bodyL * 0.5 + 0.72);
  hood.rotation.x = 0.085;
  hood.castShadow = castShadows;
  bodyPivot.add(hood);

  // Sculpted hood crease / power bulge + hood louvers on tactical jeep/truck
  const hoodDome = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.56, 0.045, 0.96), paintMat);
  hoodDome.position.set(0, hoodY + 0.028, -bodyL * 0.5 + 0.74);
  hoodDome.rotation.x = 0.085;
  bodyPivot.add(hoodDome);
  if (isJeep || isTruck) {
    for (let lv = 0; lv < 3; lv++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.36, 0.022, 0.08), trimMat);
      vent.position.set(0, hoodY + 0.056 - lv * 0.015, -bodyL * 0.5 + 0.54 + lv * 0.16);
      vent.rotation.x = 0.085;
      bodyPivot.add(vent);
    }
  }

  // Rear trunk / cargo bay lower block + side crease trim
  const rearBlock = new THREE.Mesh(new THREE.BoxGeometry(bodyW, hoodY - 0.4, 1.08), paintMat);
  rearBlock.position.set(0, 0.44 + (hoodY - 0.4) * 0.5, bodyL * 0.5 - 0.54);
  rearBlock.castShadow = castShadows;
  rearBlock.receiveShadow = true;
  bodyPivot.add(rearBlock);

  // Side lower doors, rub-strips, running boards, chrome handles, mirrors with stalks & mudflaps
  for (const s of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.11, hoodY - 0.42, bodyL - 1.88), paintMat);
    door.position.set(s * (bodyW * 0.5 - 0.055), 0.44 + (hoodY - 0.42) * 0.5, 0.12);
    door.castShadow = castShadows;
    bodyPivot.add(door);

    // Lower body crease / protective side molding
    const molding = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.068, bodyL - 1.98), trimMat);
    molding.position.set(s * (bodyW * 0.5 + 0.008), 0.58, 0.12);
    bodyPivot.add(molding);

    // Subtle door panel seam line
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.016, hoodY - 0.48, 0.018), trimMat);
    seam.position.set(s * (bodyW * 0.5 + 0.003), 0.44 + (hoodY - 0.44) * 0.5, 0.06);
    bodyPivot.add(seam);

    // Running board / side step bar for tall SUV/Jeep/Pickup/Truck
    if (isSuv || isJeep || isPickup || isTruck) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, bodyL * 0.46), skidPlateMat);
      step.position.set(s * (bodyW * 0.5 + 0.05), 0.34, 0.08);
      bodyPivot.add(step);
    }

    // Dual recessed door handles (front + rear)
    for (const hz of [-0.08, 0.72]) {
      if (!isSuv && !isJeep && hz > 0.4) continue;
      const handleBase = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.056, 0.17), trimMat);
      handleBase.position.set(s * (bodyW * 0.5 + 0.006), hoodY - 0.16, hz);
      const handlePull = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.03, 0.13), isJeep || isTruck ? trimMat : chromeMat);
      handlePull.position.set(s * (bodyW * 0.5 + 0.022), hoodY - 0.16, hz);
      bodyPivot.add(handleBase, handlePull);
    }

    // Exterior side mirrors with mounting stalks + reflective lens
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.07), trimMat);
    stalk.position.set(s * (bodyW * 0.5 + 0.05), hoodY + 0.05, -0.58);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.135, 0.16), paintMat);
    mirror.position.set(s * (bodyW * 0.5 + 0.15), hoodY + 0.095, -0.58);
    const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.1), chromeMat);
    mirrorGlass.position.set(s * (bodyW * 0.5 + 0.15), hoodY + 0.095, -0.498);
    bodyPivot.add(stalk, mirror, mirrorGlass);

    // Fuel filler cap recess on right rear flank
    if (s === 1) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 12), trimMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(bodyW * 0.5 + 0.008, hoodY - 0.14, bodyL * 0.5 - 0.58);
      bodyPivot.add(cap);
    }
  }

  // Sculpted front & rear bumpers with skid plates, lower intake grille & exhaust tips
  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.08, 0.24, 0.28), trimMat);
  fBumper.position.set(0, 0.44, -bodyL * 0.5 - 0.04);
  const fSkid = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.56, 0.14, 0.22), skidPlateMat);
  fSkid.position.set(0, 0.34, -bodyL * 0.5 - 0.07);
  fSkid.rotation.x = 0.25;
  bodyPivot.add(fBumper, fSkid);

  const rBumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.08, 0.26, 0.26), trimMat);
  rBumper.position.set(0, 0.45, bodyL * 0.5 + 0.02);
  const rDiffuser = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.62, 0.1, 0.1), skidPlateMat);
  rDiffuser.position.set(0, 0.36, bodyL * 0.5 + 0.11);
  bodyPivot.add(rBumper, rDiffuser);

  // Chrome exhaust tailpipe(s)
  const exhaustPositions = isSuv || isPickup ? [-bodyW * 0.3, bodyW * 0.3] : [bodyW * 0.3];
  for (const ex of exhaustPositions) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.22, 12), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.33, bodyL * 0.5 + 0.09);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 10), rubberMat);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(ex, 0.33, bodyL * 0.5 + 0.195);
    bodyPivot.add(pipe, inner);
  }

  // Detailed recessed radiator grille with dark backing, perimeter frame, horizontal slats & chrome/steel emblem
  const grilleW = bodyW * 0.52;
  const grilleH = isTruck ? 0.42 : 0.24;
  const grilleY = hoodY - (isTruck ? 0.36 : 0.24);
  const grilleMat = isTruck || isJeep ? trimMat : chromeMat;
  const grilleBack = new THREE.Mesh(new THREE.BoxGeometry(grilleW, grilleH, 0.05), rubberMat);
  grilleBack.position.set(0, grilleY, -bodyL * 0.5 - 0.015);
  bodyPivot.add(grilleBack);
  // 4-piece perimeter surround frame so it never z-fights or hides the dark recessed mesh
  const gfTop = new THREE.Mesh(new THREE.BoxGeometry(grilleW + 0.08, 0.036, 0.075), grilleMat);
  gfTop.position.set(0, grilleY + grilleH * 0.5 + 0.012, -bodyL * 0.5 - 0.02);
  const gfBot = new THREE.Mesh(new THREE.BoxGeometry(grilleW + 0.08, 0.036, 0.075), grilleMat);
  gfBot.position.set(0, grilleY - grilleH * 0.5 - 0.012, -bodyL * 0.5 - 0.02);
  const gfL = new THREE.Mesh(new THREE.BoxGeometry(0.038, grilleH + 0.06, 0.075), grilleMat);
  gfL.position.set(-grilleW * 0.5 - 0.02, grilleY, -bodyL * 0.5 - 0.02);
  const gfR = new THREE.Mesh(new THREE.BoxGeometry(0.038, grilleH + 0.06, 0.075), grilleMat);
  gfR.position.set(grilleW * 0.5 + 0.02, grilleY, -bodyL * 0.5 - 0.02);
  bodyPivot.add(gfTop, gfBot, gfL, gfR);
  for (let gi = -1; gi <= 1; gi++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(grilleW - 0.02, 0.024, 0.07), grilleMat);
    slat.position.set(0, grilleY + gi * (grilleH * 0.28), -bodyL * 0.5 - 0.032);
    bodyPivot.add(slat);
  }
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 14), chromeMat);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(0, grilleY, -bodyL * 0.5 - 0.068);
  bodyPivot.add(badge);

  // Dual-projector headlights with LED DRL strips, amber turn signals & wrap-around taillights
  const headlightMats: THREE.MeshBasicMaterial[] = [];
  const taillightMats: THREE.MeshBasicMaterial[] = [];
  for (const s of [-1, 1]) {
    const hlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.07), trimMat);
    hlHousing.position.set(s * (bodyW * 0.35), hoodY - 0.22, -bodyL * 0.5 - 0.01);
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff5d8 });
    headlightMats.push(hlMat);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.06, 12), hlMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(s * (bodyW * 0.35 - 0.045), hoodY - 0.22, -bodyL * 0.5 - 0.032);
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.024, 0.05), drlMat);
    drl.position.set(s * (bodyW * 0.35), hoodY - 0.155, -bodyL * 0.5 - 0.035);
    const turnF = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.068, 0.055), amberMat);
    turnF.position.set(s * (bodyW * 0.35 + 0.125), hoodY - 0.22, -bodyL * 0.5 - 0.032);
    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10), hlMat);
    fog.rotation.x = Math.PI / 2;
    fog.position.set(s * (bodyW * 0.38), 0.44, -bodyL * 0.5 - 0.165);
    bodyPivot.add(hlHousing, hl, drl, turnF, fog);

    const tlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.19, 0.08), trimMat);
    tlHousing.position.set(s * (bodyW * 0.355), hoodY - 0.18, bodyL * 0.5 + 0.015);
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xe02820 });
    taillightMats.push(tlMat);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.06), tlMat);
    tl.position.set(s * (bodyW * 0.355), hoodY - 0.145, bodyL * 0.5 + 0.042);
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.048, 0.06), reverseMat);
    rev.position.set(s * (bodyW * 0.355 - 0.08), hoodY - 0.23, bodyL * 0.5 + 0.042);
    const turnR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.048, 0.06), amberMat);
    turnR.position.set(s * (bodyW * 0.355 + 0.08), hoodY - 0.23, bodyL * 0.5 + 0.042);
    bodyPivot.add(tlHousing, tl, rev, turnR);
  }

  // Roof panel & mathematically aligned A/B/C pillars + glass panels
  const roofL = isTruck ? 1.55 : isSuv ? 2.15 : isJeep ? 2.2 : isPickup ? 1.65 : 1.85;
  const roofZ = isTruck ? -1.45 : isSuv ? 0.42 : isJeep ? 0.38 : isPickup ? -0.22 : 0.3;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.18, 0.095, roofL), paintMat);
  roof.position.set(0, roofY, roofZ);
  roof.castShadow = castShadows;
  bodyPivot.add(roof);

  // Subtle shark-fin / whip roof radio antenna
  const antennaBase = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.12), trimMat);
  antennaBase.position.set(0, roofY + 0.065, roofZ + roofL * 0.36);
  const antennaMast = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.011, 0.38, 6), rubberMat);
  antennaMast.position.set(0, roofY + 0.25, roofZ + roofL * 0.36 + 0.06);
  antennaMast.rotation.x = 0.28;
  bodyPivot.add(antennaBase, antennaMast);

  if (isSuv) {
    // Civilian roof luggage rails + crossbars
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, roofL - 0.18, 8), chromeMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(s * (bodyW * 0.38), roofY + 0.085, roofZ);
      bodyPivot.add(rail);
    }
    for (const cz of [-0.55, 0.55]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.78, 0.032, 0.055), trimMat);
      cross.position.set(0, roofY + 0.095, roofZ + cz);
      bodyPivot.add(cross);
    }
  } else if (!isJeep && !isTruck && !isPickup) {
    // Hatchback rear spoiler lip + high-mount LED brake strip
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.24, 0.065, 0.3), paintMat);
    spoiler.position.set(0, roofY + 0.035, roofZ + roofL * 0.5 + 0.06);
    const chmsl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.022, 0.03), new THREE.MeshBasicMaterial({ color: 0xff281c }));
    chmsl.position.set(0, roofY + 0.035, roofZ + roofL * 0.5 + 0.215);
    bodyPivot.add(spoiler, chmsl);
  }

  // Exact pillar endpoints connecting hood/beltline straight to roof edges
  const zRoofF = roofZ - roofL * 0.5;
  const zRoofB = roofZ + roofL * 0.5;
  const zDashBase = zRoofF - 0.56;
  const zRearBase = Math.min(bodyL * 0.5 - 0.12, zRoofB + (isTruck ? 0.08 : 0.48));
  const cabinH = roofY - hoodY;
  const aLen = Math.hypot(zRoofF - zDashBase, cabinH) + 0.04;
  const aSlope = Math.atan2(zRoofF - zDashBase, cabinH);
  const cLen = Math.hypot(zRearBase - zRoofB, cabinH) + 0.05;
  const cSlope = -Math.atan2(zRearBase - zRoofB, cabinH);

  // Upper roof rails, pillars, windshield wipers & glass
  for (const s of [-1, 1]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, aLen, 0.09), paintMat);
    aPillar.position.set(s * (bodyW * 0.5 - 0.1), hoodY + cabinH * 0.5, (zDashBase + zRoofF) * 0.5);
    aPillar.rotation.x = aSlope;
    aPillar.castShadow = castShadows;
    bodyPivot.add(aPillar);

    if (!isTruck) {
      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.075, cabinH + 0.04, 0.11), trimMat);
      bPillar.position.set(s * (bodyW * 0.5 - 0.095), hoodY + cabinH * 0.5, roofZ - 0.08);
      bodyPivot.add(bPillar);
    }

    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, cLen, 0.2), paintMat);
    cPillar.position.set(s * (bodyW * 0.5 - 0.1), hoodY + cabinH * 0.5, (zRoofB + zRearBase) * 0.5);
    cPillar.rotation.x = cSlope;
    cPillar.castShadow = castShadows;
    bodyPivot.add(cPillar);

    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.025, cabinH - 0.02, roofL + 0.18), glassMat);
    sideGlass.position.set(s * (bodyW * 0.5 - 0.1), hoodY + cabinH * 0.5, roofZ);
    bodyPivot.add(sideGlass);

    // Dual front windshield wiper blades resting on lower cowl
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.018, 0.022), rubberMat);
    wiper.position.set(s * 0.28 - 0.1, hoodY + 0.03, zDashBase + 0.06);
    wiper.rotation.z = 0.06;
    wiper.rotation.y = 0.18;
    bodyPivot.add(wiper);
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

  // Rear tailgate panel + license plate recess + front cowl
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

  // Center infotainment screen & chrome air vents
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.14), screenMat);
  screen.position.set(0.06, hoodY + 0.06, -0.382);
  bodyPivot.add(screen);
  for (const vx of [-0.62, -0.14, 0.26, 0.62]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.02), trimMat);
    vent.position.set(vx, hoodY + 0.04, -0.385);
    bodyPivot.add(vent);
  }

  // Interior rearview mirror suspended from upper windshield
  const rvmStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 6), trimMat);
  rvmStalk.position.set(0, roofY - 0.08, zRoofF + 0.06);
  const rvmBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.065, 0.032), trimMat);
  rvmBox.position.set(0, roofY - 0.14, zRoofF + 0.08);
  bodyPivot.add(rvmStalk, rvmBox);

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

  // Contoured seats with side bolsters & headrests
  for (const sx of [-0.38, 0.38]) {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.5), interiorMat);
    cushion.position.set(sx, 0.66, 0.18);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.12), interiorMat);
    back.position.set(sx, 0.96, 0.42);
    back.rotation.x = -0.16;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.17, 0.1), leatherMat);
    headrest.position.set(sx, 1.34, 0.47);
    bodyPivot.add(cushion, back, headrest);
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

  // Articulated tactical fingerless gloved driver hands + dynamic shoulder-anchored sleeves!
  // STRICTLY hidden (visible = false) whenever there is no active 1st-person driver in this car!
  const wheelHandsGroup = new THREE.Group();
  wheelHandsGroup.visible = false;
  steeringWheel.add(wheelHandsGroup);

  const driverHandsGroup = new THREE.Group();
  driverHandsGroup.visible = false;
  bodyPivot.add(driverHandsGroup);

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

  const wristMarkers: THREE.Object3D[] = [];
  const armAnchors: THREE.Vector3[] = [];
  const armMeshes: THREE.Mesh[] = [];
  const sleeveGeo = new THREE.CylinderGeometry(0.036, 0.048, 1.0, 12);

  for (const s of [-1, 1]) {
    const hand = new THREE.Group();
    hand.position.set(s * 0.172, 0.014, 0.018);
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
    wheelHandsGroup.add(hand);

    const wrist = new THREE.Object3D();
    wrist.position.set(s * 0.175, 0.0, 0.042);
    steeringWheel.add(wrist);
    wristMarkers.push(wrist);

    armAnchors.push(new THREE.Vector3(-0.38 + s * 0.27, hoodY - 0.1, 0.24));

    const arm = new THREE.Mesh(sleeveGeo, sleeveMat);
    driverHandsGroup.add(arm);
    armMeshes.push(arm);
  }

  const _armUp = new THREE.Vector3(0, 1, 0);
  const _armEnd = new THREE.Vector3();
  const _armDir = new THREE.Vector3();
  const setDriverArmsVisible = (visible: boolean, steerAngle: number) => {
    wheelHandsGroup.visible = visible;
    driverHandsGroup.visible = visible;
    if (!visible) return;
    steeringWheel.rotation.z = steerAngle * 2.15;
    steeringWheel.updateMatrix();
    for (let i = 0; i < 2; i++) {
      _armEnd.copy(wristMarkers[i].position).applyMatrix4(steeringWheel.matrix);
      const start = armAnchors[i];
      _armDir.subVectors(_armEnd, start);
      const len = Math.max(0.08, _armDir.length());
      armMeshes[i].position.addVectors(start, _armEnd).multiplyScalar(0.5);
      armMeshes[i].scale.set(1, len, 1);
      _armDir.multiplyScalar(1 / len);
      armMeshes[i].quaternion.setFromUnitVectors(_armUp, _armDir);
    }
  };

  // Russian license plates front & rear
  const plateMat = getSharedMat('veh_plate', () => new THREE.MeshBasicMaterial({ map: tex.licensePlateMap }));
  const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.12), plateMat);
  fPlate.rotation.y = Math.PI;
  fPlate.position.set(0, 0.46, -bodyL * 0.5 - 0.186);
  const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.12), plateMat);
  rPlate.position.set(0, 0.48, bodyL * 0.5 + 0.162);
  bodyPivot.add(fPlate, rPlate);

  // 4 Multi-part rotating wheels with flared curved fender arches, brake calipers, mudflaps, 6-spoke machined alloy rims & lug nuts
  const wheels: THREE.Object3D[] = [];
  const wheelR = isTruck ? 0.52 : isJeep ? 0.46 : isPickup ? 0.42 : isSuv ? 0.4 : 0.35;
  const wheelW = isTruck ? 0.32 : isJeep ? 0.29 : 0.26;
  const wz = bodyL * 0.5 - (isTruck ? 1.0 : 0.82);
  const discMat = getSharedMat('veh_disc', () => new THREE.MeshStandardMaterial({ color: 0x4c5258, roughness: 0.34, metalness: 0.85 }));

  const makeWheelAssembly = (sx: number, sz: number, wr: number, ww: number) => {
    // Flared matte-black fender arch flare + rear mudflap attached to bodyPivot
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(wr + 0.085, 0.068, 8, 16, Math.PI),
      trimMat
    );
    arch.rotation.y = Math.PI / 2;
    arch.position.set(sx * (bodyW * 0.5 + 0.015), wr + 0.03, sz);
    bodyPivot.add(arch);

    const mudflap = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.04, 0.24, 0.035), rubberMat);
    mudflap.position.set(sx * (bodyW * 0.5 - 0.06), wr * 0.58, sz + wr + 0.12);
    bodyPivot.add(mudflap);

    const wp = new THREE.Group();
    wp.rotation.order = 'YXZ'; // Crucial: steer around Y first, then roll around wheel axle X!
    wp.position.set(sx * (bodyW * 0.5 - 0.05), wr, sz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wr, wr, ww, 20), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = castShadows;
    wp.add(tire);
    const sidewall = new THREE.Mesh(new THREE.TorusGeometry(wr * 0.82, ww * 0.18, 8, 22), tireMat);
    sidewall.rotation.y = Math.PI / 2;
    sidewall.position.x = sx * (ww * 0.42);
    wp.add(sidewall);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(wr * 0.63, wr * 0.63, ww + 0.014, 20), trimMat);
    barrel.rotation.z = Math.PI / 2;
    wp.add(barrel);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(wr * 0.47, wr * 0.47, ww + 0.022, 16), discMat);
    disc.rotation.z = Math.PI / 2;
    wp.add(disc);
    // Stationary brake caliper mounted to hub carrier (does not spin with the tire)
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, wr * 0.24, wr * 0.16), caliperMat);
    caliper.position.set(sx * (bodyW * 0.5 - 0.05) + sx * (ww * 0.46), wr + wr * 0.28, sz + wr * 0.16);
    bodyPivot.add(caliper);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(wr * 0.61, 0.022, 8, 22), isTruck || isJeep ? skidPlateMat : chromeMat);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = sx * (ww * 0.5 + 0.014);
    wp.add(lip);
    for (let sp = 0; sp < 6; sp++) {
      const a = (sp / 6) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.028, wr * 0.5, 0.044), isTruck || isJeep ? skidPlateMat : chromeMat);
      spoke.position.set(sx * (ww * 0.5 + 0.014), Math.cos(a) * wr * 0.27, Math.sin(a) * wr * 0.27);
      spoke.rotation.x = a;
      wp.add(spoke);
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.025, 6), chromeMat);
      lug.rotation.z = Math.PI / 2;
      lug.position.set(sx * (ww * 0.5 + 0.028), Math.cos(a) * wr * 0.17, Math.sin(a) * wr * 0.17);
      wp.add(lug);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(wr * 0.13, wr * 0.13, ww + 0.05, 10), chromeMat);
    hub.rotation.z = Math.PI / 2;
    wp.add(hub);
    // Merge all rotating wheel parts by material (cuts ~18 draw calls -> ~4 draw calls per wheel!)
    mergeStaticChildrenByMaterial(wp);
    group.add(wp);
    wheels.push(wp);
  };

  for (const sx of [-1, 1]) {
    for (const sz of [-wz, wz]) {
      makeWheelAssembly(sx, sz, wheelR, wheelW);
    }
  }

  // Deep grounded contact shadow underneath car
  group.add(makeContactShadow(tex.contactShadowMap, bodyW * 0.8, bodyL * 0.7, 0.78));

  // Distinct specialty bodywork accents for Jeep, Pickup, and Military Truck
  if (isJeep) {
    // Tubular front bull-bar with winch drum, tow shackles, A-pillar snorkel, roof rack & rear spare wheel
    const bullTop = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, bodyW * 0.76, 10), trimMat);
    bullTop.rotation.z = Math.PI / 2;
    bullTop.position.set(0, 0.96, -bodyL * 0.5 - 0.18);
    bodyPivot.add(bullTop);
    for (const sx of [-0.54, 0.54]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.54, 8), trimMat);
      post.position.set(sx, 0.7, -bodyL * 0.5 - 0.18);
      const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.015, 6, 10), caliperMat);
      shackle.position.set(sx * 1.15, 0.43, -bodyL * 0.5 - 0.2);
      bodyPivot.add(post, shackle);
    }
    const winch = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.34, 12), skidPlateMat);
    winch.rotation.z = Math.PI / 2;
    winch.position.set(0, 0.56, -bodyL * 0.5 - 0.16);
    bodyPivot.add(winch);

    // Right A-pillar snorkel air intake
    const snorkel = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.82, 8), trimMat);
    snorkel.position.set(bodyW * 0.5 + 0.045, hoodY + 0.42, zRoofF - 0.12);
    snorkel.rotation.x = aSlope;
    const snorkelHead = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.14), trimMat);
    snorkelHead.position.set(bodyW * 0.5 + 0.045, roofY + 0.05, zRoofF + 0.06);
    bodyPivot.add(snorkel, snorkelHead);

    // Roof tactical rack + LED lightbar + armored hatch
    const turretRing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.12, 16), trimMat);
    turretRing.position.set(0, roofY + 0.08, 0.48);
    const lightBarHousing = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.11, 0.16), trimMat);
    lightBarHousing.position.set(0, roofY + 0.1, -0.45);
    const lightBar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.065, 0.14), new THREE.MeshBasicMaterial({ color: 0xfff0c4 }));
    lightBar.position.set(0, roofY + 0.1, -0.475);
    bodyPivot.add(turretRing, lightBarHousing, lightBar);

    // Rear door-mounted spare tire
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.24, 18), tireMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, hoodY + 0.02, bodyL * 0.5 + 0.14);
    const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.26, 12), skidPlateMat);
    spareRim.rotation.x = Math.PI / 2;
    spareRim.position.set(0, hoodY + 0.02, bodyL * 0.5 + 0.145);
    bodyPivot.add(spare, spareRim);
  } else if (isPickup) {
    // Ribbed dark steel bed liner floor, side rails, bolted roll-bar with dual aux lamps & spare wheel
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.16, 0.06, 1.48), trimMat);
    bedFloor.position.set(0, hoodY + 0.03, bodyL * 0.5 - 0.88);
    bodyPivot.add(bedFloor);
    for (const s of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.86, 10), chromeMat);
      bar.position.set(s * (bodyW * 0.42), hoodY + 0.34, 0.88);
      bar.rotation.x = 0.24;
      const bedRail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.48, 8), chromeMat);
      bedRail.rotation.x = Math.PI / 2;
      bedRail.position.set(s * (bodyW * 0.44), hoodY + 0.1, bodyL * 0.5 - 0.88);
      bodyPivot.add(bar, bedRail);
    }
    const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, bodyW * 0.84, 10), chromeMat);
    crossBar.rotation.z = Math.PI / 2;
    crossBar.position.set(0, hoodY + 0.74, 0.78);
    bodyPivot.add(crossBar);
    for (const lx of [-0.36, 0.36]) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.09, 10), new THREE.MeshBasicMaterial({ color: 0xfff3c8 }));
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, hoodY + 0.84, 0.76);
      bodyPivot.add(lamp);
    }
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 16), tireMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, hoodY + 0.18, bodyL * 0.5 - 0.56);
    bodyPivot.add(spare);
  } else if (isTruck) {
    // Heavy cargo truck: ribbed arched canvas canopy (oriented front-to-back), twin exhaust stacks, side fuel tanks, marker lights, open tubular brush guard & detailed 3rd axle
    const bedDeck = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.02, 0.26, 3.65), trimMat);
    bedDeck.position.set(0, hoodY - 0.26, 1.25);
    bedDeck.castShadow = castShadows;
    bodyPivot.add(bedDeck);
    const canvasMat = new THREE.MeshStandardMaterial({ color: 0x4f5642, roughness: 0.94, metalness: 0.02 });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.08, 1.48, 3.45), canvasMat);
    canopy.position.set(0, hoodY + 0.58, 1.25);
    canopy.castShadow = castShadows;
    bodyPivot.add(canopy);
    // Rotate geometry directly so the half-cylinder runs front-to-back along Z and arches upward along +Y
    const canopyTopGeo = new THREE.CylinderGeometry((bodyW - 0.08) * 0.5, (bodyW - 0.08) * 0.5, 3.45, 16, 1, false, 0, Math.PI);
    canopyTopGeo.rotateZ(Math.PI / 2);
    canopyTopGeo.rotateY(Math.PI / 2);
    const canopyTop = new THREE.Mesh(canopyTopGeo, canvasMat);
    canopyTop.scale.set(1, 0.32, 1);
    canopyTop.position.set(0, hoodY + 1.3, 1.25);
    bodyPivot.add(canopyTop);
    // Exterior canopy support ribs
    for (let ri = 0; ri < 4; ri++) {
      const rz = -0.15 + ri * 0.94;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.02, 1.5, 0.08), trimMat);
      rib.position.set(0, hoodY + 0.58, rz);
      bodyPivot.add(rib);
    }
    // Twin vertical exhaust stacks behind cab + side cylindrical diesel tanks
    for (const s of [-1, 1]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 1.75, 10), chromeMat);
      stack.position.set(s * (bodyW * 0.48), hoodY + 0.62, -0.58);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.98, 12), trimMat);
      tank.rotation.x = Math.PI / 2;
      tank.position.set(s * (bodyW * 0.42), 0.72, -0.15);
      const roofAmber = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.08), amberMat);
      roofAmber.position.set(s * 0.58, roofY + 0.07, zRoofF + 0.1);
      bodyPivot.add(stack, tank, roofAmber);
    }
    // Open tubular steel grille brush guard (keeps recessed grille, slats & emblem visible)
    const brushW = bodyW * 0.66;
    const brushZ = -bodyL * 0.5 - 0.16;
    for (const by of [hoodY - 0.1, hoodY - 0.36, hoodY - 0.62]) {
      const hBar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, brushW, 8), trimMat);
      hBar.rotation.z = Math.PI / 2;
      hBar.position.set(0, by, brushZ);
      bodyPivot.add(hBar);
    }
    for (const bx of [-brushW * 0.48, -brushW * 0.22, brushW * 0.22, brushW * 0.48]) {
      const vBar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.56, 8), trimMat);
      vBar.position.set(bx, hoodY - 0.36, brushZ);
      bodyPivot.add(vBar);
    }
    // Detailed 3rd axle using the same multi-part wheel assembly
    for (const sx of [-1, 1]) {
      makeWheelAssembly(sx, 0.95, 0.52, 0.32);
    }
  }

  // Merge all static bodyPivot geometry by material (~100 draw calls -> ~12 per car) while preserving dynamic lights & cockpit rigs!
  mergeStaticChildrenByMaterial(bodyPivot);

  return {
    group,
    bodyPivot,
    wheels,
    steeringWheel,
    headlightMats,
    taillightMats,
    driverEyeLocal: new THREE.Vector3(-0.38, isTruck ? 2.04 : isJeep ? 1.66 : isPickup ? 1.52 : isSuv ? 1.44 : 1.24, isTruck ? -0.95 : 0.14),
    driverSeatLocal: new THREE.Vector3(-0.38, isTruck ? 0.96 : isJeep ? 0.56 : isPickup ? 0.42 : isSuv ? 0.34 : 0.36, isTruck ? -0.82 : 0.22),
    driverScale: isTruck ? 0.96 : isJeep ? 0.94 : isSuv || isPickup ? 0.91 : 0.77,
    driverHandsGroup,
    setDriverArmsVisible,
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

/**
 * Tactical two-half sector boundary line at z = 0 separating South (Alpha Blue) and North (Bravo Red).
 */
export function buildTwoHalfDivider(): THREE.Group {
  const group = new THREE.Group();

  const stripeMat = new THREE.MeshBasicMaterial({ color: 0x222629, polygonOffset: true, polygonOffsetFactor: -1 });
  const centerLine = new THREE.Mesh(new THREE.PlaneGeometry(156, 0.85), stripeMat);
  centerLine.rotation.x = -Math.PI / 2;
  centerLine.position.set(0, 0.068, 0);
  group.add(centerLine);

  const alphaMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, polygonOffset: true, polygonOffsetFactor: -2 });
  const alphaEdge = new THREE.Mesh(new THREE.PlaneGeometry(156, 0.16), alphaMat);
  alphaEdge.rotation.x = -Math.PI / 2;
  alphaEdge.position.set(0, 0.072, 0.34);
  group.add(alphaEdge);

  const bravoMat = new THREE.MeshBasicMaterial({ color: 0xef4444, polygonOffset: true, polygonOffsetFactor: -2 });
  const bravoEdge = new THREE.Mesh(new THREE.PlaneGeometry(156, 0.16), bravoMat);
  bravoEdge.rotation.x = -Math.PI / 2;
  bravoEdge.position.set(0, 0.072, -0.34);
  group.add(bravoEdge);

  const dashMat = new THREE.MeshBasicMaterial({ color: 0xebd89b, polygonOffset: true, polygonOffsetFactor: -3 });
  const dashGeo = new THREE.PlaneGeometry(2.6, 0.14);
  for (let x = -72; x <= 72; x += 6) {
    const dash = new THREE.Mesh(dashGeo, dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x, 0.074, 0);
    group.add(dash);
  }

  // Low road-shoulder boundary pylons clear of central road lanes (x = ±6.2 and ±38.5)
  const postMat = new THREE.MeshStandardMaterial({ color: 0x262a2d, roughness: 0.6, metalness: 0.45 });
  const beaconAlpha = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
  const beaconBravo = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  for (const px of [-38.5, -6.2, 6.2, 38.5]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.35, 10), postMat);
    post.position.set(px, 0.675, 0);
    group.add(post);

    const aRing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.12), beaconAlpha);
    aRing.position.set(px, 1.24, 0.08);
    group.add(aRing);

    const bRing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.12), beaconBravo);
    bRing.position.set(px, 1.24, -0.08);
    group.add(bRing);
  }

  return group;
}

export interface FlagBaseRig {
  baseGroup: THREE.Group;
  flagGroup: THREE.Group;
  bannerMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  beamMesh: THREE.Mesh;
}

/**
 * Team CTF Capture Pad + Flag Pole & Animated Banner.
 * `baseGroup` stays anchored at team base; `flagGroup` moves to dropped coords or hides when carried.
 */
export function buildFlagBaseAndFlag(team: TeamId): FlagBaseRig {
  const colorHex = team === 'alpha' ? 0x3b82f6 : 0xef4444;

  const baseGroup = new THREE.Group();
  const padMat = new THREE.MeshStandardMaterial({ color: 0x262b30, roughness: 0.72, metalness: 0.22 });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.12, 24), padMat);
  pad.position.y = 0.06;
  baseGroup.add(pad);

  const ringMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.38, 1.65, 28), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.075;
  baseGroup.add(ring);

  const flagGroup = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd0d6dc, roughness: 0.28, metalness: 0.84 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 3.05, 10), poleMat);
  pole.position.y = 1.52;
  flagGroup.add(pole);

  const flagMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.35,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const bannerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.76, 1.32), flagMat);
  bannerMesh.position.set(0, 2.58, 0.66);
  flagGroup.add(bannerMesh);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), flagMat);
  finial.position.y = 3.08;
  flagGroup.add(finial);

  const beamMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.58, 5.2, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  beamMesh.position.y = 2.6;
  flagGroup.add(beamMesh);

  return { baseGroup, flagGroup, bannerMesh, ringMat, beamMesh };
}

export interface ControlPointRig {
  group: THREE.Group;
  bannerMesh: THREE.Mesh;
  bannerMat: THREE.MeshStandardMaterial;
  ringMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
  updateVisual: (owner: TeamId | null, progress: number, contested: boolean, timeSec: number) => void;
}

/**
 * Physical capture-point tower / flagpole / tactical beacon ring for Domination ("Захват точек").
 * Easily legible from 200+ meters away across the 417 867 m² battlefield!
 */
export function buildControlPointRig(label: string, radius: number, initialOwner: TeamId | null): ControlPointRig {
  const group = new THREE.Group();

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x6c6e68, roughness: 0.92, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.35, metalness: 0.8 });

  // Ground bunker plinth pad
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.4, 0.34, 24), concreteMat);
  plinth.position.y = 0.17;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Tall steel flagpole mast visible across valleys and hills
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 12.5, 10), steelMat);
  mast.position.y = 6.25;
  group.add(mast);

  // Circular letter plaque floating near top of mast ("A" .. "E")
  const badgeC = document.createElement('canvas');
  badgeC.width = 128;
  badgeC.height = 128;
  const ctx = badgeC.getContext('2d')!;
  ctx.fillStyle = 'rgba(14,18,22,0.92)';
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f0ebe0';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.fillStyle = '#f5f0e6';
  ctx.font = 'bold 74px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 68);
  const badgeTex = new THREE.CanvasTexture(badgeC);
  badgeTex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthWrite: false }));
  sprite.position.set(0, 14.2, 0);
  sprite.scale.set(4.2, 4.2, 1);
  group.add(sprite);

  const colorFor = (owner: TeamId | null) =>
    owner === 'alpha' ? 0x3b82f6 : owner === 'bravo' ? 0xef4444 : 0xe5c158;

  const initCol = colorFor(initialOwner);
  const bannerMat = new THREE.MeshStandardMaterial({
    color: initCol,
    emissive: initCol,
    emissiveIntensity: 0.45,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const bannerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.9, 3.6), bannerMat);
  bannerMesh.position.set(0, initialOwner ? 10.6 : 4.2, 1.85);
  group.add(bannerMesh);

  // Outer ground capture boundary ring
  const ringMat = new THREE.MeshBasicMaterial({
    color: initCol,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.55, radius, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.09;
  group.add(ring);

  // Tall translucent light beam column for instant long-distance tactical reading
  const beamMat = new THREE.MeshBasicMaterial({
    color: initCol,
    transparent: true,
    opacity: 0.11,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 1.6, 38, 14, 1, true), beamMat);
  beam.position.y = 19;
  group.add(beam);

  const updateVisual = (owner: TeamId | null, progress: number, contested: boolean, timeSec: number) => {
    const col = contested
      ? 0xffb324
      : owner === 'alpha'
      ? 0x3b82f6
      : owner === 'bravo'
      ? 0xef4444
      : progress > 4
      ? 0x60a5fa
      : progress < -4
      ? 0xf87171
      : 0xd9d2c0;
    bannerMat.color.setHex(col);
    bannerMat.emissive.setHex(col);
    ringMat.color.setHex(col);
    beamMat.color.setHex(col);

    // Flag smoothly climbs flagpole as |progress| rises 0 -> 100
    const heightRatio = Math.min(1, Math.abs(progress) / 100);
    bannerMesh.position.y = 3.2 + heightRatio * 7.6;
    bannerMesh.rotation.y = Math.sin(timeSec * 2.1 + label.charCodeAt(0)) * 0.16;
    ringMat.opacity = contested ? 0.45 + 0.4 * Math.abs(Math.sin(timeSec * 6)) : 0.58;
    beamMat.opacity = contested ? 0.18 : owner ? 0.12 : 0.07;
  };

  return { group, bannerMesh, bannerMat, ringMat, beamMat, updateVisual };
}


