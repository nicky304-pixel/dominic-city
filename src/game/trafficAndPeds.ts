import * as THREE from 'three';
import {
  BRIDGE_X,
  EW_ROADS_Z,
  NS_ROADS_X,
  RIVER_MAX_Z,
  RIVER_MIN_Z,
  groundHeightAt,
} from './cityLayout';
import { CityTextures } from './textures';

type Dir = 'N' | 'S' | 'E' | 'W';

export interface TrafficCar {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  x: number;
  y: number;
  z: number;
  dir: Dir;
  speed: number;
  targetSpeed: number;
  lastIntersectionKey: string;
}

export interface Pedestrian {
  group: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  x: number;
  z: number;
  axis: 'x' | 'z';
  sign: 1 | -1;
  minBound: number;
  maxBound: number;
  speed: number;
  phase: number;
}

export interface TrafficPedSystem {
  group: THREE.Group;
  cars: TrafficCar[];
  pedestrians: Pedestrian[];
  update: (dt: number, playerX: number, playerZ: number) => void;
}

const LANE_OFFSET = 3.8;

function dirToVec(dir: Dir): [number, number] {
  switch (dir) {
    case 'N': return [0, -1];
    case 'S': return [0, 1];
    case 'E': return [1, 0];
    case 'W': return [-1, 0];
  }
}

function dirToRotY(dir: Dir): number {
  switch (dir) {
    case 'N': return Math.PI;
    case 'S': return 0;
    case 'E': return Math.PI / 2;
    case 'W': return -Math.PI / 2;
  }
}

function canGoDirection(rx: number, rz: number, dir: Dir): boolean {
  const isBridgeX = BRIDGE_X.includes(rx as (typeof BRIDGE_X)[number]);
  if (dir === 'N') {
    if (rz <= -180) return false;
    if (rz === 180 && !isBridgeX) return false; // Need bridge to go north from Z=180
    return true;
  }
  if (dir === 'S') {
    if (rz >= 180) return false;
    if (rz === 0 && !isBridgeX) return false; // Need bridge to go south from Z=0
    return true;
  }
  if (dir === 'E') {
    return rx < 180;
  }
  if (dir === 'W') {
    return rx > -180;
  }
  return false;
}

function buildTrafficCarMesh(color: number, isTaxi: boolean, textures: CityTextures): { group: THREE.Group; wheels: THREE.Mesh[] } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.45,
    roughness: 0.3,
    clearcoat: 0.7,
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0x16202e,
    roughness: 0.15,
    metalness: 0.3,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.88 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfef08a, emissiveIntensity: 0.9 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xdc2626, emissiveIntensity: 0.7 });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.56, 4.15), bodyMat);
  lower.position.y = 0.52;
  lower.castShadow = true;
  lower.receiveShadow = true;
  group.add(lower);

  const upper = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.52, 2.05), cabinMat);
  upper.position.set(0, 1.04, -0.1);
  upper.castShadow = true;
  group.add(upper);

  if (isTaxi) {
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.18, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfacc15, emissiveIntensity: 0.8 }),
    );
    sign.position.set(0, 1.38, 0.05);
    group.add(sign);
  }

  // Headlights & Taillights
  [-0.6, 0.6].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), headMat);
    hl.position.set(lx, 0.55, 2.08);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), tailMat);
    tl.position.set(lx, 0.6, -2.08);
    group.add(tl);
  });

  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelCoords: [number, number][] = [
    [-0.92, 1.25],
    [0.92, 1.25],
    [-0.92, -1.25],
    [0.92, -1.25],
  ];
  wheelCoords.forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(wx, 0.34, wz);
    group.add(w);
    wheels.push(w);
  });

  const shadowGeo = new THREE.PlaneGeometry(2.3, 4.6);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );
  shadow.position.y = 0.025;
  group.add(shadow);

  return { group, wheels };
}

