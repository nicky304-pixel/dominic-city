import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GameAudio } from './audio';
import { buildDominicCity, CityBuildResult } from './cityBuilder';
import {
  CITY_BOUNDS,
  MISSIONS,
  VEHICLE_SPECS,
  getDistrictName,
  groundHeightAt,
} from './cityLayout';
import { buildPlayerCharacter, PlayerCharacter } from './character';
import { CityTextures, createCityTextures } from './textures';
import { createTrafficAndPedestrians, TrafficPedSystem } from './trafficAndPeds';
import {
  BoxCollider,
  GameSettings,
  HudState,
  MinimapMarker,
  MissionDef,
  VehicleInstance,
} from './types';
import { buildVehicleInstance } from './vehicles';

const SAVE_KEY = 'dominic_city_save_v1';

// Pre-allocated math helpers (zero GC in render loop)
const _camTarget = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _moveDir = new THREE.Vector3();

function shortestAngleDiff(current: number, target: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function resolveCircleAabb(
  x: number,
  z: number,
  radius: number,
  colliders: BoxCollider[],
): { x: number; z: number; hit: boolean } {
  let rx = x;
  let rz = z;
  let hit = false;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    const closestX = Math.max(c.minX, Math.min(rx, c.maxX));
    const closestZ = Math.max(c.minZ, Math.min(rz, c.maxZ));
    const dx = rx - closestX;
    const dz = rz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      hit = true;
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
      } else {
        // Inside box center fallback: push out nearest edge
        const dLeft = Math.abs(rx - c.minX);
        const dRight = Math.abs(c.maxX - rx);
        const dTop = Math.abs(rz - c.minZ);
        const dBot = Math.abs(c.maxZ - rz);
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dLeft) rx = c.minX - radius;
        else if (m === dRight) rx = c.maxX + radius;
        else if (m === dTop) rz = c.minZ - radius;
        else rz = c.maxZ + radius;
      }
    }
  }
  return { x: rx, z: rz, hit };
}

