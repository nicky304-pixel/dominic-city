import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play } from 'lucide-react';
import { Minimap } from './components/Minimap';
import { PauseMenu } from './components/PauseMenu';
import { MISSIONS, VEHICLE_SPECS } from './game/cityLayout';
import { GameEngine } from './game/GameEngine';
import { GameSettings, HudState, TimeOfDay } from './game/types';

const INITIAL_HUD: HudState = {
  started: false,
  paused: false,
  pointerLocked: false,
  mode: 'foot',
  zoneName: 'Downtown Dominic',
  playerX: 14,
  playerZ: -4,
  playerYaw: 0,
  speedKmh: 0,
  rpmRatio: 0,
  gear: 'N',
  vehicleName: null,
  vehicleCategory: null,
  nearbyVehicleName: null,
  nearbyVehicleId: null,
  score: 0,
  collectedVehicleIds: [],
  completedMissionIds: [],
  activeMission: null,
  bannerMessage: null,
  bannerType: 'info',
  minimapMarkers: [],
  webglLost: false,
  isSoftwareRenderer: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [settings, setSettings] = useState<GameSettings>({
    quality: 'balanced',
    timeOfDay: 'golden',
    mouseSensitivity: 1.0,
    muted: false,
    volume: 0.45,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    const onToggleHud = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') {
        setControlsCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onToggleHud);

    return () => {
      window.removeEventListener('keydown', onToggleHud);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleUpdateSettings = (partial: Partial<GameSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
    engineRef.current?.updateSettings(partial);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b111e]">
      {/* Dedicated Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="fixed inset-0 z-0" />

      {/* WebGL Context Lost Fallback */}
      {hud.webglLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b111e]/95 text-center p-6">
          <div className="max-w-md space-y-3">
            <h2 className="font-display text-2xl font-bold text-white">Graphics Context Interrupted</h2>
            <p className="text-sm text-slate-300">
              WebGL paused momentarily while your GPU reset. Refreshing or waiting a second will restore Dominic City.
            </p>
          </div>
        </div>
      )}

      {/* Title / Launch Screen over Live 3D Orbiting City */}
      {!hud.started && (
        <div className="fixed inset-0 z-20 flex items-end md:items-center justify-start p-6 md:p-14 bg-gradient-to-r from-[#070b14]/88 via-[#070b14]/45 to-transparent pointer-events-auto">
          <div className="max-w-xl space-y-6">
            <div className="space-y-2">
              <div className="text-xs font-medium tracking-widest uppercase text-amber-400">
                Open-World 3D Driving & Exploration
              </div>
              <h1 className="font-display text-5xl md:text-6xl font-extrabold tracking-tight text-white">
                DOMINIC CITY
              </h1>
              <p className="text-base text-slate-200 leading-relaxed max-w-md">
                Explore a living 3D metropolis with towering skyscrapers, three river bridges, parks, moving traffic, and six collectible supercars.
              </p>
            </div>

            {/* Atmosphere selector */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-300">Atmosphere</div>
              <div className="inline-flex items-center gap-1.5 p-1 rounded-lg bg-[#0d1424]/90 border border-white/10">
                {([
                  ['golden', 'Golden Hour'],
                  ['noon', 'High Noon'],
                  ['twilight', 'Twilight'],
                ] as [TimeOfDay, string][]).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => handleUpdateSettings({ timeOfDay: id })}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      settings.timeOfDay === id
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                onClick={() => engineRef.current?.startGame()}
                className="flex items-center gap-2.5 px-7 py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base tracking-wide transition-colors shadow-lg cursor-pointer whitespace-nowrap"
              >
                <Play className="w-5 h-5 fill-current" />
                Enter Dominic City
              </button>
              <div className="text-xs text-slate-300 space-y-0.5">
                <div>WASD Move & Drive · Mouse Drag Camera</div>
                <div>Space Jump / Handbrake · E Enter Car · Esc Pause</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Active Gameplay HUD (100% Unobstructed Center Viewport) */}
      {hud.started && !hud.paused && (
        <div className="fixed inset-0 z-10 pointer-events-none">
          {/* Top-Left: Minimap & Zone */}
          <div className="absolute top-4 left-4">
            <Minimap
              playerX={hud.playerX}
              playerZ={hud.playerZ}
              playerYaw={hud.playerYaw}
              zoneName={hud.zoneName}
              markers={hud.minimapMarkers}
            />
          </div>

          {/* Top-Center: Active Mission Progress & Event Banner */}
          <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-md w-full px-4">
            {hud.activeMission && (
              <div className="px-4 py-2 rounded-lg bg-[#0b111e]/90 border border-amber-400/35 flex items-center gap-4 shadow-lg">
                <div>
                  <div className="text-xs font-semibold text-amber-300">
                    {hud.activeMission.title}
                  </div>
                  <div className="text-[11px] text-slate-300 tabular-nums">
                    Checkpoint {hud.activeMission.checkpointIndex + 1}/{hud.activeMission.totalCheckpoints} · {hud.activeMission.distanceMeters}m away
                  </div>
                </div>
                <div className="font-display text-xl font-bold text-white tabular-nums">
                  {Math.ceil(hud.activeMission.timeRemaining)}s
                </div>
              </div>
            )}

            {hud.bannerMessage && (
              <div
                className={`px-4 py-2 rounded-lg text-xs font-semibold border shadow-lg text-center ${
                  hud.bannerType === 'success'
                    ? 'bg-emerald-950/90 border-emerald-400/40 text-emerald-200'
                    : hud.bannerType === 'warning'
                    ? 'bg-rose-950/90 border-rose-400/40 text-rose-200'
                    : 'bg-[#0b111e]/90 border-white/15 text-slate-100'
                }`}
              >
                {hud.bannerMessage}
              </div>
            )}
          </div>

          {/* Top-Right: Score, Collection Count & Pause Button */}
          <div className="absolute top-4 right-4 flex items-center gap-3 pointer-events-auto">
            <div className="px-3.5 py-2 rounded-lg bg-[#0b111e]/90 border border-white/10 text-right">
              <div className="font-mono-nums text-sm font-bold text-white">
                {hud.score.toLocaleString()} pts
              </div>
              <div className="text-[11px] text-slate-300 tabular-nums">
                {hud.collectedVehicleIds.length}/{VEHICLE_SPECS.length} Cars · {hud.completedMissionIds.length}/{MISSIONS.length} Missions
              </div>
            </div>
            <button
              onClick={() => engineRef.current?.setPaused(true)}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#0b111e]/90 hover:bg-[#172238] border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Pause className="w-3.5 h-3.5" />
              Menu (Esc)
            </button>
          </div>

          {/* Bottom-Right: Speedometer when driving */}
          {hud.mode === 'driving' && hud.vehicleName && (
            <div className="absolute bottom-5 right-5 w-52 p-3.5 rounded-xl bg-[#0b111e]/92 border border-white/15 shadow-xl">
              <div className="flex items-baseline justify-between">
                <span className="font-display text-4xl font-extrabold text-white tabular-nums leading-none">
                  {hud.speedKmh}
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-medium text-slate-400">km/h</span>
                  <span className="font-display text-lg font-bold text-amber-400 w-5 text-center">
                    {hud.gear}
                  </span>
                </div>
              </div>
              <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-transform duration-75 origin-left"
                  style={{ transform: `scaleX(${Math.max(0.05, hud.rpmRatio)})` }}
                />
              </div>
              <div className="mt-2 text-xs font-medium text-slate-300 truncate">
                {hud.vehicleName}
              </div>
            </div>
          )}

          {/* Bottom-Center: Vehicle Prompt & Collapsible Controls Dock */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-[94vw]">
            {hud.mode === 'foot' && hud.nearbyVehicleName && (
              <div className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs shadow-lg whitespace-nowrap">
                Press [E] to enter {hud.nearbyVehicleName}
              </div>
            )}

            <div className="flex flex-col items-center pointer-events-auto">
              <button
                onClick={() => setControlsCollapsed((c) => !c)}
                className="flex items-center gap-1.5 px-3 py-1 rounded-t-md bg-[#0b111e]/90 border border-b-0 border-white/15 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
              >
                {controlsCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                {controlsCollapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}
              </button>

              {!controlsCollapsed && (
                <div className="px-4 py-2 rounded-lg bg-[#0b111e]/90 border border-white/15 text-xs text-slate-300 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 shadow-xl">
                  <span>
                    <strong className="text-white font-semibold">WASD</strong> {hud.mode === 'driving' ? 'Drive & Steer' : 'Move'}
                  </span>
                  <span>
                    <strong className="text-white font-semibold">Mouse Drag</strong> Camera
                  </span>
                  <span>
                    <strong className="text-white font-semibold">Space</strong> {hud.mode === 'driving' ? 'Handbrake' : 'Jump'}
                  </span>
                  {hud.mode === 'foot' && (
                    <span>
                      <strong className="text-white font-semibold">Shift</strong> Run
                    </span>
                  )}
                  <span>
                    <strong className="text-white font-semibold">E</strong> {hud.mode === 'driving' ? 'Exit Car' : 'Enter Car'}
                  </span>
                  <span>
                    <strong className="text-white font-semibold">Esc</strong> Missions & Garage
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu Overlay */}
      {hud.started && hud.paused && (
        <PauseMenu
          hud={hud}
          settings={settings}
          onResume={() => engineRef.current?.setPaused(false)}
          onStartMission={(id) => engineRef.current?.startMission(id)}
          onCancelMission={() => engineRef.current?.cancelMission()}
          onSummonVehicle={(id) => engineRef.current?.summonAndEnterVehicle(id)}
          onUpdateSettings={handleUpdateSettings}
        />
      )}
    </div>
  );
}