export function createTrafficAndPedestrians(textures: CityTextures): TrafficPedSystem {
  const group = new THREE.Group();
  const cars: TrafficCar[] = [];
  const pedestrians: Pedestrian[] = [];

  // Spawn 16 Traffic Cars distributed cleanly across avenues
  const carColors = [0xfbbf24, 0xe2e8f0, 0x3b82f6, 0x64748b, 0x10b981, 0xef4444, 0x1e293b, 0xf8fafc];
  const initialRoutes: { x: number; z: number; dir: Dir }[] = [
    { x: -180 + LANE_OFFSET, z: -140, dir: 'N' },
    { x: -90 - LANE_OFFSET, z: -130, dir: 'S' },
    { x: 0 + LANE_OFFSET, z: -145, dir: 'N' },
    { x: 90 - LANE_OFFSET, z: -120, dir: 'S' },
    { x: 180 + LANE_OFFSET, z: -45, dir: 'N' },
    { x: -90 - LANE_OFFSET, z: 50, dir: 'S' },
    { x: 0 + LANE_OFFSET, z: 120, dir: 'N' },
    { x: 90 - LANE_OFFSET, z: 85, dir: 'S' },
    { x: -140, z: 0 + LANE_OFFSET, dir: 'E' },
    { x: 45, z: 0 - LANE_OFFSET, dir: 'W' },
    { x: -45, z: -90 + LANE_OFFSET, dir: 'E' },
    { x: 135, z: -90 - LANE_OFFSET, dir: 'W' },
    { x: -135, z: -180 + LANE_OFFSET, dir: 'E' },
    { x: 45, z: -180 - LANE_OFFSET, dir: 'W' },
    { x: -45, z: 180 + LANE_OFFSET, dir: 'E' },
    { x: 135, z: 180 - LANE_OFFSET, dir: 'W' },
  ];

  initialRoutes.forEach((route, idx) => {
    const color = carColors[idx % carColors.length];
    const isTaxi = idx % 4 === 0;
    const { group: carMesh, wheels } = buildTrafficCarMesh(color, isTaxi, textures);
    const y = groundHeightAt(route.x, route.z);
    carMesh.position.set(route.x, y, route.z);
    carMesh.rotation.y = dirToRotY(route.dir);
    group.add(carMesh);

    cars.push({
      group: carMesh,
      wheels,
      x: route.x,
      y,
      z: route.z,
      dir: route.dir,
      speed: 11 + (idx % 4) * 1.5,
      targetSpeed: 12 + (idx % 4) * 1.5,
      lastIntersectionKey: '',
    });
  });

  // Spawn 22 Pedestrians on sidewalks & park footpaths
  const jacketColors = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899, 0x14b8a6, 0xe2e8f0];
  const torsoGeo = new THREE.BoxGeometry(0.4, 0.52, 0.22);
  const headGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  const limbGeo = new THREE.BoxGeometry(0.13, 0.48, 0.13);
  const legGeo = new THREE.BoxGeometry(0.15, 0.68, 0.16);
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdca583, roughness: 0.7 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });

  const pedPaths: { x: number; z: number; axis: 'x' | 'z'; min: number; max: number }[] = [
    // Downtown sidewalks along Z = 0
    { x: -45, z: -10, axis: 'x', min: -76, max: -14 },
    { x: 45, z: -10, axis: 'x', min: 14, max: 76 },
    { x: 135, z: -10, axis: 'x', min: 104, max: 166 },
    { x: 45, z: 10, axis: 'x', min: 14, max: 76 },
    { x: 135, z: 10, axis: 'x', min: 104, max: 166 },
    // Central Park footpaths (center at -135, -45)
    { x: -135, z: -45, axis: 'x', min: -164, max: -106 },
    { x: -135, z: -45, axis: 'z', min: -74, max: -16 },
    { x: -135, z: -10, axis: 'x', min: -164, max: -106 },
    { x: -100, z: -45, axis: 'z', min: -74, max: -16 },
    // Financial core sidewalks
    { x: 10, z: -135, axis: 'z', min: -166, max: -104 },
    { x: 80, z: -135, axis: 'z', min: -166, max: -104 },
    { x: -10, z: -45, axis: 'z', min: -76, max: -14 },
    { x: 10, z: -45, axis: 'z', min: -76, max: -14 },
    { x: 45, z: -100, axis: 'x', min: 14, max: 76 },
    // Harborview waterfront promenade (Z = 56)
    { x: -45, z: 56, axis: 'x', min: -76, max: -14 },
    { x: 45, z: 56, axis: 'x', min: 14, max: 76 },
    { x: 135, z: 56, axis: 'x', min: 104, max: 166 },
    // Oakwood Suburbs sidewalks
    { x: -45, z: 170, axis: 'x', min: -76, max: -14 },
    { x: 45, z: 170, axis: 'x', min: 14, max: 76 },
    { x: 135, z: 170, axis: 'x', min: 104, max: 166 },
    { x: -45, z: 190, axis: 'x', min: -76, max: -14 },
    { x: 45, z: 190, axis: 'x', min: 14, max: 76 },
  ];

  pedPaths.forEach((p, idx) => {
    const pedGroup = new THREE.Group();
    const jacketMat = new THREE.MeshStandardMaterial({
      color: jacketColors[idx % jacketColors.length],
      roughness: 0.72,
    });

    const torso = new THREE.Mesh(torsoGeo, jacketMat);
    torso.position.y = 1.04;
    torso.castShadow = true;
    pedGroup.add(torso);

    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.44;
    head.castShadow = true;
    pedGroup.add(head);

    const leftArm = new THREE.Mesh(limbGeo, jacketMat);
    leftArm.position.set(-0.27, 1.02, 0);
    pedGroup.add(leftArm);

    const rightArm = new THREE.Mesh(limbGeo, jacketMat);
    rightArm.position.set(0.27, 1.02, 0);
    pedGroup.add(rightArm);

    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(-0.11, 0.36, 0);
    pedGroup.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0.11, 0.36, 0);
    pedGroup.add(rightLeg);

    pedGroup.position.set(p.x, 0, p.z);
    group.add(pedGroup);

    pedestrians.push({
      group: pedGroup,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      x: p.x,
      z: p.z,
      axis: p.axis,
      sign: idx % 2 === 0 ? 1 : -1,
      minBound: p.min,
      maxBound: p.max,
      speed: 1.5 + (idx % 3) * 0.35,
      phase: idx * 0.9,
    });
  });

  const update = (dt: number, playerX: number, playerZ: number) => {
    // 1. Update Traffic Cars
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const [dx, dz] = dirToVec(car.dir);

      // Check obstacle distance (player or another traffic car ahead)
      let blocked = false;
      const toPlayerX = playerX - car.x;
      const toPlayerZ = playerZ - car.z;
      const playerDistSq = toPlayerX * toPlayerX + toPlayerZ * toPlayerZ;
      if (playerDistSq < 196) {
        const forwardDot = toPlayerX * dx + toPlayerZ * dz;
        const sideDot = Math.abs(toPlayerX * -dz + toPlayerZ * dx);
        if (forwardDot > 1.5 && forwardDot < 13 && sideDot < 2.8) {
          blocked = true;
        }
      }
      if (!blocked) {
        for (let j = 0; j < cars.length; j++) {
          if (i === j) continue;
          const other = cars[j];
          const ox = other.x - car.x;
          const oz = other.z - car.z;
          if (ox * ox + oz * oz < 160) {
            const fDot = ox * dx + oz * dz;
            const sDot = Math.abs(ox * -dz + oz * dx);
            if (fDot > 1.5 && fDot < 11.5 && sDot < 2.4) {
              blocked = true;
              break;
            }
          }
        }
      }

      const desiredSpeed = blocked ? 0 : car.targetSpeed;
      car.speed = THREE.MathUtils.damp(car.speed, desiredSpeed, blocked ? 6.5 : 2.5, dt);

      car.x += dx * car.speed * dt;
      car.z += dz * car.speed * dt;

      // Intersection turning check
      let nearestRx = 9999;
      for (const rx of NS_ROADS_X) {
        if (Math.abs(car.x - rx) < Math.abs(car.x - nearestRx)) nearestRx = rx;
      }
      let nearestRz = 9999;
      for (const rz of EW_ROADS_Z) {
        if (Math.abs(car.z - rz) < Math.abs(car.z - nearestRz)) nearestRz = rz;
      }

      const inIntersectionX = Math.abs(car.x - nearestRx) < 5.5;
      const inIntersectionZ = Math.abs(car.z - nearestRz) < 5.5;
      const interKey = `${nearestRx},${nearestRz}`;

      if (inIntersectionX && inIntersectionZ && car.lastIntersectionKey !== interKey) {
        car.lastIntersectionKey = interKey;
        const allDirs: Dir[] = ['N', 'S', 'E', 'W'];
        const opposite: Record<Dir, Dir> = { N: 'S', S: 'N', E: 'W', W: 'E' };
        const valid = allDirs.filter((d) => d !== opposite[car.dir] && canGoDirection(nearestRx, nearestRz, d));

        if (valid.length > 0) {
          // Prefer continuing straight 60% if valid, else pick random valid turn
          let chosen: Dir;
          if (valid.includes(car.dir) && Math.random() < 0.58) {
            chosen = car.dir;
          } else {
            chosen = valid[Math.floor(Math.random() * valid.length)];
          }
          if (chosen !== car.dir) {
            car.dir = chosen;
            // Snap gently to right-hand lane centerline of new road
            if (chosen === 'N') car.x = nearestRx + LANE_OFFSET;
            if (chosen === 'S') car.x = nearestRx - LANE_OFFSET;
            if (chosen === 'E') car.z = nearestRz + LANE_OFFSET;
            if (chosen === 'W') car.z = nearestRz - LANE_OFFSET;
          }
        }
      } else if (!inIntersectionX || !inIntersectionZ) {
        // Clear intersection lock once outside intersection box
        if (Math.abs(car.x - nearestRx) > 10 || Math.abs(car.z - nearestRz) > 10) {
          car.lastIntersectionKey = '';
        }
      }

      // Safety fallback if a car ever approaches the river on a non-bridge road
      if (car.z > RIVER_MIN_Z - 6 && car.z < RIVER_MAX_Z + 6) {
        const onBridge = BRIDGE_X.some((bx) => Math.abs(car.x - bx) < 8);
        if (!onBridge) {
          car.dir = car.z < 90 ? 'N' : 'S';
        }
      }

      const targetY = groundHeightAt(car.x, car.z);
      const nextY = groundHeightAt(car.x + dx * 1.5, car.z + dz * 1.5);
      const slopePitch = Math.atan2(targetY - nextY, 1.5);

      car.y = targetY;
      car.group.position.set(car.x, car.y, car.z);
      car.group.rotation.y = dirToRotY(car.dir);
      car.group.rotation.x = slopePitch;

      const wheelSpin = (car.speed * dt) / 0.34;
      for (let w = 0; w < car.wheels.length; w++) {
        car.wheels[w].rotation.x += wheelSpin;
      }
    }

    // 2. Update Pedestrians
    for (let i = 0; i < pedestrians.length; i++) {
      const p = pedestrians[i];
      // Pause briefly if player car is very close
      const distSq = (p.x - playerX) ** 2 + (p.z - playerZ) ** 2;
      const moveSpeed = distSq < 25 ? 0 : p.speed;

      if (moveSpeed > 0) {
        if (p.axis === 'x') {
          p.x += p.sign * moveSpeed * dt;
          if (p.x > p.maxBound) {
            p.x = p.maxBound;
            p.sign = -1;
          } else if (p.x < p.minBound) {
            p.x = p.minBound;
            p.sign = 1;
          }
          p.group.rotation.y = p.sign > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          p.z += p.sign * moveSpeed * dt;
          if (p.z > p.maxBound) {
            p.z = p.maxBound;
            p.sign = -1;
          } else if (p.z < p.minBound) {
            p.z = p.minBound;
            p.sign = 1;
          }
          p.group.rotation.y = p.sign > 0 ? 0 : Math.PI;
        }

        p.phase += dt * 7.5;
        const swing = Math.sin(p.phase) * 0.55;
        p.leftLeg.rotation.x = swing;
        p.rightLeg.rotation.x = -swing;
        p.leftArm.rotation.x = -swing * 0.7;
        p.rightArm.rotation.x = swing * 0.7;
      } else {
        p.leftLeg.rotation.x = 0;
        p.rightLeg.rotation.x = 0;
        p.leftArm.rotation.x = 0;
        p.rightArm.rotation.x = 0;
      }
      p.group.position.set(p.x, 0, p.z);
    }
  };

  return { group, cars, pedestrians, update };
}
