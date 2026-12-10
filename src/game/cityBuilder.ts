import * as THREE from 'three';
import { CityTextures } from './textures';
import {
  BRIDGE_DECK_END_Z,
  BRIDGE_DECK_HEIGHT,
  BRIDGE_DECK_START_Z,
  BRIDGE_RAMP_END_Z,
  BRIDGE_RAMP_START_Z,
  BRIDGE_X,
  EW_ROADS_Z,
  NS_ROADS_X,
  RIVER_CENTER_Z,
  RIVER_MAX_Z,
  RIVER_MIN_Z,
  ROAD_WIDTH,
  groundHeightAt,
} from './cityLayout';
import { BoxCollider, TimeOfDay } from './types';

export interface CityBuildResult {
  cityGroup: THREE.Group;
  colliders: BoxCollider[];
  waterMesh: THREE.Mesh;
  skyUniforms: {
    topColor: { value: THREE.Color };
    horizonColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
  };
  skyscraperEmissiveMaterials: THREE.MeshStandardMaterial[];
  lampHeadMaterial: THREE.MeshStandardMaterial;
  applyTimeOfDay: (mode: TimeOfDay, scene: THREE.Scene, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight) => void;
}

// Deterministic pseudo-random helper so city layout is consistent every session
function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildDominicCity(textures: CityTextures): CityBuildResult {
  const rand = seededRandom(42026);
  const cityGroup = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const skyscraperEmissiveMaterials: THREE.MeshStandardMaterial[] = [];

  // 1. Procedural Gradient Sky Dome
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x2e6bb8) },
    horizonColor: { value: new THREE.Color(0xdbe8f5) },
    bottomColor: { value: new THREE.Color(0x7c8e9e) },
  };
  const skyGeo = new THREE.SphereGeometry(950, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = mix(horizonColor, topColor, pow(max(h, 0.0), 0.55));
        if (h < 0.0) {
          col = mix(horizonColor, bottomColor, min(1.0, -h * 4.0));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  cityGroup.add(skyDome);

  // 2. Surrounding Natural Countryside / Horizon Ground & Coastal Ocean
  const outerGroundMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    roughness: 0.94,
    metalness: 0.0,
    color: 0x89a87a,
  });
  const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.22;
  outerGround.receiveShadow = true;
  cityGroup.add(outerGround);

  // Urban concrete base slab (Split north and south of river so river channel is recessed)
  const urbanBaseMat = new THREE.MeshStandardMaterial({
    color: 0x3b414c,
    roughness: 0.9,
    metalness: 0.05,
  });

  // North city ground: Z in [-250, 62] (length 312, center Z = -94)
  const northSlab = new THREE.Mesh(new THREE.BoxGeometry(500, 1.8, 312), urbanBaseMat);
  northSlab.position.set(0, -0.92, -94);
  northSlab.receiveShadow = true;
  cityGroup.add(northSlab);

  // South city ground: Z in [118, 265] (length 147, center Z = 191.5)
  const southSlab = new THREE.Mesh(new THREE.BoxGeometry(500, 1.8, 147), urbanBaseMat);
  southSlab.position.set(0, -0.92, 191.5);
  southSlab.receiveShadow = true;
  cityGroup.add(southSlab);

  // Distant rolling hills perimeter (natural outdoor horizon, zero floating slab)
  const hillGeo = new THREE.ConeGeometry(70, 26, 7);
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x456b43, roughness: 0.95 });
  const hillPositions: [number, number, number][] = [
    [-360, -340, 1.5], [-180, -370, 1.2], [40, -380, 1.8], [260, -360, 1.3],
    [390, -200, 1.4], [410, 20, 1.1], [390, 230, 1.2],
    [-390, -210, 1.6], [-410, 10, 1.2], [-385, 220, 1.3],
  ];
  hillPositions.forEach(([hx, hz, hs]) => {
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.position.set(hx, 9 * hs, hz);
    hill.scale.set(hs * 1.6, hs, hs * 1.4);
    hill.rotation.y = rand() * Math.PI;
    cityGroup.add(hill);
  });

  // 3. River Channel & Coastal Bay Water
  const waterMat = new THREE.MeshPhysicalMaterial({
    map: textures.water,
    color: 0x26749e,
    roughness: 0.14,
    metalness: 0.2,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(1600, RIVER_MAX_Z - RIVER_MIN_Z + 6), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(0, -1.45, RIVER_CENTER_Z);
  waterMesh.receiveShadow = true;
  cityGroup.add(waterMesh);

  // Southern Coastal Ocean beyond Z = 265
  const oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(1600, 600), waterMat);
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.set(0, -1.45, 565);
  cityGroup.add(oceanMesh);

  // River Seawalls & Safety Railings along Z = 62 and Z = 118 (skipping bridge openings)
  const seawallMat = new THREE.MeshStandardMaterial({ color: 0x7c8594, roughness: 0.82 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ec, roughness: 0.4, metalness: 0.65 });

  const addSeawallSegment = (x1: number, x2: number, z: number) => {
    const len = x2 - x1;
    if (len <= 1) return;
    const cx = (x1 + x2) / 2;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 2.2, 1.4), seawallMat);
    wall.position.set(cx, -0.9, z);
    wall.receiveShadow = true;
    cityGroup.add(wall);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.35), railMat);
    rail.position.set(cx, 0.55, z);
    rail.castShadow = true;
    cityGroup.add(rail);

    colliders.push({
      minX: x1,
      maxX: x2,
      minZ: z - 0.8,
      maxZ: z + 0.8,
      height: 2.5,
      label: 'Seawall',
    });
  };

  // Break seawall around bridge approaches (-90, 0, 90 ± 8.5)
  const gaps = [-90, 0, 90];
  const segments: [number, number][] = [
    [-250, gaps[0] - 8.5],
    [gaps[0] + 8.5, gaps[1] - 8.5],
    [gaps[1] + 8.5, gaps[2] - 8.5],
    [gaps[2] + 8.5, 250],
  ];
  segments.forEach(([x1, x2]) => {
    addSeawallSegment(x1, x2, RIVER_MIN_Z);
    addSeawallSegment(x1, x2, RIVER_MAX_Z);
  });

  // Outer perimeter city boundary guardrails (gentle visual boundary at ±242)
  const addPerimeterBarrier = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    colliders.push({ minX, maxX, minZ, maxZ, height: 3 });
  };
  addPerimeterBarrier(-248, -242, -248, 265);
  addPerimeterBarrier(242, 248, -248, 265);
  addPerimeterBarrier(-248, 248, -248, -242);
  addPerimeterBarrier(-248, 248, 258, 264);

  // Coastal Boardwalk railing at Z = 258
  const boardwalkRail = new THREE.Mesh(new THREE.BoxGeometry(490, 0.85, 0.4), railMat);
  boardwalkRail.position.set(0, 0.45, 258.5);
  cityGroup.add(boardwalkRail);

  // 4. Asphalt Road Network + Lane Markings
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    roughness: 0.78,
    metalness: 0.05,
  });
  const yellowLineMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const whiteLineMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // East-West Roads
  EW_ROADS_Z.forEach((rz) => {
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(460, ROAD_WIDTH), roadMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0.02, rz);
    roadMesh.receiveShadow = true;
    cityGroup.add(roadMesh);

    // Double yellow center line segments (avoid intersections)
    for (let x = -220; x < 220; x += 22) {
      const nearNS = NS_ROADS_X.some((nx) => Math.abs(x + 9 - nx) < 10);
      if (nearNS) continue;
      const line1 = new THREE.Mesh(new THREE.PlaneGeometry(18, 0.18), yellowLineMat);
      line1.rotation.x = -Math.PI / 2;
      line1.position.set(x + 9, 0.035, rz - 0.22);
      cityGroup.add(line1);

      const line2 = new THREE.Mesh(new THREE.PlaneGeometry(18, 0.18), yellowLineMat);
      line2.rotation.x = -Math.PI / 2;
      line2.position.set(x + 9, 0.035, rz + 0.22);
      cityGroup.add(line2);
    }
  });

  // North-South Roads (North side: Z in [-220, 62], South side: Z in [118, 250])
  // Plus side avenues X=-180, 180 stop at Z=0 on north side
  NS_ROADS_X.forEach((rx) => {
    const isBridgeRoad = BRIDGE_X.includes(rx as (typeof BRIDGE_X)[number]);
    // North stretch
    const nStart = -220;
    const nEnd = isBridgeRoad ? BRIDGE_RAMP_START_Z : 58;
    const nLen = nEnd - nStart;
    const nMesh = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, nLen), roadMat);
    nMesh.rotation.x = -Math.PI / 2;
    nMesh.position.set(rx, 0.022, (nStart + nEnd) / 2);
    nMesh.receiveShadow = true;
    cityGroup.add(nMesh);

    // Centerlines north
    for (let z = nStart + 4; z < nEnd - 8; z += 22) {
      const nearEW = EW_ROADS_Z.some((ez) => Math.abs(z + 9 - ez) < 10);
      if (nearEW) continue;
      const l1 = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 18), yellowLineMat);
      l1.rotation.x = -Math.PI / 2;
      l1.position.set(rx - 0.22, 0.038, z + 9);
      cityGroup.add(l1);
      const l2 = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 18), yellowLineMat);
      l2.rotation.x = -Math.PI / 2;
      l2.position.set(rx + 0.22, 0.038, z + 9);
      cityGroup.add(l2);
    }

    // South stretch
    const sStart = isBridgeRoad ? BRIDGE_RAMP_END_Z : 124;
    const sEnd = 248;
    const sLen = sEnd - sStart;
    const sMesh = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, sLen), roadMat);
    sMesh.rotation.x = -Math.PI / 2;
    sMesh.position.set(rx, 0.022, (sStart + sEnd) / 2);
    sMesh.receiveShadow = true;
    cityGroup.add(sMesh);

    for (let z = sStart + 4; z < sEnd - 8; z += 22) {
      const nearEW = EW_ROADS_Z.some((ez) => Math.abs(z + 9 - ez) < 10);
      if (nearEW) continue;
      const l1 = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 18), yellowLineMat);
      l1.rotation.x = -Math.PI / 2;
      l1.position.set(rx - 0.22, 0.038, z + 9);
      cityGroup.add(l1);
      const l2 = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 18), yellowLineMat);
      l2.rotation.x = -Math.PI / 2;
      l2.position.set(rx + 0.22, 0.038, z + 9);
      cityGroup.add(l2);
    }
  });

  // Crosswalk stripes at main intersections
  const crosswalkGeo = new THREE.PlaneGeometry(0.85, 3.2);
  NS_ROADS_X.forEach((rx) => {
    EW_ROADS_Z.forEach((rz) => {
      for (let i = -3; i <= 3; i++) {
        const cwN = new THREE.Mesh(crosswalkGeo, whiteLineMat);
        cwN.rotation.x = -Math.PI / 2;
        cwN.position.set(rx + i * 1.9, 0.04, rz - 9.8);
        cityGroup.add(cwN);

        const cwS = new THREE.Mesh(crosswalkGeo, whiteLineMat);
        cwS.rotation.x = -Math.PI / 2;
        cwS.position.set(rx + i * 1.9, 0.04, rz + 9.8);
        cityGroup.add(cwS);
      }
    });
  });

  // 5. Three Detailed 3D Bridges over Dominic River (X = -90, 0, 90)
  const bridgeDeckMat = new THREE.MeshStandardMaterial({
    map: textures.bridgeDeck,
    roughness: 0.72,
    metalness: 0.12,
  });
  const pylonMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.25 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.75 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.8 });

  BRIDGE_X.forEach((bx, bIdx) => {
    const bridgeGroup = new THREE.Group();
    const segCount = 24;
    const zMin = BRIDGE_RAMP_START_Z;
    const zMax = BRIDGE_RAMP_END_Z;
    const dz = (zMax - zMin) / segCount;

    // Build smooth deck ribbon matching groundHeightAt(bx, z)
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const halfW = ROAD_WIDTH / 2 + 0.6;

    for (let i = 0; i <= segCount; i++) {
      const z = zMin + i * dz;
      const y = groundHeightAt(bx, z) + 0.04;
      positions.push(bx - halfW, y, z);
      positions.push(bx + halfW, y, z);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, (i / segCount) * 4, 1, (i / segCount) * 4);
      if (i < segCount) {
        const base = i * 2;
        indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }
    const deckGeo = new THREE.BufferGeometry();
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    deckGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    deckGeo.setIndex(indices);
    deckGeo.computeVertexNormals();

    const deckMesh = new THREE.Mesh(deckGeo, bridgeDeckMat);
    deckMesh.receiveShadow = true;
    deckMesh.castShadow = true;
    bridgeGroup.add(deckMesh);

    // Side structural girder curbs + guardrails + colliders along bridge
    for (let i = 0; i < segCount; i++) {
      const z1 = zMin + i * dz;
      const z2 = z1 + dz;
      const y1 = groundHeightAt(bx, z1);
      const y2 = groundHeightAt(bx, z2);
      const yMid = (y1 + y2) / 2;
      const pitch = Math.atan2(y2 - y1, dz);
      const segLen = Math.hypot(dz, y2 - y1) + 0.1;

      [-halfW + 0.35, halfW - 0.35].forEach((offsetX) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.15, segLen), pylonMat);
        rail.position.set(bx + offsetX, yMid + 0.45, (z1 + z2) / 2);
        rail.rotation.x = -pitch;
        rail.castShadow = true;
        bridgeGroup.add(rail);
      });
    }

    // Bridge side guardrail colliders so cars cannot drive off into the river
    colliders.push({
      minX: bx - halfW - 0.6,
      maxX: bx - halfW + 0.6,
      minZ: zMin + 1,
      maxZ: zMax - 1,
      height: 10,
    });
    colliders.push({
      minX: bx + halfW - 0.6,
      maxX: bx + halfW + 0.6,
      minZ: zMin + 1,
      maxZ: zMax - 1,
      height: 10,
    });

    // Support piers under the flat span
    [BRIDGE_DECK_START_Z + 4, BRIDGE_DECK_END_Z - 4].forEach((pz) => {
      [-halfW + 1.5, halfW - 1.5].forEach((pxOff) => {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, 8.5, 2.6), seawallMat);
        pier.position.set(bx + pxOff, 1.0, pz);
        pier.castShadow = true;
        bridgeGroup.add(pier);
      });
    });

    // Architectural Bridge Signature Superstructure
    if (bIdx === 1) {
      // CENTER: Grand Cable-Stayed Bridge (X = 0)
      const pylonZPositions = [BRIDGE_DECK_START_Z + 5, BRIDGE_DECK_END_Z - 5];
      pylonZPositions.forEach((pz) => {
        // Twin inclined pylon towers
        [-halfW + 0.4, halfW - 0.4].forEach((pxOff) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(1.5, 34, 2.2), pylonMat);
          leg.position.set(bx + pxOff, BRIDGE_DECK_HEIGHT + 15, pz);
          leg.castShadow = true;
          bridgeGroup.add(leg);
        });
        // Upper crossbeams
        const cross1 = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 1.8, 1.8), pylonMat);
        cross1.position.set(bx, BRIDGE_DECK_HEIGHT + 29, pz);
        bridgeGroup.add(cross1);

        const cross2 = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 1.4, 1.5), pylonMat);
        cross2.position.set(bx, BRIDGE_DECK_HEIGHT + 18, pz);
        bridgeGroup.add(cross2);

        // Tension cables fanning to deck
        const anchorOffsets = [-22, -15, -8, 8, 15, 22];
        anchorOffsets.forEach((azOff) => {
          const targetZ = pz + azOff;
          const targetY = groundHeightAt(bx, targetZ) + 0.5;
          const topY = BRIDGE_DECK_HEIGHT + 28.5;
          [-halfW + 0.4, halfW - 0.4].forEach((pxOff) => {
            const start = new THREE.Vector3(bx + pxOff, topY, pz);
            const end = new THREE.Vector3(bx + pxOff, targetY, targetZ);
            const dist = start.distanceTo(end);
            const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, dist, 6), cableMat);
            cable.position.copy(start).lerp(end, 0.5);
            cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
            bridgeGroup.add(cable);
          });
        });
      });
    } else if (bIdx === 0) {
      // WEST: Parabolic Steel Arch Bridge (X = -90)
      const archSteps = 12;
      const zStart = BRIDGE_DECK_START_Z;
      const zEnd = BRIDGE_DECK_END_Z;
      for (let i = 0; i < archSteps; i++) {
        const t1 = i / archSteps;
        const t2 = (i + 1) / archSteps;
        const z1 = THREE.MathUtils.lerp(zStart, zEnd, t1);
        const z2 = THREE.MathUtils.lerp(zStart, zEnd, t2);
        const y1 = BRIDGE_DECK_HEIGHT + Math.sin(t1 * Math.PI) * 14;
        const y2 = BRIDGE_DECK_HEIGHT + Math.sin(t2 * Math.PI) * 14;

        [-halfW + 0.4, halfW - 0.4].forEach((pxOff) => {
          const p1 = new THREE.Vector3(bx + pxOff, y1, z1);
          const p2 = new THREE.Vector3(bx + pxOff, y2, z2);
          const len = p1.distanceTo(p2);
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, len + 0.2), steelMat);
          beam.position.copy(p1).lerp(p2, 0.5);
          beam.lookAt(p2);
          bridgeGroup.add(beam);

          if (i > 0 && i % 2 === 0) {
            const h = y1 - BRIDGE_DECK_HEIGHT;
            const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, h, 6), cableMat);
            rod.position.set(bx + pxOff, BRIDGE_DECK_HEIGHT + h / 2, z1);
            bridgeGroup.add(rod);
          }
        });
      }
    } else {
      // EAST: Steel Truss Viaduct (X = 90)
      const trussCount = 6;
      const span = BRIDGE_DECK_END_Z - BRIDGE_DECK_START_Z;
      const step = span / trussCount;
      for (let i = 0; i < trussCount; i++) {
        const z1 = BRIDGE_DECK_START_Z + i * step;
        [-halfW + 0.4, halfW - 0.4].forEach((pxOff) => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 5.5, 0.7), steelMat);
          post.position.set(bx + pxOff, BRIDGE_DECK_HEIGHT + 2.75, z1);
          bridgeGroup.add(post);

          const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.65, step), steelMat);
          topRail.position.set(bx + pxOff, BRIDGE_DECK_HEIGHT + 5.5, z1 + step / 2);
          bridgeGroup.add(topRail);
        });
      }
    }

    cityGroup.add(bridgeGroup);
  });

  // 6. City Blocks: Sidewalks, Skyscrapers, Shops, Houses, and Parks
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    roughness: 0.88,
    metalness: 0.02,
  });

  // Pre-build reusable materials for buildings
  const glassMaterials = textures.skyscraperGlass.map((map, idx) => {
    const mat = new THREE.MeshStandardMaterial({
      map,
      emissiveMap: textures.skyscraperEmissive[idx],
      emissive: new THREE.Color(0xffdfa8),
      emissiveIntensity: 0.25,
      roughness: 0.24,
      metalness: 0.68,
    });
    skyscraperEmissiveMaterials.push(mat);
    return mat;
  });

  const podiumMaterials = [
    new THREE.MeshStandardMaterial({ color: 0x333c48, roughness: 0.65, metalness: 0.25 }),
    new THREE.MeshStandardMaterial({ color: 0x4b4743, roughness: 0.72, metalness: 0.15 }),
    new THREE.MeshStandardMaterial({ color: 0x242c37, roughness: 0.55, metalness: 0.35 }),
  ];

  const roofTrimMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.65 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xff3b30,
    emissiveIntensity: 1.5,
  });

  const buildSkyscraper = (cx: number, cz: number, w: number, d: number, height: number, styleIdx: number) => {
    const g = new THREE.Group();
    const podiumH = Math.min(10, height * 0.18);
    const podiumMat = podiumMaterials[styleIdx % podiumMaterials.length];
    const glassMat = glassMaterials[styleIdx % glassMaterials.length];

    // 1. Podium base
    const podium = new THREE.Mesh(new THREE.BoxGeometry(w, podiumH, d), podiumMat);
    podium.position.set(cx, podiumH / 2, cz);
    podium.castShadow = true;
    podium.receiveShadow = true;
    g.add(podium);

    // 2. Main tower shaft
    const shaftW = w * 0.86;
    const shaftD = d * 0.86;
    const shaftH = height * 0.66;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(shaftW, shaftH, shaftD), glassMat);
    shaft.position.set(cx, podiumH + shaftH / 2, cz);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    g.add(shaft);

    // 3. Upper setback crown
    const crownW = shaftW * 0.74;
    const crownD = shaftD * 0.74;
    const crownH = height * 0.22;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(crownW, crownH, crownD), glassMat);
    crown.position.set(cx, podiumH + shaftH + crownH / 2, cz);
    crown.castShadow = true;
    g.add(crown);

    // 4. Parapet trim & rooftop mechanical penthouse
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(crownW + 0.6, 0.9, crownD + 0.6), roofTrimMat);
    parapet.position.set(cx, podiumH + shaftH + crownH + 0.45, cz);
    g.add(parapet);

    const pent = new THREE.Mesh(new THREE.BoxGeometry(crownW * 0.48, 3.2, crownD * 0.48), podiumMat);
    pent.position.set(cx, podiumH + shaftH + crownH + 2.0, cz);
    g.add(pent);

    // 5. Spire on tallest towers
    if (height > 62) {
      const spireH = 12 + rand() * 8;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.38, spireH, 8), roofTrimMat);
      spire.position.set(cx, podiumH + shaftH + crownH + 3.6 + spireH / 2, cz);
      g.add(spire);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), beaconMat);
      beacon.position.set(cx, podiumH + shaftH + crownH + 3.6 + spireH, cz);
      g.add(beacon);
    }

    cityGroup.add(g);
    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      height,
      label: 'Skyscraper',
    });
  };

  // Shop materials
  const shopWallMat = new THREE.MeshStandardMaterial({
    map: textures.shopFront,
    roughness: 0.62,
    metalness: 0.15,
  });
  const awningColors = [0xd9383a, 0x0284c7, 0xd97706, 0x059669, 0x7c3aed];
  const awningMats = awningColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0.02 }),
  );

  const buildShopBlock = (cx: number, cz: number, w: number, d: number, floors: number, awningIdx: number) => {
    const g = new THREE.Group();
    const h = 4.6 + floors * 3.8;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), shopWallMat);
    body.position.set(cx, h / 2, cz);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.6, d + 0.5), roofTrimMat);
    roof.position.set(cx, h + 0.3, cz);
    g.add(roof);

    // Colorful front & back awnings
    const awningMat = awningMats[awningIdx % awningMats.length];
    [-d / 2 - 1.1, d / 2 + 1.1].forEach((zOff, idx) => {
      const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 0.28, 2.2), awningMat);
      awning.position.set(cx, 3.6, cz + zOff);
      awning.rotation.x = idx === 0 ? -0.25 : 0.25;
      awning.castShadow = true;
      g.add(awning);
    });

    cityGroup.add(g);
    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      height: h,
      label: 'Shop',
    });
  };

  // Suburban House builder
  const houseWallMat = new THREE.MeshStandardMaterial({
    map: textures.residentialWall,
    roughness: 0.84,
  });
  const roofPalettes = [0x7c2d12, 0x334155, 0x475569, 0x78350f].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 }),
  );
  const houseTintMats = [0xe7dfd3, 0xdbe4ea, 0xebd9c5, 0xd7e3d4].map(
    (c) => new THREE.MeshStandardMaterial({ map: textures.residentialWall, color: c, roughness: 0.84 }),
  );
  const garageDoorMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.2 });

  const buildHouse = (cx: number, cz: number, w: number, d: number, rotY: number, idx: number) => {
    const g = new THREE.Group();
    const h = 5.2 + (idx % 2) * 1.4;
    const wallMat = houseTintMats[idx % houseTintMats.length] || houseWallMat;
    const roofMat = roofPalettes[idx % roofPalettes.length];

    // Main house body
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.set(0, h / 2, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Pitched pyramidal/hip roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 3.6, 4), roofMat);
    roof.position.set(0, h + 1.8, 0);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    g.add(roof);

    // Front porch overhang
    const porch = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, 0.35, 2.2), roofMat);
    porch.position.set(-w * 0.18, 2.9, d / 2 + 1.1);
    g.add(porch);

    // Garage door accent
    const garage = new THREE.Mesh(new THREE.BoxGeometry(w * 0.34, 2.6, 0.25), garageDoorMat);
    garage.position.set(w * 0.24, 1.3, d / 2 + 0.12);
    g.add(garage);

    // Chimney
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.8, 1.1), podiumMaterials[1]);
    chimney.position.set(-w * 0.28, h + 1.6, -d * 0.15);
    g.add(chimney);

    g.position.set(cx, 0, cz);
    g.rotation.y = rotY;
    cityGroup.add(g);

    const halfW = rotY % Math.PI === 0 ? w / 2 : d / 2;
    const halfD = rotY % Math.PI === 0 ? d / 2 : w / 2;
    colliders.push({
      minX: cx - halfW,
      maxX: cx + halfW,
      minZ: cz - halfD,
      maxZ: cz + halfD,
      height: h + 3,
      label: 'House',
    });
  };

  // Block definitions
  // X columns: [-168,-102], [-78,-12], [12,78], [102,168]
  // Z rows: [-168,-102], [-78,-12], [12,52], [128,168], [192,246]
  const colBounds: [number, number][] = [
    [-168, -102],
    [-78, -12],
    [12, 78],
    [102, 168],
  ];
  const rowBounds: [number, number][] = [
    [-168, -102],
    [-78, -12],
    [12, 52],
    [128, 168],
    [192, 246],
  ];

  // Collect instanced prop transforms (trees + streetlamps)
  const treeTransforms: { x: number; z: number; scale: number; tint: THREE.Color }[] = [];
  const lampTransforms: { x: number; y: number; z: number; rotY: number }[] = [];

  const grassMat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    roughness: 0.92,
  });
  const pathMat = new THREE.MeshStandardMaterial({
    map: textures.parkPath,
    roughness: 0.88,
  });

  const buildParkBlock = (minX: number, maxX: number, minZ: number, maxZ: number, withFountain: boolean) => {
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const w = maxX - minX;
    const d = maxZ - minZ;

    // Lawn
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(w - 2, 0.22, d - 2), grassMat);
    lawn.position.set(cx, 0.12, cz);
    lawn.receiveShadow = true;
    cityGroup.add(lawn);

    // Cross stone footpaths
    const pathNS = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.25, d - 2), pathMat);
    pathNS.position.set(cx, 0.13, cz);
    pathNS.receiveShadow = true;
    cityGroup.add(pathNS);

    const pathEW = new THREE.Mesh(new THREE.BoxGeometry(w - 2, 0.25, 4.5), pathMat);
    pathEW.position.set(cx, 0.13, cz);
    pathEW.receiveShadow = true;
    cityGroup.add(pathEW);

    if (withFountain) {
      const plaza = new THREE.Mesh(new THREE.CylinderGeometry(11, 11.4, 0.3, 28), pathMat);
      plaza.position.set(cx, 0.15, cz);
      plaza.receiveShadow = true;
      cityGroup.add(plaza);

      // Fountain stone basin
      const basinOuter = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 1.0, 24), pylonMat);
      basinOuter.position.set(cx, 0.65, cz);
      basinOuter.castShadow = true;
      cityGroup.add(basinOuter);

      const basinWater = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 0.85, 24), waterMat);
      basinWater.position.set(cx, 0.72, cz);
      cityGroup.add(basinWater);

      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 3.4, 16), pylonMat);
      column.position.set(cx, 1.9, cz);
      column.castShadow = true;
      cityGroup.add(column);

      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 1.1, 0.65, 20), pylonMat);
      bowl.position.set(cx, 3.1, cz);
      cityGroup.add(bowl);

      colliders.push({
        minX: cx - 5.4,
        maxX: cx + 5.4,
        minZ: cz - 5.4,
        maxZ: cz + 5.4,
        height: 4,
        label: 'Fountain',
      });
    }

    // Perimeter trees inside park quadrants
    const margin = 8;
    for (let i = 0; i < 18; i++) {
      const tx = THREE.MathUtils.lerp(minX + margin, maxX - margin, rand());
      const tz = THREE.MathUtils.lerp(minZ + margin, maxZ - margin, rand());
      // Keep off footpaths & center fountain
      if (Math.abs(tx - cx) < 5.5 || Math.abs(tz - cz) < 5.5) continue;
      if (withFountain && Math.hypot(tx - cx, tz - cz) < 13) continue;
      treeTransforms.push({
        x: tx,
        z: tz,
        scale: 0.85 + rand() * 0.45,
        tint: new THREE.Color().setHSL(0.28 + (rand() - 0.5) * 0.05, 0.48, 0.36 + rand() * 0.14),
      });
    }
  };

  let styleCounter = 0;
  rowBounds.forEach(([z1, z2], rIdx) => {
    colBounds.forEach(([x1, x2], cIdx) => {
      const cx = (x1 + x2) / 2;
      const cz = (z1 + z2) / 2;
      const bw = x2 - x1;
      const bd = z2 - z1;

      // Sidewalk pad for every city block
      const sw = new THREE.Mesh(new THREE.BoxGeometry(bw + 4, 0.16, bd + 4), sidewalkMat);
      sw.position.set(cx, 0.08, cz);
      sw.receiveShadow = true;
      cityGroup.add(sw);

      // Assign districts
      const isCentralPark = rIdx === 1 && cIdx === 0;
      const isWestRiverPark = rIdx === 2 && cIdx === 0;
      const isSouthHarborPark = rIdx === 3 && cIdx === 3;

      if (isCentralPark) {
        buildParkBlock(x1, x2, z1, z2, true);
        return;
      }
      if (isWestRiverPark || isSouthHarborPark) {
        buildParkBlock(x1, x2, z1, z2, false);
        return;
      }

      // Row 0 & Row 1 (cols 1, 2, 3): Downtown Financial Core Skyscrapers!
      if ((rIdx === 0 && cIdx >= 1) || (rIdx === 1 && cIdx >= 1)) {
        // 2x2 or 2x1 towers per block with alley courtyard
        const subPositions: [number, number, number, number][] = [
          [cx - 15, cz - 15, 24, 24],
          [cx + 15, cz - 15, 24, 24],
          [cx - 15, cz + 15, 24, 24],
          [cx + 15, cz + 15, 24, 24],
        ];
        subPositions.forEach(([sx, sz, tw, td]) => {
          const isTallCore = cIdx === 2 || rIdx === 0;
          const height = isTallCore ? 48 + rand() * 58 : 30 + rand() * 34;
          buildSkyscraper(sx, sz, tw, td, height, styleCounter++);
        });
        return;
      }

      // Row 0 Col 0: Westgate Mid-rise Apartments + Boutique Corner
      if (rIdx === 0 && cIdx === 0) {
        buildSkyscraper(cx - 15, cz - 15, 22, 22, 26, styleCounter++);
        buildSkyscraper(cx + 15, cz - 15, 22, 22, 22, styleCounter++);
        buildHouse(cx - 16, cz + 15, 16, 14, 0, styleCounter++);
        buildHouse(cx + 16, cz + 15, 16, 14, 0, styleCounter++);
        return;
      }

      // Row 2 (Harborview Waterfront Shops & Cafes)
      if (rIdx === 2) {
        buildShopBlock(cx - 16, cz, 24, 24, 2 + (styleCounter % 2), styleCounter++);
        buildShopBlock(cx + 16, cz, 24, 24, 1 + (styleCounter % 3), styleCounter++);
        // Boulevard trees between shops
        treeTransforms.push({
          x: cx,
          z: cz - 14,
          scale: 0.9,
          tint: new THREE.Color(0x4b8b43),
        });
        treeTransforms.push({
          x: cx,
          z: cz + 14,
          scale: 0.95,
          tint: new THREE.Color(0x52964a),
        });
        return;
      }

      // Row 3 & Row 4: Oakwood Suburbs (Detailed Houses + Yards + Corner Shops)
      if (rIdx >= 3) {
        const yardLawn = new THREE.Mesh(new THREE.BoxGeometry(bw - 2, 0.18, bd - 2), grassMat);
        yardLawn.position.set(cx, 0.1, cz);
        yardLawn.receiveShadow = true;
        cityGroup.add(yardLawn);

        if (rIdx === 3 && cIdx === 1) {
          // Neighborhood corner shops on south riverfront
          buildShopBlock(cx - 16, cz, 22, 20, 1, styleCounter++);
          buildHouse(cx + 16, cz, 16, 14, Math.PI, styleCounter++);
        } else {
          const zOffsets = bd > 46 ? [-13, 13] : [0];
          zOffsets.forEach((zOff) => {
            [-17, 17].forEach((xOff) => {
              buildHouse(cx + xOff, cz + zOff, 16, 13, zOff < 0 ? Math.PI : 0, styleCounter++);
            });
          });
          // Yard trees
          treeTransforms.push({
            x: cx,
            z: cz,
            scale: 0.9 + rand() * 0.25,
            tint: new THREE.Color(0x4f8a47),
          });
        }
      }
    });
  });

  // Add Avenue Boulevard Trees along major sidewalks
  [-135, -45, 45, 135].forEach((pos) => {
    treeTransforms.push({ x: pos, z: -9.8, scale: 0.82, tint: new THREE.Color(0x538f47) });
    treeTransforms.push({ x: pos, z: 170.2, scale: 0.85, tint: new THREE.Color(0x4a8240) });
  });

  // 7. Instanced Trees (2 draw calls total for ~110 trees!)
  if (treeTransforms.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.2, 7);
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4031, roughness: 0.92 });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeTransforms.length);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;

    const canopyGeo = new THREE.IcosahedronGeometry(2.5, 1);
    canopyGeo.translate(0, 4.4, 0);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, treeTransforms.length);
    canopyInst.castShadow = true;
    canopyInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    treeTransforms.forEach((t, idx) => {
      dummy.position.set(t.x, 0, t.z);
      dummy.rotation.set(0, (idx * 1.7) % Math.PI, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);
      canopyInst.setMatrixAt(idx, dummy.matrix);
      canopyInst.setColorAt(idx, t.tint);
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    canopyInst.computeBoundingSphere();
    cityGroup.add(trunkInst);
    cityGroup.add(canopyInst);
  }

  // 8. Instanced Streetlamps along roads and bridges
  for (let z = -205; z <= 225; z += 45) {
    if (z > RIVER_MIN_Z - 6 && z < RIVER_MAX_Z + 6) continue;
    NS_ROADS_X.forEach((rx) => {
      if (EW_ROADS_Z.some((ez) => Math.abs(z - ez) < 12)) return;
      lampTransforms.push({ x: rx - 9.2, y: groundHeightAt(rx, z), z, rotY: Math.PI / 2 });
      lampTransforms.push({ x: rx + 9.2, y: groundHeightAt(rx, z), z, rotY: -Math.PI / 2 });
    });
  }
  // Bridge lamps
  BRIDGE_X.forEach((bx) => {
    [70, 90, 110].forEach((bz) => {
      lampTransforms.push({ x: bx - 8.4, y: BRIDGE_DECK_HEIGHT, z: bz, rotY: Math.PI / 2 });
      lampTransforms.push({ x: bx + 8.4, y: BRIDGE_DECK_HEIGHT, z: bz, rotY: -Math.PI / 2 });
    });
  });

  const lampHeadMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff3d1,
    emissive: 0xffd27d,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });

  if (lampTransforms.length > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.4, 6);
    poleGeo.translate(0, 3.2, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 });
    const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampTransforms.length);

    const headGeo = new THREE.BoxGeometry(0.95, 0.22, 0.45);
    headGeo.translate(0.45, 6.4, 0);
    const headInst = new THREE.InstancedMesh(headGeo, lampHeadMaterial, lampTransforms.length);

    const dummy = new THREE.Object3D();
    lampTransforms.forEach((l, idx) => {
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(0, l.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(idx, dummy.matrix);
      headInst.setMatrixAt(idx, dummy.matrix);
    });
    poleInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    poleInst.computeBoundingSphere();
    headInst.computeBoundingSphere();
    cityGroup.add(poleInst);
    cityGroup.add(headInst);
  }

  // Time of Day Lighting Presets
  const applyTimeOfDay = (
    mode: TimeOfDay,
    scene: THREE.Scene,
    sun: THREE.DirectionalLight,
    hemi: THREE.HemisphereLight,
  ) => {
    if (mode === 'golden') {
      skyUniforms.topColor.value.setHex(0x285696);
      skyUniforms.horizonColor.value.setHex(0xf3cba5);
      skyUniforms.bottomColor.value.setHex(0x6b605c);
      scene.fog = new THREE.Fog(0xebd2b9, 170, 620);
      sun.color.setHex(0xffd29d);
      sun.intensity = 2.3;
      hemi.color.setHex(0x9bc4f0);
      hemi.groundColor.setHex(0x52453b);
      hemi.intensity = 0.85;
      skyscraperEmissiveMaterials.forEach((m) => (m.emissiveIntensity = 0.48));
      lampHeadMaterial.emissiveIntensity = 1.1;
    } else if (mode === 'noon') {
      skyUniforms.topColor.value.setHex(0x1f6fd4);
      skyUniforms.horizonColor.value.setHex(0xcbe2f7);
      skyUniforms.bottomColor.value.setHex(0x8295a6);
      scene.fog = new THREE.Fog(0xcbe2f7, 190, 650);
      sun.color.setHex(0xfff8eb);
      sun.intensity = 2.4;
      hemi.color.setHex(0x9bd0ff);
      hemi.groundColor.setHex(0x4a5248);
      hemi.intensity = 0.9;
      skyscraperEmissiveMaterials.forEach((m) => (m.emissiveIntensity = 0.12));
      lampHeadMaterial.emissiveIntensity = 0.25;
    } else {
      // Twilight Neon
      skyUniforms.topColor.value.setHex(0x0b152c);
      skyUniforms.horizonColor.value.setHex(0x30395c);
      skyUniforms.bottomColor.value.setHex(0x131926);
      scene.fog = new THREE.Fog(0x252d47, 140, 540);
      sun.color.setHex(0xa8c5ff);
      sun.intensity = 1.1;
      hemi.color.setHex(0x54689c);
      hemi.groundColor.setHex(0x1d2330);
      hemi.intensity = 0.72;
      skyscraperEmissiveMaterials.forEach((m) => (m.emissiveIntensity = 1.15));
      lampHeadMaterial.emissiveIntensity = 2.1;
    }
  };

  return {
    cityGroup,
    colliders,
    waterMesh,
    skyUniforms,
    skyscraperEmissiveMaterials,
    lampHeadMaterial,
    applyTimeOfDay,
  };
}