export class GameEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudState) => void;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private envMapTexture: THREE.Texture;

  private textures: CityTextures;
  private city: CityBuildResult;
  private trafficSys: TrafficPedSystem;
  private player: PlayerCharacter;
  private vehicles: VehicleInstance[] = [];
  private audio = new GameAudio();

  // Animated 3D checkpoint beacon
  private beaconGroup: THREE.Group;
  private beaconRing: THREE.Mesh;
  private beaconPillar: THREE.Mesh;
  private freeRoamRings: { x: number; z: number; mesh: THREE.Group; collected: boolean }[] = [];

  private isSoftwareGl = false;
  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private hudEmitAccum = 0;

  // Game State
  private started = false;
  private paused = false;
  private webglLost = false;
  private settings: GameSettings = {
    quality: 'balanced',
    timeOfDay: 'golden',
    mouseSensitivity: 1.0,
    muted: false,
    volume: 0.45,
  };

  // Player Physics State
  private mode: 'foot' | 'driving' = 'foot';
  private playerX = 14;
  private playerY = 0;
  private playerZ = -4;
  private playerVy = 0;
  private playerYaw = Math.PI * 0.72;
  private grounded = true;
  private activeVehicle: VehicleInstance | null = null;

  // Camera State
  private camYaw = Math.PI * 0.72;
  private camPitch = 0.28;
  private camDistFoot = 6.2;
  private camDistCar = 9.2;
  private isDraggingMouse = false;
  private mouseIdleTimer = 0;
  private pointerLocked = false;

  // Progression & Missions
  private score = 0;
  private collectedVehicleIds = new Set<string>();
  private completedMissionIds = new Set<string>();
  private activeMission: {
    def: MissionDef;
    checkpointIdx: number;
    timeRemaining: number;
  } | null = null;
  private bannerMessage: string | null = null;
  private bannerType: 'info' | 'success' | 'warning' = 'info';
  private bannerTimer = 0;

  // Input State
  private keys = new Set<string>();

  constructor(container: HTMLElement, onHudUpdate: (hud: HudState) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    // 1. Software WebGL detection probe
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // 2. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 3. Scene & Camera
    this.scene = new THREE.Scene();
    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.2, 1200);

    // 4. Studio Environment Reflections (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMapTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMapTexture;
    pmrem.dispose();

    // 5. Warm/Cool 3-Point Outdoor Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0x9bc4f0, 0x52453b, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffd29d, 2.3);
    this.sunLight.position.set(110, 140, 80);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 340;
    const d = 75;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 6. Procedural Textures, City, Vehicles, Character, Traffic
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createCityTextures(maxAniso);
    this.city = buildDominicCity(this.textures);
    this.scene.add(this.city.cityGroup);
    this.city.applyTimeOfDay(this.settings.timeOfDay, this.scene, this.sunLight, this.hemiLight);

    // Load saved progress
    this.loadSave();

    // Spawn 6 Supercars & Sports Cars
    VEHICLE_SPECS.forEach((spec) => {
      const v = buildVehicleInstance(spec, this.textures, this.collectedVehicleIds.has(spec.id));
      this.vehicles.push(v);
      this.scene.add(v.group);
    });

    // Build Player Character
    this.player = buildPlayerCharacter(this.textures);
    this.playerY = groundHeightAt(this.playerX, this.playerZ);
    this.player.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.player.group.rotation.y = this.playerYaw;
    this.scene.add(this.player.group);

    // Build Moving Traffic & Pedestrians
    this.trafficSys = createTrafficAndPedestrians(this.textures);
    this.scene.add(this.trafficSys.group);

    // Build Mission Checkpoint Beacon
    this.beaconGroup = new THREE.Group();
    this.beaconGroup.visible = false;
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.beaconPillar = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 42, 20, 1, true), pillarMat);
    this.beaconPillar.position.y = 21;
    this.beaconGroup.add(this.beaconPillar);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.9,
    });
    this.beaconRing = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.26, 10, 32), ringMat);
    this.beaconRing.rotation.x = Math.PI / 2;
    this.beaconRing.position.y = 0.6;
    this.beaconGroup.add(this.beaconRing);
    this.scene.add(this.beaconGroup);

    // Build Free-Roam Discovery Checkpoints at iconic landmarks
    const discoverySpots: [number, number][] = [
      [-135, -45], // Central Park Fountain
      [0, 90],     // Dominic Grand Bridge Crown
      [45, -135],  // Financial Core Plaza
      [135, 34],   // Harborview Promenade
      [-45, 218],  // Oakwood Coastal Overlook
    ];
    const discRingGeo = new THREE.TorusGeometry(2.6, 0.18, 8, 24);
    const discMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8 });
    discoverySpots.forEach(([fx, fz]) => {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(discRingGeo, discMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.5;
      g.add(ring);

      const glow = new THREE.Mesh(
        new THREE.CylinderGeometry(2.4, 2.4, 8, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
      );
      glow.position.y = 4;
      g.add(glow);

      g.position.set(fx, groundHeightAt(fx, fz), fz);
      this.scene.add(g);
      this.freeRoamRings.push({ x: fx, z: fz, mesh: g, collected: false });
    });

    // Pre-warm shaders on hardware GPUs
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.updateCamera(0.016);
    this.emitHud();
    this.startLoop();
  }

  private loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.score === 'number') this.score = data.score;
      if (Array.isArray(data.collectedVehicleIds)) {
        data.collectedVehicleIds.forEach((id: string) => this.collectedVehicleIds.add(id));
      }
      if (Array.isArray(data.completedMissionIds)) {
        data.completedMissionIds.forEach((id: string) => this.completedMissionIds.add(id));
      }
    } catch {
      // ignore storage failure
    }
  }

  private saveProgress() {
    try {
      localStorage.setItem(
        SAVE_KEY,
        JSON.stringify({
          score: this.score,
          collectedVehicleIds: Array.from(this.collectedVehicleIds),
          completedMissionIds: Array.from(this.completedMissionIds),
        }),
      );
    } catch {
      // ignore
    }
  }

  private showBanner(msg: string, type: 'info' | 'success' | 'warning' = 'info', duration = 3.2) {
    this.bannerMessage = msg;
    this.bannerType = type;
    this.bannerTimer = duration;
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.webglLost = true;
    this.emitHud();
  };

  private handleContextRestored = () => {
    this.webglLost = false;
    this.emitHud();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleBlur = () => {
    this.keys.clear();
    this.isDraggingMouse = false;
  };

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private handleMouseDown = (e: MouseEvent) => {
    this.audio.unlock();
    if (!this.started || this.paused) return;
    if (e.button === 0 || e.button === 2) {
      this.isDraggingMouse = true;
    }
  };

  private handleMouseUp = () => {
    this.isDraggingMouse = false;
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (!this.started || this.paused) return;
    if (!this.isDraggingMouse && !this.pointerLocked) return;

    const sens = 0.0038 * this.settings.mouseSensitivity;
    this.camYaw -= e.movementX * sens;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * sens, 0.06, 1.15);
    this.mouseIdleTimer = 0;
  };

  private handleWheel = (e: WheelEvent) => {
    if (!this.started || this.paused) return;
    const delta = e.deltaY * 0.006;
    if (this.mode === 'driving') {
      this.camDistCar = THREE.MathUtils.clamp(this.camDistCar + delta, 5.5, 16);
    } else {
      this.camDistFoot = THREE.MathUtils.clamp(this.camDistFoot + delta, 3.5, 11);
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    this.audio.unlock();
    const code = e.code;

    if (code === 'Escape' || code === 'KeyP') {
      if (this.started) {
        this.setPaused(!this.paused);
      }
      return;
    }

    if (!this.started || this.paused) return;

    if (code === 'Space') {
      e.preventDefault();
      if (this.mode === 'foot' && this.grounded) {
        this.playerVy = 8.4;
        this.grounded = false;
        this.audio.playJump();
      }
    }

    if (code === 'KeyE' && !e.repeat) {
      this.toggleEnterExitVehicle();
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  public startGame() {
    this.audio.unlock();
    this.started = true;
    this.paused = false;
    this.clock.getDelta();
    this.showBanner('Welcome to Dominic City — Walk up to the Apex Veloce GT and press [E] to drive!', 'info', 4.5);
    this.emitHud();
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.keys.clear();
      this.isDraggingMouse = false;
      this.audio.updateVehicleAudio(false, 0, 0, false);
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } else {
      this.clock.getDelta();
    }
    this.emitHud();
  }

  public requestPointerLock() {
    if (this.started && !this.paused) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // ignore in restricted iframes
      }
    }
  }

  public updateSettings(partial: Partial<GameSettings>) {
    this.settings = { ...this.settings, ...partial };
    if (partial.timeOfDay) {
      this.city.applyTimeOfDay(partial.timeOfDay, this.scene, this.sunLight, this.hemiLight);
    }
    if (partial.quality && !this.isSoftwareGl) {
      if (partial.quality === 'high') {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.sunLight.castShadow = true;
      } else if (partial.quality === 'balanced') {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        this.renderer.shadowMap.enabled = true;
        this.sunLight.castShadow = true;
      } else {
        // Laptop performance preset
        this.renderer.setPixelRatio(1);
        this.renderer.shadowMap.enabled = false;
        this.sunLight.castShadow = false;
      }
    }
    if (partial.muted !== undefined) {
      this.audio.setMuted(partial.muted);
    }
    if (partial.volume !== undefined) {
      this.audio.setVolume(partial.volume);
    }
    this.emitHud();
  }

  public startMission(missionId: string) {
    const def = MISSIONS.find((m) => m.id === missionId);
    if (!def) return;
    this.activeMission = {
      def,
      checkpointIdx: 0,
      timeRemaining: def.timeLimitSec,
    };
    const cp = def.checkpoints[0];
    this.beaconGroup.position.set(cp.x, groundHeightAt(cp.x, cp.z), cp.z);
    this.beaconGroup.visible = true;
    this.setPaused(false);
    this.showBanner(`Mission Started: ${def.title} — Head to ${cp.label}!`, 'info', 4.0);
    this.emitHud();
  }

  public cancelMission() {
    this.activeMission = null;
    this.beaconGroup.visible = false;
    this.emitHud();
  }

  public summonAndEnterVehicle(vehicleId: string) {
    const target = this.vehicles.find((v) => v.spec.id === vehicleId);
    if (!target) return;
    if (!this.collectedVehicleIds.has(vehicleId)) {
      this.showBanner('Find and drive this supercar in the city first to unlock Garage summon!', 'warning', 3.0);
      return;
    }

    // Exit current vehicle if driving another
    if (this.activeVehicle && this.activeVehicle !== target) {
      this.activeVehicle.speed = 0;
      this.activeVehicle.vx = 0;
      this.activeVehicle.vz = 0;
    }

    // Place vehicle cleanly at safe road/player spot if far away, or jump right in
    const px = this.mode === 'driving' && this.activeVehicle ? this.activeVehicle.x : this.playerX;
    const pz = this.mode === 'driving' && this.activeVehicle ? this.activeVehicle.z : this.playerZ;
    const dist = Math.hypot(target.x - px, target.z - pz);

    if (dist > 14) {
      const safe = resolveCircleAabb(px, pz, 2.5, this.city.colliders);
      target.x = safe.x;
      target.z = safe.z;
      target.y = groundHeightAt(target.x, target.z);
      target.speed = 0;
      target.vx = 0;
      target.vz = 0;
      target.group.position.set(target.x, target.y, target.z);
    }

    this.enterVehicle(target);
    this.setPaused(false);
  }

  private findNearestVehicle(): VehicleInstance | null {
    let best: VehicleInstance | null = null;
    let bestDistSq = 4.9 * 4.9;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const dx = v.x - this.playerX;
      const dz = v.z - this.playerZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = v;
      }
    }
    return best;
  }

  private toggleEnterExitVehicle() {
    if (this.mode === 'foot') {
      const near = this.findNearestVehicle();
      if (near) {
        this.enterVehicle(near);
      }
    } else if (this.activeVehicle) {
      this.exitVehicle();
    }
  }

  private enterVehicle(v: VehicleInstance) {
    this.mode = 'driving';
    this.activeVehicle = v;
    this.player.group.visible = false;
    this.camYaw = v.rotY + Math.PI; // Position camera behind car
    this.mouseIdleTimer = 2.0;
    this.audio.playCarDoor(true);

    if (!this.collectedVehicleIds.has(v.spec.id)) {
      this.collectedVehicleIds.add(v.spec.id);
      v.collected = true;
      this.score += 500;
      this.saveProgress();
      this.showBanner(
        `Vehicle Collected: ${v.spec.name} (${this.collectedVehicleIds.size}/${VEHICLE_SPECS.length}) +500 pts`,
        'success',
        4.0,
      );
    }
    this.emitHud();
  }

  private exitVehicle() {
    const v = this.activeVehicle;
    if (!v) return;
    this.mode = 'foot';
    this.activeVehicle = null;
    this.audio.playCarDoor(false);
    this.audio.updateVehicleAudio(false, 0, 0, false);

    // Place player safely to the driver's left side
    const leftX = v.x - Math.cos(v.rotY) * 2.15;
    const leftZ = v.z + Math.sin(v.rotY) * 2.15;
    const resolved = resolveCircleAabb(leftX, leftZ, 0.6, this.city.colliders);
    this.playerX = resolved.x;
    this.playerZ = resolved.z;
    this.playerY = groundHeightAt(this.playerX, this.playerZ);
    this.playerVy = 0;
    this.grounded = true;
    this.playerYaw = v.rotY;

    this.player.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.player.group.rotation.y = this.playerYaw;
    this.player.group.visible = true;
    this.emitHud();
  }

  private updatePlayerOnFoot(dt: number) {
    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    // Camera forward projected onto XZ plane
    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    _moveDir.set(fwdX * forward + rightX * strafe, 0, fwdZ * forward + rightZ * strafe);
    const moveLen = _moveDir.length();
    let horizSpeed = 0;

    if (moveLen > 0.01) {
      _moveDir.divideScalar(moveLen);
      const maxWalk = running ? 11.2 : 5.6;
      horizSpeed = maxWalk;
      this.playerX += _moveDir.x * maxWalk * dt;
      this.playerZ += _moveDir.z * maxWalk * dt;

      // Smoothly turn character toward movement direction
      const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      const diff = shortestAngleDiff(this.playerYaw, targetYaw);
      this.playerYaw += diff * Math.min(1, dt * 12);

      if (this.grounded) {
        this.audio.playFootstep(running);
      }
    }

    // Clamp inside city perimeter
    this.playerX = THREE.MathUtils.clamp(this.playerX, CITY_BOUNDS.minX, CITY_BOUNDS.maxX);
    this.playerZ = THREE.MathUtils.clamp(this.playerZ, CITY_BOUNDS.minZ, CITY_BOUNDS.maxZ);

    // Building & seawall collision
    const resolved = resolveCircleAabb(this.playerX, this.playerZ, 0.55, this.city.colliders);
    this.playerX = resolved.x;
    this.playerZ = resolved.z;

    // Collide gently against parked vehicles
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const dx = this.playerX - v.x;
      const dz = this.playerZ - v.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 2.1 && dist > 0.001) {
        const push = 2.1 - dist;
        this.playerX += (dx / dist) * push;
        this.playerZ += (dz / dist) * push;
      }
    }

    // Gravity & ground/bridge elevation
    const groundY = groundHeightAt(this.playerX, this.playerZ);
    this.playerVy -= 22 * dt;
    this.playerY += this.playerVy * dt;
    if (this.playerY <= groundY) {
      this.playerY = groundY;
      this.playerVy = 0;
      this.grounded = true;
    } else if (this.playerY > groundY + 0.12) {
      this.grounded = false;
    }

    this.player.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.player.group.rotation.y = this.playerYaw;
    this.player.updateAnimation(dt, horizSpeed, running, this.grounded, this.playerVy);
    this.audio.updateVehicleAudio(false, 0, 0, false);
  }

  private updateVehicleDriving(dt: number) {
    const v = this.activeVehicle;
    if (!v) return;

    const throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const brakeOrRev = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const steerInput =
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) -
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);
    const handbrake = this.keys.has('Space');

    const spec = v.spec;

    // Longitudinal forces
    if (throttle > 0) {
      v.speed += spec.acceleration * dt;
    } else if (brakeOrRev > 0) {
      if (v.speed > 0.8) {
        v.speed -= spec.brakePower * dt;
      } else {
        v.speed -= spec.acceleration * 0.65 * dt;
      }
    } else {
      // Natural aerodynamic drag + rolling resistance
      const drag = v.speed > 0 ? -Math.min(v.speed, (4.5 + Math.abs(v.speed) * 0.25) * dt) : Math.min(-v.speed, 6 * dt);
      v.speed += drag;
    }

    if (handbrake) {
      v.speed = THREE.MathUtils.damp(v.speed, 0, 3.2, dt);
    }

    v.speed = THREE.MathUtils.clamp(v.speed, -spec.reverseSpeed, spec.maxSpeed);

    // Steering angle (visual + physical)
    const speedFactor = THREE.MathUtils.clamp(Math.abs(v.speed) / 14, 0, 1);
    const highSpeedDamp = 1 - THREE.MathUtils.clamp(Math.abs(v.speed) / spec.maxSpeed, 0, 1) * 0.42;
    const targetSteer = steerInput * 0.52 * highSpeedDamp;
    v.steerAngle = THREE.MathUtils.damp(v.steerAngle, targetSteer, 11, dt);

    const turnSign = v.speed >= -0.2 ? 1 : -1;
    const driftBonus = handbrake ? 1.38 : 1.0;
    v.rotY += steerInput * spec.turnRate * highSpeedDamp * speedFactor * turnSign * driftBonus * dt;

    // Forward & lateral velocity (gives authentic drift slip!)
    const fwdX = Math.sin(v.rotY);
    const fwdZ = Math.cos(v.rotY);
    const targetVx = fwdX * v.speed;
    const targetVz = fwdZ * v.speed;
    const grip = handbrake ? spec.driftGrip * 0.42 : spec.driftGrip;

    v.vx = THREE.MathUtils.damp(v.vx, targetVx, grip, dt);
    v.vz = THREE.MathUtils.damp(v.vz, targetVz, grip, dt);

    // Detect drift angle for tire screech
    const actualSpeed = Math.hypot(v.vx, v.vz);
    const lateralSlip = actualSpeed > 4 ? Math.abs((v.vx * fwdZ - v.vz * fwdX) / actualSpeed) : 0;
    v.drifting = (handbrake && actualSpeed > 6) || lateralSlip > 0.22;

    v.x += v.vx * dt;
    v.z += v.vz * dt;

    v.x = THREE.MathUtils.clamp(v.x, CITY_BOUNDS.minX, CITY_BOUNDS.maxX);
    v.z = THREE.MathUtils.clamp(v.z, CITY_BOUNDS.minZ, CITY_BOUNDS.maxZ);

    // Building & seawall collision with slide-along-wall behavior
    const res = resolveCircleAabb(v.x, v.z, 1.85, this.city.colliders);
    if (res.hit) {
      v.x = res.x;
      v.z = res.z;
      v.speed *= 0.65;
      v.vx *= 0.55;
      v.vz *= 0.55;
    }

    // Vehicle-to-vehicle bump
    for (let i = 0; i < this.vehicles.length; i++) {
      const other = this.vehicles[i];
      if (other === v) continue;
      const dx = v.x - other.x;
      const dz = v.z - other.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 3.4 && dist > 0.001) {
        const push = (3.4 - dist) * 0.5;
        v.x += (dx / dist) * push;
        v.z += (dz / dist) * push;
        other.x -= (dx / dist) * push;
        other.z -= (dz / dist) * push;
        other.y = groundHeightAt(other.x, other.z);
        other.group.position.set(other.x, other.y, other.z);
        v.speed *= 0.78;
      }
    }

    // Elevation & bridge slope pitch
    const curY = groundHeightAt(v.x, v.z);
    const frontY = groundHeightAt(v.x + fwdX * 1.8, v.z + fwdZ * 1.8);
    const rearY = groundHeightAt(v.x - fwdX * 1.8, v.z - fwdZ * 1.8);
    const slopePitch = Math.atan2(rearY - frontY, 3.6);

    v.y = curY;

    // Suspension pitch (squat on accel, dive on brake) & body roll on cornering
    const accelSquat = throttle > 0 ? -0.028 : brakeOrRev > 0 && v.speed > 1 ? 0.036 : 0;
    const cornerRoll = steerInput * speedFactor * 0.045;
    v.pitch = THREE.MathUtils.damp(v.pitch, accelSquat, 9, dt);
    v.roll = THREE.MathUtils.damp(v.roll, cornerRoll, 9, dt);

    v.group.position.set(v.x, v.y, v.z);
    v.group.rotation.order = 'YXZ';
    v.group.rotation.y = v.rotY;
    v.group.rotation.x = slopePitch;

    v.bodyMeshGroup.rotation.x = v.pitch;
    v.bodyMeshGroup.rotation.z = v.roll;

    // Spin wheels & steer front wheel pivots
    const wheelDelta = (v.speed * dt) / 0.36;
    for (let i = 0; i < v.wheels.length; i++) {
      v.wheels[i].rotation.x += wheelDelta;
    }
    v.frontSteerPivots[0].rotation.y = v.steerAngle;
    v.frontSteerPivots[1].rotation.y = v.steerAngle;

    // Reactive brake lights
    const braking = brakeOrRev > 0 || handbrake;
    v.brakeLights.forEach((bl) => {
      const mat = bl.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = braking ? 2.8 : 0.7;
    });

    // Keep player coordinates synced to vehicle
    this.playerX = v.x;
    this.playerY = v.y;
    this.playerZ = v.z;
    this.playerYaw = v.rotY;

    // Engine & tire screech audio
    const speedRatio = Math.abs(v.speed) / spec.maxSpeed;
    const gearFloat = speedRatio * 6;
    const rpmRatio = 0.25 + (gearFloat % 1) * 0.65 + speedRatio * 0.1;
    this.audio.updateVehicleAudio(true, speedRatio, Math.min(1, rpmRatio), v.drifting);
  }

  private updateCamera(dt: number) {
    if (!this.started) {
      // Scenic orbiting camera over Dominic City skyline before pressing Play
      const t = this.clock.elapsedTime * 0.12;
      _camPos.set(Math.sin(t) * 125, 58, Math.cos(t) * 125 - 25);
      _camTarget.set(0, 14, -20);
      this.camera.position.copy(_camPos);
      this.camera.lookAt(_camTarget);
      return;
    }

    if (this.mode === 'driving' && this.activeVehicle) {
      const v = this.activeVehicle;
      this.mouseIdleTimer += dt;
      // Gently align chase camera behind vehicle when mouse isn't actively dragging
      if (!this.isDraggingMouse && this.mouseIdleTimer > 0.9) {
        const desiredCamYaw = v.rotY + Math.PI;
        const diff = shortestAngleDiff(this.camYaw, desiredCamYaw);
        const alignStrength = 1.8 + Math.min(3.5, Math.abs(v.speed) * 0.12);
        this.camYaw += diff * Math.min(1, dt * alignStrength);
      }

      const speedRatio = Math.abs(v.speed) / v.spec.maxSpeed;
      const dist = this.camDistCar + speedRatio * 1.4;
      const targetY = v.y + 1.55;
      _camTarget.set(v.x, targetY, v.z);

      const horiz = Math.cos(this.camPitch) * dist;
      const vert = Math.sin(this.camPitch) * dist;
      _camPos.set(
        v.x + Math.sin(this.camYaw) * horiz,
        Math.max(v.y + 1.1, targetY + vert),
        v.z + Math.cos(this.camYaw) * horiz,
      );

      this.camera.position.lerp(_camPos, Math.min(1, dt * 11));
      this.camera.lookAt(_camTarget);

      // Speed-reactive FOV boost
      const targetFov = 62 + speedRatio * 14;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
        this.camera.updateProjectionMatrix();
      }
    } else {
      // Third-person on-foot orbit camera
      const dist = this.camDistFoot;
      const targetY = this.playerY + 1.55;
      _camTarget.set(this.playerX, targetY, this.playerZ);

      const horiz = Math.cos(this.camPitch) * dist;
      const vert = Math.sin(this.camPitch) * dist;
      _camPos.set(
        this.playerX + Math.sin(this.camYaw) * horiz,
        Math.max(this.playerY + 0.6, targetY + vert),
        this.playerZ + Math.cos(this.camYaw) * horiz,
      );

      this.camera.position.lerp(_camPos, Math.min(1, dt * 14));
      this.camera.lookAt(_camTarget);

      if (Math.abs(this.camera.fov - 62) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 62, 8, dt);
        this.camera.updateProjectionMatrix();
      }
    }
  }

  private updateMissionsAndCheckpoints(dt: number) {
    // Animate free-roam discovery rings
    for (let i = 0; i < this.freeRoamRings.length; i++) {
      const fr = this.freeRoamRings[i];
      if (fr.collected) continue;
      fr.mesh.rotation.y += dt * 1.4;
      const dist = Math.hypot(this.playerX - fr.x, this.playerZ - fr.z);
      if (dist < 4.5) {
        fr.collected = true;
        fr.mesh.visible = false;
        this.score += 350;
        this.saveProgress();
        this.audio.playCheckpoint();
        this.showBanner('Landmark Checkpoint Reached! +350 pts', 'success', 3.0);
      }
    }

    if (!this.activeMission) return;

    this.beaconGroup.rotation.y += dt * 1.8;
    const pulse = 1 + Math.sin(this.clock.elapsedTime * 4) * 0.08;
    this.beaconRing.scale.setScalar(pulse);

    this.activeMission.timeRemaining -= dt;
    if (this.activeMission.timeRemaining <= 0) {
      const title = this.activeMission.def.title;
      this.activeMission = null;
      this.beaconGroup.visible = false;
      this.showBanner(`Time Expired — ${title} failed. Try again from Pause Menu!`, 'warning', 4.0);
      return;
    }

    const cp = this.activeMission.def.checkpoints[this.activeMission.checkpointIdx];
    const dist = Math.hypot(this.playerX - cp.x, this.playerZ - cp.z);
    if (dist < 6.5) {
      this.activeMission.checkpointIdx++;
      if (this.activeMission.checkpointIdx >= this.activeMission.def.checkpoints.length) {
        // Mission Completed!
        const def = this.activeMission.def;
        const timeBonus = Math.round(this.activeMission.timeRemaining * 25);
        const totalGain = def.reward + timeBonus;
        this.score += totalGain;
        this.completedMissionIds.add(def.id);
        this.saveProgress();
        this.activeMission = null;
        this.beaconGroup.visible = false;
        this.audio.playMissionComplete();
        this.showBanner(`Mission Complete: ${def.title}! +${totalGain.toLocaleString()} pts`, 'success', 5.0);
      } else {
        const nextCp = this.activeMission.def.checkpoints[this.activeMission.checkpointIdx];
        this.beaconGroup.position.set(nextCp.x, groundHeightAt(nextCp.x, nextCp.z), nextCp.z);
        this.audio.playCheckpoint();
        this.showBanner(
          `Checkpoint ${this.activeMission.checkpointIdx}/${this.activeMission.def.checkpoints.length} — Next: ${nextCp.label}`,
          'info',
          2.5,
        );
      }
    }
  }

  private updateSunShadowTarget() {
    // Keep crisp 2048x2048 shadow frustum centered around the player
    this.sunLight.target.position.set(this.playerX, 0, this.playerZ);
    this.sunLight.position.set(this.playerX + 95, 130, this.playerZ + 70);
    this.sunLight.target.updateMatrixWorld();
  }

  private emitHud() {
    const nearVehicle = this.mode === 'foot' ? this.findNearestVehicle() : null;
    const v = this.activeVehicle;

    let speedKmh = 0;
    let rpmRatio = 0;
    let gear = 'N';
    if (v) {
      const ratio = Math.abs(v.speed) / v.spec.maxSpeed;
      speedKmh = Math.round(ratio * v.spec.topSpeedKmh);
      if (v.speed < -0.5) {
        gear = 'R';
        rpmRatio = 0.4 + ratio * 0.5;
      } else if (speedKmh < 3) {
        gear = 'N';
        rpmRatio = 0.12;
      } else {
        const gIdx = Math.min(6, Math.max(1, Math.ceil(ratio * 6)));
        gear = String(gIdx);
        rpmRatio = 0.28 + ((ratio * 6) % 1) * 0.65;
      }
    }

    const markers: MinimapMarker[] = [];
    this.vehicles.forEach((veh) => {
      if (veh === this.activeVehicle) return;
      markers.push({
        x: veh.x,
        z: veh.z,
        type: veh.collected ? 'collected_vehicle' : 'vehicle',
        label: veh.spec.name,
      });
    });
    this.trafficSys.cars.forEach((tc) => {
      markers.push({ x: tc.x, z: tc.z, type: 'traffic' });
    });
    if (this.activeMission) {
      const cp = this.activeMission.def.checkpoints[this.activeMission.checkpointIdx];
      markers.push({ x: cp.x, z: cp.z, type: 'checkpoint', label: cp.label });
    } else {
      this.freeRoamRings.forEach((fr) => {
        if (!fr.collected) markers.push({ x: fr.x, z: fr.z, type: 'checkpoint' });
      });
    }

    let missionHud: HudState['activeMission'] = null;
    if (this.activeMission) {
      const cp = this.activeMission.def.checkpoints[this.activeMission.checkpointIdx];
      missionHud = {
        id: this.activeMission.def.id,
        title: this.activeMission.def.title,
        checkpointIndex: this.activeMission.checkpointIdx,
        totalCheckpoints: this.activeMission.def.checkpoints.length,
        timeRemaining: Math.max(0, this.activeMission.timeRemaining),
        targetX: cp.x,
        targetZ: cp.z,
        distanceMeters: Math.round(Math.hypot(this.playerX - cp.x, this.playerZ - cp.z)),
      };
    }

    this.onHudUpdate({
      started: this.started,
      paused: this.paused,
      pointerLocked: this.pointerLocked,
      mode: this.mode,
      zoneName: getDistrictName(this.playerX, this.playerZ),
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerYaw: this.mode === 'driving' && v ? v.rotY : this.playerYaw,
      speedKmh,
      rpmRatio,
      gear,
      vehicleName: v ? v.spec.name : null,
      vehicleCategory: v ? v.spec.category : null,
      nearbyVehicleName: nearVehicle ? nearVehicle.spec.name : null,
      nearbyVehicleId: nearVehicle ? nearVehicle.spec.id : null,
      score: this.score,
      collectedVehicleIds: Array.from(this.collectedVehicleIds),
      completedMissionIds: Array.from(this.completedMissionIds),
      activeMission: missionHud,
      bannerMessage: this.bannerMessage,
      bannerType: this.bannerType,
      minimapMarkers: markers,
      webglLost: this.webglLost,
      isSoftwareRenderer: this.isSoftwareGl,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);

      if (!this.paused) {
        if (this.started) {
          if (this.mode === 'foot') {
            this.updatePlayerOnFoot(dt);
          } else {
            this.updateVehicleDriving(dt);
          }
          this.updateMissionsAndCheckpoints(dt);
        }

        // Keep city alive even on the launch screen
        this.trafficSys.update(dt, this.playerX, this.playerZ);
        this.textures.water.offset.x = (this.textures.water.offset.x + dt * 0.015) % 1;
        this.textures.water.offset.y = (this.textures.water.offset.y + dt * 0.008) % 1;

        if (this.bannerTimer > 0) {
          this.bannerTimer -= dt;
          if (this.bannerTimer <= 0) {
            this.bannerMessage = null;
          }
        }

        this.updateCamera(dt);
        this.updateSunShadowTarget();

        this.hudEmitAccum += dt;
        if (this.hudEmitAccum >= 0.05) {
          this.hudEmitAccum = 0;
          this.emitHud();
        }
      }

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);

    const dom = this.renderer.domElement;
    dom.removeEventListener('mousedown', this.handleMouseDown);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.audio.dispose();
    this.textures.dispose();
    this.envMapTexture.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
