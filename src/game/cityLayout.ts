import { MissionDef, VehicleSpec } from './types';

export const CITY_BOUNDS = {
  minX: -235,
  maxX: 235,
  minZ: -235,
  maxZ: 255,
};

export const NS_ROADS_X = [-180, -90, 0, 90, 180] as const;
export const EW_ROADS_Z = [-180, -90, 0, 180] as const;
export const ROAD_WIDTH = 16;
export const SIDEWALK_WIDTH = 4;

export const RIVER_MIN_Z = 62;
export const RIVER_MAX_Z = 118;
export const RIVER_CENTER_Z = 90;

export const BRIDGE_X = [-90, 0, 90] as const;
export const BRIDGE_RAMP_START_Z = 42;
export const BRIDGE_DECK_START_Z = 70;
export const BRIDGE_DECK_END_Z = 110;
export const BRIDGE_RAMP_END_Z = 138;
export const BRIDGE_DECK_HEIGHT = 5.4;

/**
 * Exact ground/bridge height at any (x, z) coordinate in Dominic City.
 */
export function groundHeightAt(x: number, z: number): number {
  for (let i = 0; i < BRIDGE_X.length; i++) {
    const bx = BRIDGE_X[i];
    if (Math.abs(x - bx) <= ROAD_WIDTH * 0.52) {
      if (z >= BRIDGE_RAMP_START_Z && z <= BRIDGE_RAMP_END_Z) {
        if (z < BRIDGE_DECK_START_Z) {
          const t = (z - BRIDGE_RAMP_START_Z) / (BRIDGE_DECK_START_Z - BRIDGE_RAMP_START_Z);
          const smooth = t * t * (3 - 2 * t);
          return BRIDGE_DECK_HEIGHT * smooth;
        }
        if (z <= BRIDGE_DECK_END_Z) {
          return BRIDGE_DECK_HEIGHT;
        }
        const t = (BRIDGE_RAMP_END_Z - z) / (BRIDGE_RAMP_END_Z - BRIDGE_DECK_END_Z);
        const smooth = t * t * (3 - 2 * t);
        return BRIDGE_DECK_HEIGHT * smooth;
      }
    }
  }
  // Raised sidewalks on non-road block perimeters? Keep physics ground smooth at 0 except bridges
  // so driving onto curbs doesn't jitter violently.
  return 0;
}

export function isOnBridge(x: number, z: number): boolean {
  for (let i = 0; i < BRIDGE_X.length; i++) {
    if (Math.abs(x - BRIDGE_X[i]) <= ROAD_WIDTH * 0.52 && z >= BRIDGE_RAMP_START_Z && z <= BRIDGE_RAMP_END_Z) {
      return true;
    }
  }
  return false;
}

export function getDistrictName(x: number, z: number): string {
  if (z >= RIVER_MIN_Z - 4 && z <= RIVER_MAX_Z + 4) {
    if (Math.abs(x) < 12) return 'Dominic Grand Bridge';
    return 'Dominic River Crossing';
  }
  if (z > RIVER_MAX_Z + 4) {
    if (x > 95 && z < 175) return 'South Harbor Park';
    return 'Oakwood Suburbs';
  }
  if (x >= -172 && x <= -98 && z >= -82 && z <= -8) {
    return 'Dominic Central Park';
  }
  if (z >= 8 && z <= 60) {
    if (x <= -98) return 'West Riverfront Park';
    return 'Harborview Shops & Promenade';
  }
  if (z < -85 && x >= -85 && x <= 175) {
    return 'Financial Core';
  }
  if (x < -95) return 'Westgate Residences';
  return 'Downtown Dominic';
}

