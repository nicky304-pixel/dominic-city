import * as THREE from 'three';
import { CityTextures } from './textures';

export interface PlayerCharacter {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  shadowMesh: THREE.Mesh;
  updateAnimation: (dt: number, speed: number, running: boolean, grounded: boolean, vy: number) => void;
}

export function buildPlayerCharacter(textures: CityTextures): PlayerCharacter {
  const group = new THREE.Group(); // Bottom-center grounded at y = 0
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.1,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.45,
    metalness: 0.15,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.85,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xdca583,
    roughness: 0.68,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x1c1715,
    roughness: 0.88,
  });
  const glassesMat = new THREE.MeshPhysicalMaterial({
    color: 0x090d14,
    roughness: 0.1,
    metalness: 0.8,
    clearcoat: 1.0,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.55,
  });

  // 1. Torso Jacket (y = 0.88 to 1.46)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.25), jacketMat);
  torso.position.set(0, 1.16, 0);
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Racing jacket accent stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.08, 0.26), stripeMat);
  stripe.position.set(0, 1.24, 0);
  bodyPivot.add(stripe);

  // 2. Head + Hair + Aviator Sunglasses
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.5, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.28, 0.27), skinMat);
  head.position.y = 0.14;
  head.castShadow = true;
  headGroup.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.1, 0.29), hairMat);
  hair.position.set(0, 0.27, -0.01);
  headGroup.add(hair);

  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.06), glassesMat);
  shades.position.set(0, 0.17, 0.13);
  headGroup.add(shades);
  bodyPivot.add(headGroup);

  // 3. Left & Right Arms (shoulder pivot at y = 1.40)
  const makeArm = (xOffset: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 1.4, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.15), jacketMat);
    sleeve.position.y = -0.18;
    sleeve.castShadow = true;
    pivot.add(sleeve);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.12), skinMat);
    hand.position.y = -0.43;
    pivot.add(hand);
    return pivot;
  };
  const leftArmPivot = makeArm(-0.31);
  const rightArmPivot = makeArm(0.31);
  bodyPivot.add(leftArmPivot, rightArmPivot);

  // 4. Left & Right Legs (hip pivot at y = 0.88)
  const makeLeg = (xOffset: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, 0.88, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.2), pantsMat);
    leg.position.y = -0.36;
    leg.castShadow = true;
    pivot.add(leg);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.14, 0.27), shoeMat);
    shoe.position.set(0, -0.81, 0.03);
    shoe.castShadow = true;
    pivot.add(shoe);
    return pivot;
  };
  const leftLegPivot = makeLeg(-0.12);
  const rightLegPivot = makeLeg(0.12);
  bodyPivot.add(leftLegPivot, rightLegPivot);

  // 5. Contact shadow disc
  const shadowGeo = new THREE.PlaneGeometry(0.9, 0.9);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  shadowMesh.position.y = 0.03;
  group.add(shadowMesh);

  let walkPhase = 0;

  const updateAnimation = (dt: number, speed: number, running: boolean, grounded: boolean, vy: number) => {
    if (!grounded) {
      // Jump tuck pose
      const jumpBlend = THREE.MathUtils.clamp(vy * 0.12, -0.6, 0.7);
      leftLegPivot.rotation.x = THREE.MathUtils.damp(leftLegPivot.rotation.x, -0.55 - jumpBlend * 0.2, 10, dt);
      rightLegPivot.rotation.x = THREE.MathUtils.damp(rightLegPivot.rotation.x, 0.45, 10, dt);
      leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, -0.85, 10, dt);
      rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, -0.85, 10, dt);
      bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, 0.05, 10, dt);
      bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 0.08, 8, dt);
      return;
    }

    if (speed > 0.35) {
      const rate = running ? 13.5 : 8.5;
      const amp = running ? 0.85 : 0.52;
      walkPhase += dt * rate;
      const swing = Math.sin(walkPhase) * amp;
      leftLegPivot.rotation.x = swing;
      rightLegPivot.rotation.x = -swing;
      leftArmPivot.rotation.x = -swing * 0.85;
      rightArmPivot.rotation.x = swing * 0.85;
      bodyPivot.position.y = Math.abs(Math.cos(walkPhase)) * (running ? 0.08 : 0.04);
      bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, running ? 0.16 : 0.06, 10, dt);
    } else {
      // Idle breathing pose
      walkPhase += dt * 2.2;
      leftLegPivot.rotation.x = THREE.MathUtils.damp(leftLegPivot.rotation.x, 0, 12, dt);
      rightLegPivot.rotation.x = THREE.MathUtils.damp(rightLegPivot.rotation.x, 0, 12, dt);
      leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, Math.sin(walkPhase) * 0.04, 8, dt);
      rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, -Math.sin(walkPhase) * 0.04, 8, dt);
      bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, Math.sin(walkPhase) * 0.015, 8, dt);
      bodyPivot.rotation.x = THREE.MathUtils.damp(bodyPivot.rotation.x, 0, 10, dt);
    }
  };

  return {
    group,
    bodyPivot,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    shadowMesh,
    updateAnimation,
  };
}
