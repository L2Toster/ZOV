import * as THREE from 'three';
import type { ControlPointState } from './types';
import type { TextureBundle } from './textures';
import {
  getRubezhScatter,
  groundHeightAtRubezh,
  RUBEZH_COLLIDERS,
  RUBEZH_CONTROL_POINTS,
  RUBEZH_PICKUPS,
  RUBEZH_ROADS,
  RUBEZH_TERRAIN_SPAN,
  type RubezhPickupDef,
} from './largeMapData';
import {
  buildControlPointRig,
  buildLampPost,
  buildSandbagWall,
  buildShippingContainer,
  type ControlPointRig,
} from './models';
import { createRubezhTextureSet } from './rubezhTextures';

export interface RubezhPickupEntity {
  def: RubezhPickupDef;
  x: number;
  y: number;
  z: number;
  group: THREE.Group;
  crateMesh: THREE.Group;
  beacon: THREE.Mesh;
  active: boolean;
  respawnTimer: number;
}

export interface LargeMapRig {
  group: THREE.Group;
  hitMeshes: THREE.Object3D[];
  controlPointRigs: Map<string, ControlPointRig>;
  pickups: RubezhPickupEntity[];
  update: (dt: number, timeSec: number, camPos: THREE.Vector3, points: ControlPointState[]) => void;
  dispose: () => void;
}

function distToSeg(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (pz - z1) * vz) / lenSq));
  return Math.hypot(px - (x1 + vx * t), pz - (z1 + vz * t));
}

/**
 * Builds the 417 867 m² «Полигон «Рубеж»» environment with AAA procedural PBR roads,
 * feathered dirt shoulders, detailed industrial & village landmarks, alpha-cutout
 * conifer/birch foliage, roadside guardrails/power lines, drifting sky clouds,
 * billowing soft smoke plumes, and sunlit pollen/leaf motes.
 */