export const VEHICLE_SPECS: VehicleSpec[] = [
  {
    id: 'apex-veloce',
    name: 'Apex Veloce GT',
    category: 'Italian Supercar',
    primaryColor: 0xd92638,
    accentColor: 0x181c24,
    interiorColor: 0x26211e,
    topSpeedKmh: 285,
    maxSpeed: 54,
    acceleration: 28,
    brakePower: 46,
    reverseSpeed: 18,
    turnRate: 2.35,
    driftGrip: 4.4,
    spawnX: 20,
    spawnZ: -5.5,
    spawnRotY: Math.PI / 2,
    locationLabel: 'Downtown Plaza',
  },
  {
    id: 'solaris-hyperion',
    name: 'Solaris Hyperion',
    category: 'Track Hypercar',
    primaryColor: 0xf59e0b,
    accentColor: 0x11151d,
    interiorColor: 0x1a1a1d,
    topSpeedKmh: 335,
    maxSpeed: 64,
    acceleration: 34,
    brakePower: 52,
    reverseSpeed: 20,
    turnRate: 2.2,
    driftGrip: 4.0,
    spawnX: 84,
    spawnZ: -95,
    spawnRotY: 0,
    locationLabel: 'Financial Core Tower',
  },
  {
    id: 'valkyrie-rs',
    name: 'Valkyrie RS',
    category: 'Aero Sport Coupe',
    primaryColor: 0x0ea5e9,
    accentColor: 0x0f172a,
    interiorColor: 0x1e293b,
    topSpeedKmh: 295,
    maxSpeed: 56,
    acceleration: 30,
    brakePower: 48,
    reverseSpeed: 18,
    turnRate: 2.65,
    driftGrip: 3.6,
    spawnX: -95.5,
    spawnZ: -45,
    spawnRotY: Math.PI,
    locationLabel: 'Central Park East Gate',
  },
  {
    id: 'obsidian-phantom',
    name: 'Obsidian Phantom',
    category: 'Luxury Grand Tourer',
    primaryColor: 0x272d38,
    accentColor: 0xcbd5e1,
    interiorColor: 0x6b3a24,
    topSpeedKmh: 270,
    maxSpeed: 51,
    acceleration: 25,
    brakePower: 44,
    reverseSpeed: 17,
    turnRate: 2.15,
    driftGrip: 4.8,
    spawnX: 95.5,
    spawnZ: 34,
    spawnRotY: 0,
    locationLabel: 'Harborview Boutiques',
  },
  {
    id: 'emerald-viper',
    name: 'Emerald Viper',
    category: 'Open-Top Roadster',
    primaryColor: 0x10b981,
    accentColor: 0x0f172a,
    interiorColor: 0xb47b48,
    topSpeedKmh: 280,
    maxSpeed: 53,
    acceleration: 29,
    brakePower: 47,
    reverseSpeed: 18,
    turnRate: 2.55,
    driftGrip: 3.8,
    roadster: true,
    spawnX: -48,
    spawnZ: 174.5,
    spawnRotY: -Math.PI / 2,
    locationLabel: 'Oakwood Suburbs',
  },
  {
    id: 'dominic-interceptor',
    name: 'Dominic Interceptor',
    category: 'Prototype Concept',
    primaryColor: 0xf1f5f9,
    accentColor: 0x0f172a,
    interiorColor: 0x1e293b,
    topSpeedKmh: 320,
    maxSpeed: 61,
    acceleration: 33,
    brakePower: 54,
    reverseSpeed: 21,
    turnRate: 2.45,
    driftGrip: 4.5,
    spawnX: -174.5,
    spawnZ: 38,
    spawnRotY: Math.PI,
    locationLabel: 'West Riverfront',
  },
];

export const MISSIONS: MissionDef[] = [
  {
    id: 'downtown-sprint',
    title: 'Downtown Skyline Sprint',
    district: 'Financial Core',
    description: 'Thread through the glass towers of the Financial Core and hit every checkpoint before time expires.',
    timeLimitSec: 75,
    reward: 2500,
    checkpoints: [
      { x: 0, z: -90, label: 'Metro Crossing' },
      { x: 90, z: -90, label: 'Hyperion Plaza' },
      { x: 90, z: -180, label: 'North Tower Turn' },
      { x: 0, z: -180, label: 'Apex Boulevard' },
      { x: -90, z: -180, label: 'Westgate Corner' },
      { x: -90, z: -90, label: 'Parkside Finish' },
    ],
  },
  {
    id: 'grand-bridge-dash',
    title: 'Triple Bridge Dash',
    district: 'Dominic River',
    description: 'Blast across all three Dominic River bridges at full throttle from West Arch to East Girder.',
    timeLimitSec: 85,
    reward: 3500,
    checkpoints: [
      { x: -90, z: 32, label: 'West Bridge Approach' },
      { x: -90, z: 145, label: 'Oakwood Landing' },
      { x: 0, z: 180, label: 'South Boulevard' },
      { x: 0, z: 32, label: 'Grand Cable Bridge' },
      { x: 90, z: 0, label: 'Harborview Turn' },
      { x: 90, z: 145, label: 'East Bridge Finish' },
    ],
  },
  {
    id: 'park-harbor-circuit',
    title: 'Park & Harbor Circuit',
    district: 'Central Park & Harborview',
    description: 'Complete a fast street circuit wrapping around Dominic Central Park and the Riverfront Shops.',
    timeLimitSec: 80,
    reward: 3000,
    checkpoints: [
      { x: -90, z: 0, label: 'Central Park South' },
      { x: -180, z: 0, label: 'West Promenade' },
      { x: -180, z: -90, label: 'Park Northwest' },
      { x: -90, z: -90, label: 'Park Fountain Gate' },
      { x: 0, z: 0, label: 'Downtown Hub' },
      { x: 180, z: 0, label: 'Harbor East Finish' },
    ],
  },
  {
    id: 'oakwood-coast-run',
    title: 'Oakwood Cross-City Run',
    district: 'Citywide',
    description: 'Cross the entire metropolis from the northern towers down to Oakwood Suburbs in record time.',
    timeLimitSec: 90,
    reward: 4000,
    checkpoints: [
      { x: 180, z: -180, label: 'Northeast Spire' },
      { x: 90, z: -90, label: 'Midtown Turn' },
      { x: 0, z: 0, label: 'Plaza Straight' },
      { x: 0, z: 90, label: 'Grand Bridge Crown' },
      { x: 0, z: 180, label: 'Oakwood Junction' },
      { x: -175, z: 180, label: 'Coastal Overlook' },
    ],
  },
];
