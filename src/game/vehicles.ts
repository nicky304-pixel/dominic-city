import * as THREE from 'three';
import { CityTextures } from './textures';
import { groundHeightAt } from './cityLayout';
import { VehicleInstance, VehicleSpec } from './types';

function createSupercarBodyGeometry(isRoadster = false): THREE.BufferGeometry {
  // Side profile in X-Y plane (length along X from -2.25 rear to +2.25 front, then rotated so +Z is forward)
  const shape = new THREE.Shape();
  shape.moveTo(-2.22, 0.28);
  shape.lineTo(2.15, 0.26); // flat underbody
  shape.lineTo(2.26, 0.42); // front splitter nose
  shape.lineTo(2.14, 0.66); // low hood tip
  shape.lineTo(1.18, 0.84); // hood crest / windshield base
  if (isRoadster) {
    shape.lineTo(0.75, 1.12); // windshield top
    shape.lineTo(0.45, 0.92); // open cockpit dip
    shape.lineTo(-0.55, 0.92);
    shape.lineTo(-0.85, 1.08); // rear deck roll fairing
  } else {
    shape.lineTo(0.45, 1.24); // swept windshield
    shape.lineTo(-0.55, 1.24); // fastback roof
    shape.lineTo(-1.38, 0.95); // rear engine louver slope
  }
  shape.lineTo(-2.12, 0.92); // rear tail deck
  shape.lineTo(-2.25, 0.62); // rear fascia
  shape.lineTo(-2.22, 0.28);

  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    steps: 1,
    depth: 1.78,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.08,
    bevelSegments: 2,
  };

  const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  // Center along extrusion Z (-0.89 to +0.89), then rotate Y so car points along +Z
  geo.translate(0, 0, -0.89);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function buildVehicleInstance(
  spec: VehicleSpec,
  textures: CityTextures,
  collected: boolean,
): VehicleInstance {
  const group = new THREE.Group();
  const bodyMeshGroup = new THREE.Group();
  group.add(bodyMeshGroup);

  // Materials with clear PBR contrast
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: spec.primaryColor,
    metalness: 0.65,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    metalness: 0.4,
    roughness: 0.55,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f1a29,
    metalness: 0.1,
    roughness: 0.06,
    clearcoat: 1.0,
    opacity: 0.85,
    transparent: true,
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    color: spec.interiorColor,
    roughness: 0.82,
    metalness: 0.05,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    roughness: 0.88,
    metalness: 0.04,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xdbe3ee,
    roughness: 0.2,
    metalness: 0.92,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: spec.primaryColor === 0xd92638 ? 0xf59e0b : 0xef4444,
    roughness: 0.35,
    metalness: 0.4,
  });

  // 1. Primary Sculpted Chassis
  const bodyGeo = createSupercarBodyGeometry(spec.roadster);
  const chassis = new THREE.Mesh(bodyGeo, paintMat);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyMeshGroup.add(chassis);

  // 2. Cabin Canopy / Interior Details
  if (spec.roadster) {
    // Open cockpit interior seats + twin roll hoops
    const seatGeo = new THREE.BoxGeometry(0.55, 0.52, 0.55);
    [-0.42, 0.42].forEach((sx) => {
      const seat = new THREE.Mesh(seatGeo, interiorMat);
      seat.position.set(sx, 0.92, -0.2);
      bodyMeshGroup.add(seat);

      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.04, 8, 14, Math.PI), rimMat);
      hoop.position.set(sx, 1.12, -0.58);
      bodyMeshGroup.add(hoop);
    });
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.34, 0.08), glassMat);
    windshield.position.set(0, 1.04, 0.82);
    windshield.rotation.x = -0.78;
    bodyMeshGroup.add(windshield);
  } else {
    // Tinted aerodynamic glasshouse canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.44, 1.56), glassMat);
    canopy.position.set(0, 1.09, -0.08);
    bodyMeshGroup.add(canopy);
  }

  // 3. Carbon Front Splitter, Side Skirts & Rear Diffuser
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.09, 0.42), carbonMat);
  splitter.position.set(0, 0.25, 2.15);
  bodyMeshGroup.add(splitter);

  [-0.95, 0.95].forEach((sx) => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 2.65), carbonMat);
    skirt.position.set(sx, 0.27, 0);
    bodyMeshGroup.add(skirt);
  });

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.24, 0.32), carbonMat);
  diffuser.position.set(0, 0.32, -2.14);
  bodyMeshGroup.add(diffuser);

  // 4. Aerodynamic Rear GT Wing
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.06, 0.34), carbonMat);
  wingBlade.position.set(0, 1.18, -1.96);
  wingBlade.rotation.x = 0.08;
  wingBlade.castShadow = true;
  bodyMeshGroup.add(wingBlade);

  [-0.58, 0.58].forEach((wx) => {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.2), carbonMat);
    strut.position.set(wx, 1.04, -1.94);
    bodyMeshGroup.add(strut);
  });

  // 5. Dual Exhaust Tips
  [-0.45, 0.45].forEach((ex) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 10), rimMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.34, -2.26);
    bodyMeshGroup.add(pipe);
  });

  // 6. Headlights & Reactive Brake Light Strips
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.6,
    roughness: 0.1,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xff1e1e,
    emissiveIntensity: 0.7,
    roughness: 0.2,
  });

  const headlights: THREE.Mesh[] = [];
  [-0.64, 0.64].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.12), headlightMat);
    hl.position.set(hx, 0.58, 2.2);
    bodyMeshGroup.add(hl);
    headlights.push(hl);
  });

  const brakeLights: THREE.Mesh[] = [];
  [-0.62, 0.62].forEach((bx) => {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.1), brakeMat);
    bl.position.set(bx, 0.74, -2.24);
    bodyMeshGroup.add(bl);
    brakeLights.push(bl);
  });

  // 7. Four Independent Wheels + Steering Pivots + Brake Calipers
  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wheelCoords: [number, number, boolean][] = [
    [-0.94, 1.38, true],  // FL
    [0.94, 1.38, true],   // FR
    [-0.96, -1.36, false], // RL
    [0.96, -1.36, false],  // RR
  ];

  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.29, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.3, 0.44, 0.05);
  const caliperGeo = new THREE.BoxGeometry(0.14, 0.18, 0.16);

  wheelCoords.forEach(([wx, wz, isFront]) => {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wx, 0.36, wz);

    // Non-rotating brake caliper inside hub
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wx < 0 ? 0.05 : -0.05, 0.04, -0.14);
    steerPivot.add(caliper);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(rimGeo, rimMat);
    spinGroup.add(rim);

    // Cross spokes for crisp spinning visual cue
    const spoke1 = new THREE.Mesh(spokeGeo, rimMat);
    const spoke2 = new THREE.Mesh(spokeGeo, rimMat);
    spoke2.rotation.x = Math.PI / 2;
    spinGroup.add(spoke1, spoke2);

    steerPivot.add(spinGroup);
    group.add(steerPivot);
    wheels.push(spinGroup);
    if (isFront) {
      frontSteerPivots.push(steerPivot);
    }
  });

  // 8. Grounded Contact Shadow Disc
  const shadowGeo = new THREE.PlaneGeometry(2.6, 5.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.03;
  group.add(contactShadow);

  const startY = groundHeightAt(spec.spawnX, spec.spawnZ);
  group.position.set(spec.spawnX, startY, spec.spawnZ);
  group.rotation.y = spec.spawnRotY;

  return {
    spec,
    group,
    wheels,
    frontSteerPivots,
    brakeLights,
    headlights,
    bodyMeshGroup,
    x: spec.spawnX,
    y: startY,
    z: spec.spawnZ,
    rotY: spec.spawnRotY,
    speed: 0,
    vx: 0,
    vz: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    drifting: false,
    width: 2.0,
    length: 4.5,
    collected,
  };
}
