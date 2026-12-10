import * as THREE from 'three';

export type TimeOfDay = 'golden' | 'noon' | 'twilight';
export type QualityPreset = 'high' | 'balanced' | 'performance';

export interface GameSettings {
  quality: QualityPreset;
  timeOfDay: TimeOfDay;
  mouseSensitivity: number;
  muted: boolean;
  volume: number;
}

export interface VehicleSpec {
  id: string;
  name: string;
  category: string;
  primaryColor: number;
  accentColor: number;
  interiorColor: number;
  topSpeedKmh: number;
  maxSpeed: number; // world units/sec
  acceleration: number;
  brakePower: number;
  reverseSpeed: number;
  turnRate: number;
  driftGrip: number;
  roadster?: boolean;
  spawnX: number;
  spawnZ: number;
  spawnRotY: number;
  locationLabel: string;
}

export interface VehicleInstance {
  spec: VehicleSpec;
  group: THREE.Group;
  wheels: THREE.Group[]; // [FL, FR, RL, RR]
  frontSteerPivots: THREE.Group[]; // [FL, FR]
  brakeLights: THREE.Mesh[];
  headlights: THREE.Mesh[];
  bodyMeshGroup: THREE.Group;
  x: number;
  y: number;
  z: number;
  rotY: number;
  speed: number; // forward speed (m/s)
  vx: number;
  vz: number;
  steerAngle: number;
  pitch: number;
  roll: number;
  drifting: boolean;
  width: number;
  length: number;
  collected: boolean;
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  label?: string;
}

export interface MissionCheckpoint {
  x: number;
  z: number;
  label: string;
}

export interface MissionDef {
  id: string;
  title: string;
  district: string;
  description: string;
  timeLimitSec: number;
  reward: number;
  checkpoints: MissionCheckpoint[];
}

export interface MinimapMarker {
  x: number;
  z: number;
  type: 'vehicle' | 'checkpoint' | 'traffic' | 'collected_vehicle';
  label?: string;
}

export interface HudState {
  started: boolean;
  paused: boolean;
  pointerLocked: boolean;
  mode: 'foot' | 'driving';
  zoneName: string;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  speedKmh: number;
  rpmRatio: number;
  gear: string;
  vehicleName: string | null;
  vehicleCategory: string | null;
  nearbyVehicleName: string | null;
  nearbyVehicleId: string | null;
  score: number;
  collectedVehicleIds: string[];
  completedMissionIds: string[];
  activeMission: {
    id: string;
    title: string;
    checkpointIndex: number;
    totalCheckpoints: number;
    timeRemaining: number;
    targetX: number;
    targetZ: number;
    distanceMeters: number;
  } | null;
  bannerMessage: string | null;
  bannerType: 'info' | 'success' | 'warning';
  minimapMarkers: MinimapMarker[];
  webglLost: boolean;
  isSoftwareRenderer: boolean;
}