export function buildRubezhMap(tex: TextureBundle, castShadows: boolean): LargeMapRig {
  const group = new THREE.Group();
  const hitMeshes: THREE.Object3D[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  const rTex = createRubezhTextureSet();
  track(rTex);

  // === 1. MULTI-BIOME ROLLING TERRAIN (96×96 mesh — smooth hills, 3× faster GPU/raycast!) ===
  const terrainGeo = track(new THREE.PlaneGeometry(RUBEZH_TERRAIN_SPAN, RUBEZH_TERRAIN_SPAN, 96, 96));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();
  const cRoad = new THREE.Color(0x9a8d72);

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAtRubezh(x, z);
    posAttr.setY(i, y);

    const dFactory = Math.hypot(x, z);
    const dAlpha = Math.hypot(x, z - 220);
    const dBravo = Math.hypot(x, z + 220);
    const dOil = Math.hypot(x - 190, z + 35);
    const dQuarry = Math.hypot(x + 180, z + 165);
    const dSaw = Math.hypot(x + 185, z - 45);
    const dVil = Math.hypot(x - 145, z - 145);

    if (dQuarry < 50) {
      cTmp.setHex(0xb0a796); // sunlit limestone quarry
    } else if (dFactory < 48 || dAlpha < 44 || dBravo < 44) {
      cTmp.setHex(0x96988e); // concrete/compacted industrial yard
    } else if (dOil < 44) {
      cTmp.setHex(0xad9d7f); // ochre oil depot gravel
    } else if (dSaw < 42) {
      cTmp.setHex(0xab8e62); // warm sawdust yard
    } else if (dVil < 38) {
      cTmp.setHex(0x93a160); // bright village pasture
    } else if (y > 16) {
      cTmp.setHex(0x888f7e); // alpine granite & lichen ridges
    } else if (y > 7) {
      cTmp.setHex(0x698249); // pine hillside
    } else {
      const p1 = 0.5 + 0.5 * Math.sin(x * 0.028) * Math.cos(z * 0.024);
      const p2 = 0.5 + 0.5 * Math.sin(x * 0.075 - z * 0.062);
      if (p1 > 0.62) cTmp.setHex(0x7c9652);
      else if (p2 > 0.66) cTmp.setHex(0x8b9b56);
      else cTmp.setHex(0x667f43);
    }

    // Smooth dusty sandy-earth shoulder blend along roads so verges feel organic!
    let minRoadDist = 999;
    let roadHalf = 5;
    for (let r = 0; r < RUBEZH_ROADS.length; r++) {
      const rd = RUBEZH_ROADS[r];
      const d = distToSeg(x, z, rd.x1, rd.z1, rd.x2, rd.z2);
      if (d < minRoadDist) {
        minRoadDist = d;
        roadHalf = rd.width * 0.5;
      }
    }
    if (minRoadDist < roadHalf + 7.5) {
      const blend = Math.max(0, 1 - Math.max(0, minRoadDist - roadHalf) / 7.5);
      cTmp.lerp(cRoad, blend * 0.68);
    }

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: rTex.terrainDetailAlbedo,
      normalMap: rTex.terrainDetailNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.94,
      metalness: 0.01,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  // NOTE: terrainMesh is intentionally NOT pushed to hitMeshes so per-frame Q/E lean & 3P camera
  // raycasts only check lightweight building boxes instead of 18,432 terrain triangles!

  // === 2. ZERO-Z-FIGHTING LAYERED PBR HIGHWAYS, GRAVEL PATROL LOOP & INTERSECTIONS ===
  // Strict elevation hierarchy:
  //   AO decals (0.025) < gravel loop (0.042/0.056) < gravel bend aprons (0.068)
  //   < side asphalt (0.092) < main NS highway (0.118) < junction aprons (0.140) < helipad (0.162)
  const gravelApMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b8f77,
      roughness: 0.96,
      metalness: 0.01,
    })
  );
  const gravelCorners = [
    { x: -170, z: 185, r: 5.2 },
    { x: -185, z: 45, r: 6.2 },
    { x: -180, z: -165, r: 5.2 },
    { x: 165, z: -175, r: 5.2 },
    { x: 190, z: -35, r: 6.2 },
    { x: 145, z: 145, r: 5.2 },
  ];
  for (const gc of gravelCorners) {
    const disc = new THREE.Mesh(track(new THREE.CircleGeometry(gc.r, 14)), gravelApMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(gc.x, groundHeightAtRubezh(gc.x, gc.z) + 0.068, gc.z);
    disc.receiveShadow = true;
    group.add(disc);
  }

  for (let r = 0; r < RUBEZH_ROADS.length; r++) {
    const rd = RUBEZH_ROADS[r];
    const dx = rd.x2 - rd.x1;
    const dz = rd.z2 - rd.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const cx = (rd.x1 + rd.x2) * 0.5;
    const cz = (rd.z1 + rd.z2) * 0.5;

    const isAsphalt = rd.surface === 'asphalt';
    const isMainHwy = rd.id === 'hwy-ns';
    // Slightly widen mesh to include baked gravel/dirt shoulders (opaque alphaTest, NO blending pass!)
    const roadWidth = rd.width + (isAsphalt ? 2.4 : 2.2);
    const segLen = Math.max(4, Math.round(len / 14));
    const roadGeo = track(new THREE.PlaneGeometry(roadWidth, len, 1, segLen));
    roadGeo.rotateX(-Math.PI / 2);

    const tileLen = isAsphalt ? 22 : 14;
    const alb = track((isAsphalt ? rTex.highwayAlbedo : rTex.gravelRoadAlbedo).clone());
    alb.repeat.set(1, len / tileLen);
    alb.needsUpdate = true;

    const nrm = track((isAsphalt ? rTex.highwayNormal : rTex.gravelRoadNormal).clone());
    nrm.repeat.set(1, len / tileLen);
    nrm.needsUpdate = true;

    let mat: THREE.MeshStandardMaterial;
    if (isAsphalt) {
      mat = track(
        new THREE.MeshStandardMaterial({
          map: alb,
          normalMap: nrm,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughness: 0.94,
          metalness: 0.04,
          transparent: false,
          alphaTest: 0.25,
          depthWrite: true,
        })
      );
    } else {
      mat = track(
        new THREE.MeshStandardMaterial({
          map: alb,
          normalMap: nrm,
          normalScale: new THREE.Vector2(0.9, 0.9),
          roughness: 0.98,
          metalness: 0.01,
          transparent: false,
          alphaTest: 0.25,
          depthWrite: true,
        })
      );
    }

    const yOffset = isMainHwy ? 0.118 : isAsphalt ? 0.092 : 0.042 + (r % 2) * 0.014;
    const strip = new THREE.Mesh(roadGeo, mat);
    strip.position.set(cx, 0, cz);
    strip.rotation.y = angle;
    strip.updateMatrixWorld();

    const pAttr = roadGeo.attributes.position as THREE.BufferAttribute;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    for (let v = 0; v < pAttr.count; v++) {
      const lx = pAttr.getX(v);
      const lz = pAttr.getZ(v);
      const wx = cx + lx * cosA + lz * sinA;
      const wz = cz - lx * sinA + lz * cosA;
      pAttr.setY(v, groundHeightAtRubezh(wx, wz) + yOffset);
    }
    roadGeo.computeVertexNormals();
    strip.receiveShadow = true;
    group.add(strip);
  }

  // Dedicated opaque junction apron pads eliminating ALL seam overlap at main highway crossroads
  const junctionMat = track(
    new THREE.MeshStandardMaterial({
      map: rTex.junctionAlbedo,
      normalMap: rTex.junctionNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.92,
      metalness: 0.04,
      transparent: false,
      depthWrite: true,
    })
  );
  const junctions = [
    { x: 0, z: 0, w: 14.2, d: 14.2 },
    { x: 0, z: 220, w: 15.2, d: 16.0 },
    { x: 0, z: -220, w: 15.2, d: 16.0 },
    { x: 0, z: 18, w: 13.8, d: 11.4 },
    { x: 0, z: -12, w: 13.8, d: 11.4 },
  ];
  for (const jn of junctions) {
    const pad = new THREE.Mesh(track(new THREE.PlaneGeometry(jn.w, jn.d)), junctionMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(jn.x, groundHeightAtRubezh(jn.x, jn.z) + 0.14, jn.z);
    pad.receiveShadow = true;
    group.add(pad);
  }

  // Helipad markings on Alpha base (0, 250) cleanly above main highway
  const heliMat = track(
    new THREE.MeshBasicMaterial({ color: 0xe6c35a, side: THREE.DoubleSide })
  );
  const heliRing = new THREE.Mesh(track(new THREE.RingGeometry(6.8, 7.6, 32)), heliMat);
  heliRing.rotation.x = -Math.PI / 2;
  heliRing.position.set(0, 0.162, 250);
  group.add(heliRing);
  const heliBarMat = track(new THREE.MeshBasicMaterial({ color: 0xebe4d2 }));
  for (const ox of [-2.4, 2.4]) {
    const bar = new THREE.Mesh(track(new THREE.PlaneGeometry(0.95, 5.8)), heliBarMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(ox, 0.165, 250);
    group.add(bar);
  }
  const hCross = new THREE.Mesh(track(new THREE.PlaneGeometry(4.8, 0.95)), heliBarMat);
  hCross.rotation.x = -Math.PI / 2;
  hCross.position.set(0, 0.165, 250);
  group.add(hCross);

  // === 3. ROADSIDE GUARDRAILS, UTILITY POLES & POWER CABLES ===
  const railMat = track(new THREE.MeshStandardMaterial({ color: 0xb7bdc2, roughness: 0.36, metalness: 0.78 }));
  const postMat = track(new THREE.MeshStandardMaterial({ color: 0x5c4732, roughness: 0.94 }));
  const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x2e353b, roughness: 0.42, metalness: 0.82 }));
  const cableMat = track(new THREE.LineBasicMaterial({ color: 0x24282e }));
  const chevronMat = track(new THREE.MeshStandardMaterial({ map: rTex.hazardChevronMap, roughness: 0.65 }));

  // Galvanized W-beam steel guardrails flanking key highway spans (never blocking side crossroads)
  const guardrailSpans = [
    { x: -7.1, zStart: 42, zEnd: 175 },
    { x: 7.1, zStart: 42, zEnd: 175 },
    { x: -7.1, zStart: -175, zEnd: -42 },
    { x: 7.1, zStart: -175, zEnd: -42 },
  ];
  for (const gs of guardrailSpans) {
    const spanLen = gs.zEnd - gs.zStart;
    const midZ = (gs.zStart + gs.zEnd) * 0.5;
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.34, spanLen)), railMat);
    rail.position.set(gs.x, 0.74, midZ);
    group.add(rail);
    const postGeo = track(new THREE.BoxGeometry(0.12, 0.88, 0.12));
    for (let z = gs.zStart; z <= gs.zEnd; z += 7.0) {
      const p = new THREE.Mesh(postGeo, steelMat);
      p.position.set(gs.x + (gs.x < 0 ? -0.1 : 0.1), 0.44, z);
      group.add(p);
    }
    // Red/white hazard chevron end-caps
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.44, 0.14)), chevronMat);
    cap.position.set(gs.x, 0.76, gs.zStart);
    group.add(cap);
    const cap2 = cap.clone();
    cap2.position.z = gs.zEnd;
    group.add(cap2);
  }

  // Timber utility poles & sagging catenary power cables along the east side of the main highway
  const poleZList = [-240, -196, -152, -108, -64, 64, 108, 152, 196, 240];
  const poleGeo = track(new THREE.CylinderGeometry(0.14, 0.21, 9.2, 8));
  const armGeo = track(new THREE.BoxGeometry(2.8, 0.18, 0.18));
  const wirePoints: Array<[THREE.Vector3, THREE.Vector3]> = [];
  for (let i = 0; i < poleZList.length; i++) {
    const pz = poleZList[i];
    const px = 11.4;
    const py = groundHeightAtRubezh(px, pz);
    const pole = new THREE.Mesh(poleGeo, postMat);
    pole.position.set(px, py + 4.5, pz);
    pole.castShadow = castShadows;
    group.add(pole);

    const arm = new THREE.Mesh(armGeo, postMat);
    arm.position.set(px, py + 8.65, pz);
    group.add(arm);

    const nextPz = poleZList[i + 1];
    if (nextPz !== undefined && Math.abs(nextPz - pz) < 60) {
      for (const ox of [-1.0, 1.0]) {
        const a = new THREE.Vector3(px + ox, py + 8.75, pz);
        const ny = groundHeightAtRubezh(px, nextPz);
        const b = new THREE.Vector3(px + ox, ny + 8.75, nextPz);
        wirePoints.push([a, b]);
      }
    }
  }
  for (const [a, b] of wirePoints) {
    const curve = new THREE.QuadraticBezierCurve3(
      a,
      new THREE.Vector3((a.x + b.x) * 0.5, (a.y + b.y) * 0.5 - 1.35, (a.z + b.z) * 0.5),
      b
    );
    const lineGeo = track(new THREE.BufferGeometry().setFromPoints(curve.getPoints(10)));
    group.add(new THREE.Line(lineGeo, cableMat));
  }

  // === 4. HIGH-DETAIL PBR BUILDINGS, INDUSTRIAL FACTORY, SILOS, OIL TANKS & VILLAGE ===
  const concreteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rTex.concreteWallMap,
      normalMap: rTex.concreteWallNormal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.88,
      metalness: 0.04,
    })
  );
  const bunkerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8d9289,
      map: rTex.concreteWallMap,
      normalMap: rTex.concreteWallNormal,
      roughness: 0.88,
      metalness: 0.08,
    })
  );
  const factoryMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rTex.factoryFacadeMap,
      normalMap: rTex.factoryFacadeNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: rTex.factoryFacadeRoughness,
      roughness: 0.86,
      metalness: 0.34,
    })
  );
  const chimneyMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rTex.brickChimneyMap,
      normalMap: rTex.brickChimneyNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.86,
      metalness: 0.06,
    })
  );
  const oilTankMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rTex.oilTankMap,
      normalMap: rTex.oilTankNormal,
      roughness: 0.44,
      metalness: 0.56,
    })
  );
  const villageMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rTex.villageWallMap,
      normalMap: rTex.villageWallNormal,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  const metalRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rTex.metalRoofMap,
      normalMap: rTex.metalRoofNormal,
      roughness: 0.56,
      metalness: 0.45,
    })
  );
  const terracottaMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rTex.terracottaRoofMap,
      normalMap: rTex.terracottaRoofNormal,
      roughness: 0.82,
      metalness: 0.05,
    })
  );
  const rockMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rTex.rockStrataMap,
      normalMap: rTex.rockStrataNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: 0.94,
      metalness: 0.03,
    })
  );
  const woodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9b7048,
      map: tex.crateMap,
      normalMap: tex.crateNormal,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const aoMat = track(
    new THREE.MeshBasicMaterial({
      map: rTex.contactShadowMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const bayDoorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4b5154,
      map: tex.corrugatedMap,
      normalMap: tex.corrugatedNormal,
      roughness: 0.58,
      metalness: 0.55,
    })
  );
  const unitGeo = track(new THREE.PlaneGeometry(1, 1));
  const addContactShadow = (x: number, y: number, z: number, sx: number, sz: number) => {
    const ao = new THREE.Mesh(unitGeo, aoMat);
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(x, y + 0.025, z);
    ao.scale.set(sx, sz, 1);
    group.add(ao);
  };

  for (let i = 0; i < RUBEZH_COLLIDERS.length; i++) {
    const b = RUBEZH_COLLIDERS[i];
    const w = b.maxX - b.minX;
    const h = b.maxY - b.minY;
    const d = b.maxZ - b.minZ;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;

    if (b.kind === 'container') {
      const col = i % 3 === 0 ? 0x526b49 : i % 3 === 1 ? 0x9c5238 : 0x425b73;
      const cont = buildShippingContainer(tex, w, h, d, col, `РБ-${i % 9}`, castShadows);
      cont.position.set(cx, b.minY, cz);
      group.add(cont);
      cont.traverse((o) => {
        if (o instanceof THREE.Mesh && !(o.material instanceof THREE.MeshBasicMaterial && (o.material as THREE.MeshBasicMaterial).transparent && !(o.material as THREE.MeshBasicMaterial).depthWrite)) {
          hitMeshes.push(o);
        }
      });
      addContactShadow(cx, b.minY, cz, w * 1.45, d * 1.45);
      continue;
    }

    if (b.kind === 'sandbag') {
      const sb = buildSandbagWall(tex, Math.max(w, d), castShadows);
      sb.position.set(cx, b.minY, cz);
      if (d > w) sb.rotation.y = Math.PI / 2;
      group.add(sb);
      sb.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
          hitMeshes.push(o);
        }
      });
      addContactShadow(cx, b.minY, cz, w * 1.5, d * 1.5);
      continue;
    }

    if (b.kind === 'tank') {
      const rad = Math.min(w, d) * 0.48;
      const cyl = new THREE.Mesh(track(new THREE.CylinderGeometry(rad, rad, h, 28)), oilTankMat);
      cyl.position.set(cx, b.minY + h * 0.5, cz);
      cyl.castShadow = castShadows;
      cyl.receiveShadow = true;
      group.add(cyl);
      hitMeshes.push(cyl);
      addContactShadow(cx, b.minY, cz, rad * 2.9, rad * 2.9);

      // Conical bolted steel roof cap & safety rail ring
      const roofCone = new THREE.Mesh(track(new THREE.ConeGeometry(rad * 1.03, 1.35, 24)), steelMat);
      roofCone.position.set(cx, b.maxY + 0.65, cz);
      group.add(roofCone);

      const railRing = new THREE.Mesh(track(new THREE.TorusGeometry(rad * 0.96, 0.06, 6, 28)), railMat);
      railRing.rotation.x = Math.PI / 2;
      railRing.position.set(cx, b.maxY + 0.85, cz);
      group.add(railRing);

      // Tall industrial banded smokestacks above central silos
      if (b.id.startsWith('c-silo-')) {
        const stack = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 1.38, 9.2, 20)), chimneyMat);
        stack.position.set(cx, b.maxY + 4.4, cz);
        stack.castShadow = castShadows;
        group.add(stack);

        const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.98, 0.14, 8, 18)), steelMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(cx, b.maxY + 9.0, cz);
        group.add(rim);
      }
      continue;
    }

    if (b.kind === 'rock') {
      const rock = new THREE.Mesh(track(new THREE.DodecahedronGeometry(Math.max(w, d) * 0.48, 1)), rockMat);
      rock.scale.set(w / Math.max(w, d), (h / Math.max(w, d)) * 1.1, d / Math.max(w, d));
      rock.position.set(cx, b.minY + h * 0.4, cz);
      rock.rotation.y = (i * 1.3) % Math.PI;
      rock.castShadow = castShadows;
      rock.receiveShadow = true;
      group.add(rock);
      hitMeshes.push(rock);
      addContactShadow(cx, b.minY, cz, w * 1.4, d * 1.4);
      continue;
    }

    if (b.kind === 'crate') {
      if (b.id.startsWith('b-logs-')) {
        const logGroup = new THREE.Group();
        const logLen = Math.max(w, d);
        const logGeo = track(new THREE.CylinderGeometry(0.42, 0.44, logLen, 12));
        for (let row = 0; row < 2; row++) {
          for (let col = -1; col <= 1; col++) {
            const log = new THREE.Mesh(logGeo, woodMat);
            log.rotation.z = Math.PI / 2;
            log.position.set(0, 0.45 + row * 0.78, col * 0.85);
            log.castShadow = castShadows;
            logGroup.add(log);
          }
        }
        logGroup.position.set(cx, b.minY, cz);
        if (d > w) logGroup.rotation.y = Math.PI / 2;
        group.add(logGroup);
        logGroup.traverse((o) => {
          if (o instanceof THREE.Mesh) hitMeshes.push(o);
        });
      } else {
        const crate = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), woodMat);
        crate.position.set(cx, b.minY + h * 0.5, cz);
        crate.castShadow = castShadows;
        crate.receiveShadow = true;
        group.add(crate);
        hitMeshes.push(crate);
      }
      addContactShadow(cx, b.minY, cz, w * 1.45, d * 1.45);
      continue;
    }

    const isFactory = b.id.startsWith('c-hall');
    const isVillage = b.id.startsWith('v-house-') || b.id.startsWith('v-barn');
    const mat = isFactory ? factoryMat : isVillage ? villageMat : b.kind === 'bunker' ? bunkerMat : b.kind === 'tower' ? steelMat : concreteMat;
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(cx, b.minY + h * 0.5, cz);
    mesh.castShadow = castShadows;
    mesh.receiveShadow = true;
    group.add(mesh);
    hitMeshes.push(mesh);
    addContactShadow(cx, b.minY, cz, w * 1.32, d * 1.32);

    if (isFactory) {
      // Concrete parapet cap + skylight monitor roof + HVAC units + roll-up bay door facing highway
      const roof = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.8, 0.45, d + 0.8)), metalRoofMat);
      roof.position.set(cx, b.maxY + 0.22, cz);
      group.add(roof);

      const monitor = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.46, 1.8, d * 0.66)), steelMat);
      monitor.position.set(cx, b.maxY + 1.1, cz);
      group.add(monitor);
      const monRoof = new THREE.Mesh(track(new THREE.BoxGeometry(w * 0.5, 0.28, d * 0.7)), metalRoofMat);
      monRoof.position.set(cx, b.maxY + 2.1, cz);
      group.add(monRoof);

      // Roll-up steel loading bay door facing central highway (x=0)
      const faceSign = cx < 0 ? 1 : -1;
      const door = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 4.4, 5.2)), bayDoorMat);
      door.position.set(cx + faceSign * (w * 0.5 + 0.08), b.minY + 2.2, cz);
      group.add(door);
      const hazardBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.42, 5.5)), chevronMat);
      hazardBar.position.set(cx + faceSign * (w * 0.5 + 0.12), b.minY + 4.55, cz);
      group.add(hazardBar);
    } else if (isVillage) {
      // Overhanging pitched terracotta roof + brick chimney
      const roof = new THREE.Mesh(track(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 3.0, 4)), terracottaMat);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
      roof.position.set(cx, b.maxY + 1.48, cz);
      roof.castShadow = castShadows;
      group.add(roof);

      const ch = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 2.2, 0.95)), chimneyMat);
      ch.position.set(cx + w * 0.22, b.maxY + 2.2, cz - d * 0.18);
      group.add(ch);
    } else if (b.id === 'd-radar-base') {
      const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(3.6, 4.1, 1.4, 16)), steelMat);
      collar.position.set(cx, b.maxY + 0.7, cz);
      group.add(collar);
      const dome = new THREE.Mesh(
        track(new THREE.IcosahedronGeometry(3.9, 2)),
        track(new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.42, metalness: 0.14 }))
      );
      dome.position.set(cx, b.maxY + 3.4, cz);
      group.add(dome);
    } else if (b.kind === 'bunker' || b.kind === 'concrete') {
      const cap = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.55, 0.38, d + 0.55)), metalRoofMat);
      cap.position.set(cx, b.maxY + 0.18, cz);
      group.add(cap);
    } else if (b.kind === 'tower') {
      const cab = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.85, 1.9, d + 0.85)), concreteMat);
      cab.position.set(cx, b.maxY + 0.95, cz);
      group.add(cab);
      const roof = new THREE.Mesh(track(new THREE.BoxGeometry(w + 1.8, 0.3, d + 1.8)), metalRoofMat);
      roof.position.set(cx, b.maxY + 2.05, cz);
      group.add(roof);
    }
  }

  // === 5. PHOTOREALISTIC ALPHA-CUTOUT FOLIAGE (ZERO PLASTIC CONES OR BLOBS!) ===
  const scatter = getRubezhScatter();
  const pines = scatter.trees.filter((t) => t.variant === 0);
  const birches = scatter.trees.filter((t) => t.variant === 1);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // Pine trees: textured bark trunk + 3 lush staggered tiers of crossed alpha-card pine boughs (fast Lambert shader!)
  if (pines.length > 0) {
    const trunkGeo = track(new THREE.CylinderGeometry(0.14, 0.36, 7.6, 6));
    const trunkMat = track(new THREE.MeshLambertMaterial({ color: 0x5c442d, map: tex.barkMap }));
    const pineTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pines.length);

    const boughGeo = track(new THREE.PlaneGeometry(6.0, 4.9));
    const boughMat = track(
      new THREE.MeshLambertMaterial({
        map: rTex.pineBoughMap,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
      })
    );

    const tiers = [
      { y: 3.4, scale: 1.1, tilt: 0.56, shade: 0.82 },
      { y: 6.2, scale: 0.84, tilt: 0.44, shade: 0.98 },
      { y: 8.8, scale: 0.56, tilt: 0.3, shade: 1.12 },
    ];
    // 2 crossed fronds per tier = 6 cards/tree (40% fewer alpha-test overdraw quads, equally full silhouette!)
    const tierA = tiers.map(() => new THREE.InstancedMesh(boughGeo, boughMat, pines.length));
    const tierB = tiers.map(() => new THREE.InstancedMesh(boughGeo, boughMat, pines.length));

    const aoInst = new THREE.InstancedMesh(unitGeo, aoMat, pines.length);

    pines.forEach((p, idx) => {
      dummy.position.set(p.x, p.y + 3.6 * p.scale, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      pineTrunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 0.06, p.z);
      dummy.rotation.set(-Math.PI / 2, 0, p.rotY);
      dummy.scale.set(p.scale * 5.2, p.scale * 5.2, 1);
      dummy.updateMatrix();
      aoInst.setMatrixAt(idx, dummy.matrix);

      const gVar = 0.86 + ((idx * 17) % 100) / 360;
      tiers.forEach((tier, ti) => {
        const s = p.scale * tier.scale;
        dummy.position.set(p.x, p.y + tier.y * p.scale, p.z);
        dummy.rotation.set(tier.tilt * 0.22, p.rotY + ti * 0.72, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        tierA[ti].setMatrixAt(idx, dummy.matrix);

        dummy.rotation.set(-tier.tilt * 0.22, p.rotY + ti * 0.72 + Math.PI * 0.5, 0);
        dummy.updateMatrix();
        tierB[ti].setMatrixAt(idx, dummy.matrix);

        tint.setRGB(
          Math.min(1, gVar * tier.shade * 0.92),
          Math.min(1, gVar * tier.shade),
          Math.min(1, gVar * tier.shade * 0.88)
        );
        tierA[ti].setColorAt(idx, tint);
        tierB[ti].setColorAt(idx, tint);
      });
    });
    pineTrunks.computeBoundingSphere();
    aoInst.computeBoundingSphere();
    group.add(pineTrunks, aoInst);
    for (let ti = 0; ti < tiers.length; ti++) {
      tierA[ti].computeBoundingSphere();
      tierB[ti].computeBoundingSphere();
      tierA[ti].instanceColor!.needsUpdate = true;
      tierB[ti].instanceColor!.needsUpdate = true;
      group.add(tierA[ti], tierB[ti]);
    }
  }

  // Birch trees: authentic silver-birch bark + airy intersecting green/gold leaf-spray cards
  if (birches.length > 0) {
    const bTrunkGeo = track(new THREE.CylinderGeometry(0.11, 0.24, 5.8, 6));
    const bTrunkMat = track(
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        map: rTex.birchBarkMap,
      })
    );
    const bTrunks = new THREE.InstancedMesh(bTrunkGeo, bTrunkMat, birches.length);

    const sprayGeo = track(new THREE.PlaneGeometry(5.4, 5.4));
    const greenSprayMat = track(
      new THREE.MeshLambertMaterial({
        map: rTex.birchGreenMap,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
      })
    );
    const goldSprayMat = track(
      new THREE.MeshLambertMaterial({
        map: rTex.birchGoldMap,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
      })
    );

    const greenBirches = birches.filter((_, i) => i % 3 !== 0);
    const goldBirches = birches.filter((_, i) => i % 3 === 0);

    birches.forEach((b, idx) => {
      dummy.position.set(b.x, b.y + 2.75 * b.scale, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      bTrunks.setMatrixAt(idx, dummy.matrix);
    });
    bTrunks.computeBoundingSphere();
    group.add(bTrunks);

    const buildBirchCrowns = (list: typeof birches, mat: THREE.MeshLambertMaterial) => {
      if (list.length === 0) return;
      const cards = [0, 1].map(() => new THREE.InstancedMesh(sprayGeo, mat, list.length));
      list.forEach((b, idx) => {
        for (let ci = 0; ci < 2; ci++) {
          dummy.position.set(b.x, b.y + (5.7 + ci * 0.45) * b.scale, b.z);
          dummy.rotation.set((ci - 0.5) * 0.16, b.rotY + (ci * Math.PI) / 2, 0);
          dummy.scale.setScalar(b.scale * (1.06 - ci * 0.06));
          dummy.updateMatrix();
          cards[ci].setMatrixAt(idx, dummy.matrix);
        }
      });
      cards.forEach((c) => {
        c.computeBoundingSphere();
        group.add(c);
      });
    };
    buildBirchCrowns(greenBirches, greenSprayMat);
    buildBirchCrowns(goldBirches, goldSprayMat);
  }

  // Lush alpha-card bushes (crossed leaf sprays — fast Lambert shader)
  if (scatter.bushes.length > 0) {
    const shGeo = track(new THREE.PlaneGeometry(2.7, 2.0));
    const shMat = track(
      new THREE.MeshLambertMaterial({
        map: rTex.shrubLeafMap,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
      })
    );
    const shA = new THREE.InstancedMesh(shGeo, shMat, scatter.bushes.length);
    const shB = new THREE.InstancedMesh(shGeo, shMat, scatter.bushes.length);
    scatter.bushes.forEach((bs, idx) => {
      dummy.position.set(bs.x, bs.y + 0.68 * bs.scale, bs.z);
      dummy.rotation.set(0.18, bs.rotY, 0);
      dummy.scale.setScalar(bs.scale);
      dummy.updateMatrix();
      shA.setMatrixAt(idx, dummy.matrix);

      dummy.rotation.set(-0.18, bs.rotY + Math.PI * 0.5, 0);
      dummy.updateMatrix();
      shB.setMatrixAt(idx, dummy.matrix);

      tint.setHex(bs.variant === 1 ? 0xd2d488 : 0x99b87c);
      shA.setColorAt(idx, tint);
      shB.setColorAt(idx, tint);
    });
    shA.computeBoundingSphere();
    shB.computeBoundingSphere();
    shA.instanceColor!.needsUpdate = true;
    shB.instanceColor!.needsUpdate = true;
    group.add(shA, shB);
  }

  // Dense multi-blade grass tufts
  if (scatter.grass.length > 0) {
    const gGeo = track(new THREE.PlaneGeometry(1.55, 1.1));
    const gMat = track(
      new THREE.MeshLambertMaterial({
        map: rTex.grassBladeMap,
        alphaTest: 0.36,
        side: THREE.DoubleSide,
      })
    );
    const grassA = new THREE.InstancedMesh(gGeo, gMat, scatter.grass.length);
    const grassB = new THREE.InstancedMesh(gGeo, gMat, scatter.grass.length);
    scatter.grass.forEach((gr, idx) => {
      dummy.position.set(gr.x, gr.y + 0.42 * gr.scale, gr.z);
      dummy.rotation.set(0, gr.rotY, 0);
      dummy.scale.setScalar(gr.scale);
      dummy.updateMatrix();
      grassA.setMatrixAt(idx, dummy.matrix);

      dummy.rotation.set(0, gr.rotY + Math.PI * 0.5, 0);
      dummy.updateMatrix();
      grassB.setMatrixAt(idx, dummy.matrix);

      tint.setHex(gr.variant === 1 ? 0xd8d688 : 0x98b56b);
      grassA.setColorAt(idx, tint);
      grassB.setColorAt(idx, tint);
    });
    grassA.computeBoundingSphere();
    grassB.computeBoundingSphere();
    grassA.instanceColor!.needsUpdate = true;
    grassB.instanceColor!.needsUpdate = true;
    group.add(grassA, grassB);
  }

  // Stratified granite boulders
  if (scatter.rocks.length > 0) {
    const rGeo = track(new THREE.DodecahedronGeometry(1.45, 1));
    const rInst = new THREE.InstancedMesh(rGeo, rockMat, scatter.rocks.length);
    scatter.rocks.forEach((rk, idx) => {
      dummy.position.set(rk.x, rk.y + 0.44 * rk.scale, rk.z);
      dummy.rotation.set(rk.variant * 0.5, rk.rotY, 0.2);
      dummy.scale.set(rk.scale * 1.38, rk.scale * 0.72, rk.scale * 1.15);
      dummy.updateMatrix();
      rInst.setMatrixAt(idx, dummy.matrix);
    });
    rInst.computeBoundingSphere();
    group.add(rInst);
  }

  // Highway streetlamps
  for (const lp of scatter.lampPosts) {
    const post = buildLampPost(false);
    post.position.set(lp.x, groundHeightAtRubezh(lp.x, lp.z), lp.z);
    post.rotation.y = lp.rotY;
    group.add(post);
  }

  // === 6. PHYSICAL CONTROL POINTS (A .. E) ===
  const controlPointRigs = new Map<string, ControlPointRig>();
  for (const cp of RUBEZH_CONTROL_POINTS) {
    const rig = buildControlPointRig(cp.label, cp.radius, cp.initialOwner);
    rig.group.position.set(cp.x, 0, cp.z);
    group.add(rig.group);
    controlPointRigs.set(cp.id, rig);
  }

  // === 7. DRIFTING VOLUMETRIC-STYLE SKY CLOUDS ===
  const clouds: Array<{ mesh: THREE.Mesh; speed: number; baseX: number }> = [];
  const cloudMat = track(
    new THREE.MeshBasicMaterial({
      map: rTex.cloudLayerMap,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const cloudGeo = track(new THREE.PlaneGeometry(1, 0.5));
  for (let i = 0; i < 12; i++) {
    const cm = new THREE.Mesh(cloudGeo, cloudMat);
    const sx = 140 + (i % 4) * 50;
    const baseX = ((i * 217) % 880) - 440;
    const bz = ((i * 331) % 880) - 440;
    cm.position.set(baseX, 122 + (i % 4) * 20, bz);
    cm.rotation.x = Math.PI / 2;
    cm.scale.set(sx, sx, 1);
    group.add(cm);
    clouds.push({ mesh: cm, speed: 2.0 + (i % 4) * 0.75, baseX });
  }

  // === 8. BILLOWING SOFT SMOKE PLUMES & SUNLIT POLLEN/LEAF MOTES ===
  interface SmokePuff {
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    srcX: number;
    srcY: number;
    srcZ: number;
    age: number;
    life: number;
    scaleBase: number;
    driftX: number;
    driftZ: number;
    speedY: number;
    baseOpacity: number;
  }
  const smokePuffs: SmokePuff[] = [];
  const emberMat = track(new THREE.MeshBasicMaterial({ color: 0xff7b28 }));

  for (const src of scatter.smokeSources) {
    if (src.kind === 'fire') {
      const barrel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.45, 1.1, 10)), steelMat);
      barrel.position.set(src.x, 0.55, src.z);
      group.add(barrel);
      const flame = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, 0.85, 7)), emberMat);
      flame.position.set(src.x, 1.35, src.z);
      group.add(flame);
    }
    const count = src.kind === 'chimney' ? 5 : 3;
    for (let k = 0; k < count; k++) {
      const mat = track(
        new THREE.SpriteMaterial({
          map: rTex.smokePuffMap,
          color: src.kind === 'chimney' ? 0x6b747d : 0x3a342e,
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
        })
      );
      const sp = new THREE.Sprite(mat);
      const life = src.kind === 'chimney' ? 7.2 : 3.6;
      const age = (k / count) * life;
      sp.position.set(src.x, src.y + age * 2.5, src.z);
      group.add(sp);
      smokePuffs.push({
        sprite: sp,
        mat,
        srcX: src.x,
        srcY: src.y,
        srcZ: src.z,
        age,
        life,
        scaleBase: src.scale * 3.1,
        driftX: 1.5 + (k % 3) * 0.45,
        driftZ: -0.7 + ((k + 1) % 3) * 0.35,
        speedY: src.kind === 'chimney' ? 3.1 : 2.0,
        baseOpacity: src.kind === 'chimney' ? 0.38 : 0.44,
      });
    }
  }

  const MOTE_COUNT = 70;
  const motePositions = new Float32Array(MOTE_COUNT * 3);
  const moteColors = new Float32Array(MOTE_COUNT * 3);
  const moteOffsets = new Float32Array(MOTE_COUNT * 3);
  for (let i = 0; i < MOTE_COUNT; i++) {
    moteOffsets[i * 3] = (Math.random() - 0.5) * 85;
    moteOffsets[i * 3 + 1] = Math.random() * 11 + 0.6;
    moteOffsets[i * 3 + 2] = (Math.random() - 0.5) * 85;
    motePositions[i * 3] = moteOffsets[i * 3];
    motePositions[i * 3 + 1] = moteOffsets[i * 3 + 1];
    motePositions[i * 3 + 2] = moteOffsets[i * 3 + 2];
    const isLeaf = i % 3 === 0;
    moteColors[i * 3] = isLeaf ? 0.92 : 0.98;
    moteColors[i * 3 + 1] = isLeaf ? 0.72 : 0.95;
    moteColors[i * 3 + 2] = isLeaf ? 0.28 : 0.85;
  }
  const moteGeo = track(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
  const moteMat = track(
    new THREE.PointsMaterial({
      size: 0.38,
      map: rTex.moteGlowMap,
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  group.add(motes);

  // === 9. SCATTERED MILITARY AMMO & MEDKIT SUPPLY CRATES ===
  const pickups: RubezhPickupEntity[] = [];
  const ammoBoxMat = track(new THREE.MeshStandardMaterial({ color: 0x455331, roughness: 0.72, metalness: 0.25 }));
  const ammoLidMat = track(new THREE.MeshStandardMaterial({ color: 0x354026, roughness: 0.65, metalness: 0.35 }));
  const ammoStripeMat = track(new THREE.MeshStandardMaterial({ color: 0xe6a825, roughness: 0.45, metalness: 0.15, emissive: 0x5c3e05, emissiveIntensity: 0.45 }));
  const medBoxMat = track(new THREE.MeshStandardMaterial({ color: 0xedece6, roughness: 0.42, metalness: 0.12 }));
  const medCrossMat = track(new THREE.MeshStandardMaterial({ color: 0xd93628, roughness: 0.35, metalness: 0.05, emissive: 0x6b1008, emissiveIntensity: 0.45 }));
  const ammoBeaconMat = track(
    new THREE.MeshBasicMaterial({ color: 0xf4b942, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })
  );
  const medBeaconMat = track(
    new THREE.MeshBasicMaterial({ color: 0x54e386, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })
  );
  const ammoBodyGeo = track(new THREE.BoxGeometry(0.92, 0.46, 0.56));
  const ammoLidGeo = track(new THREE.BoxGeometry(0.98, 0.1, 0.62));
  const ammoStripeGeo = track(new THREE.BoxGeometry(0.95, 0.08, 0.58));
  const medBodyGeo = track(new THREE.BoxGeometry(0.76, 0.44, 0.54));
  const medCrossHGeo = track(new THREE.BoxGeometry(0.32, 0.04, 0.1));
  const medCrossVGeo = track(new THREE.BoxGeometry(0.1, 0.04, 0.32));
  const padGeo = track(new THREE.CylinderGeometry(0.85, 0.92, 0.06, 12));
  const padMat = track(new THREE.MeshStandardMaterial({ color: 0x454942, roughness: 0.9, metalness: 0.1 }));
  const beaconGeo = track(new THREE.CylinderGeometry(0.36, 0.62, 2.2, 12, 1, true));

  for (const def of RUBEZH_PICKUPS) {
    const py = groundHeightAtRubezh(def.x, def.z);
    const pGroup = new THREE.Group();
    pGroup.position.set(def.x, py, def.z);

    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.y = 0.03;
    pad.receiveShadow = true;
    pGroup.add(pad);

    const crateMesh = new THREE.Group();
    crateMesh.position.y = 0.32;
    if (def.kind === 'ammo') {
      const box = new THREE.Mesh(ammoBodyGeo, ammoBoxMat);
      box.castShadow = castShadows;
      box.receiveShadow = true;
      crateMesh.add(box);
      const lid = new THREE.Mesh(ammoLidGeo, ammoLidMat);
      lid.position.y = 0.25;
      crateMesh.add(lid);
      const stripe = new THREE.Mesh(ammoStripeGeo, ammoStripeMat);
      stripe.position.y = 0.08;
      crateMesh.add(stripe);
    } else {
      const box = new THREE.Mesh(medBodyGeo, medBoxMat);
      box.castShadow = castShadows;
      box.receiveShadow = true;
      crateMesh.add(box);
      const ch = new THREE.Mesh(medCrossHGeo, medCrossMat);
      ch.position.y = 0.23;
      crateMesh.add(ch);
      const cv = new THREE.Mesh(medCrossVGeo, medCrossMat);
      cv.position.y = 0.23;
      crateMesh.add(cv);
    }
    pGroup.add(crateMesh);

    const beacon = new THREE.Mesh(beaconGeo, def.kind === 'ammo' ? ammoBeaconMat : medBeaconMat);
    beacon.position.y = 1.15;
    pGroup.add(beacon);

    group.add(pGroup);
    pickups.push({
      def,
      x: def.x,
      y: py,
      z: def.z,
      group: pGroup,
      crateMesh,
      beacon,
      active: true,
      respawnTimer: 0,
    });
  }

  const update = (dt: number, timeSec: number, camPos: THREE.Vector3, points: ControlPointState[]) => {
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const rig = controlPointRigs.get(pt.id);
      if (rig) rig.updateVisual(pt.owner, pt.progress, pt.contested, timeSec);
    }

    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (!p.active) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          p.active = true;
          p.crateMesh.visible = true;
          p.beacon.visible = true;
        }
      } else {
        p.crateMesh.position.y = 0.34 + Math.sin(timeSec * 2.6 + i * 0.9) * 0.06;
        p.crateMesh.rotation.y = timeSec * 0.7 + i * 0.6;
        p.beacon.rotation.y = -timeSec * 0.5;
      }
    }

    for (let i = 0; i < clouds.length; i++) {
      const cl = clouds[i];
      cl.mesh.position.x += cl.speed * dt;
      if (cl.mesh.position.x > 460) cl.mesh.position.x = -460;
    }

    for (let i = 0; i < smokePuffs.length; i++) {
      const p = smokePuffs[i];
      p.age += dt;
      if (p.age >= p.life) p.age -= p.life;
      const t = p.age / p.life;
      p.sprite.position.set(
        p.srcX + t * p.driftX * 5.0 + Math.sin(timeSec * 0.7 + i) * 0.9,
        p.srcY + t * p.speedY * 5.6,
        p.srcZ + t * p.driftZ * 4.8
      );
      const s = p.scaleBase * (0.65 + t * 2.15);
      p.sprite.scale.set(s * 1.15, s, 1);
      const fadeIn = Math.min(1, t * 5.0);
      const fadeOut = 1 - t;
      p.mat.opacity = p.baseOpacity * fadeIn * fadeOut * fadeOut;
    }

    const attr = moteGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < MOTE_COUNT; i++) {
      let ox = moteOffsets[i * 3] + dt * (1.8 + (i % 5) * 0.35);
      let oy = moteOffsets[i * 3 + 1] - dt * (0.4 + (i % 3) * 0.2);
      let oz = moteOffsets[i * 3 + 2] + Math.sin(timeSec * 0.9 + i) * dt * 1.0;
      if (ox > 42.5) ox -= 85;
      if (ox < -42.5) ox += 85;
      if (oy < 0.4) oy += 11;
      if (oz > 42.5) oz -= 85;
      if (oz < -42.5) oz += 85;
      moteOffsets[i * 3] = ox;
      moteOffsets[i * 3 + 1] = oy;
      moteOffsets[i * 3 + 2] = oz;
      attr.setXYZ(
        i,
        camPos.x + ox,
        Math.max(0.45, camPos.y - 3.0 + oy * 0.75),
        camPos.z + oz
      );
    }
    attr.needsUpdate = true;
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
    group.clear();
  };

  return { group, hitMeshes, controlPointRigs, pickups, update, dispose };
}
