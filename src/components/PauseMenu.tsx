import { useState } from 'react';
import { Car, Check, Flag, MapPin, Play, Settings, Volume2, VolumeX, X } from 'lucide-react';
import { MISSIONS, VEHICLE_SPECS } from '../game/cityLayout';
import { GameSettings, HudState, QualityPreset, TimeOfDay } from '../game/types';

interface PauseMenuProps {
  hud: HudState;
  settings: GameSettings;
  onResume: () => void;
  onStartMission: (missionId: string) => void;
  onCancelMission: () => void;
  onSummonVehicle: (vehicleId: string) => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
}

type TabId = 'missions' | 'garage' | 'settings';

export function PauseMenu({
  hud,
  settings,
  onResume,
  onStartMission,
  onCancelMission,
  onSummonVehicle,
  onUpdateSettings,
}: PauseMenuProps) {
  const [tab, setTab] = useState<TabId>('missions');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/80 p-4 pointer-events-auto">
      <div className="w-full max-w-4xl rounded-xl bg-[#0e1525] border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-baseline gap-3">
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              DOMINIC CITY
            </h2>
            <span className="text-xs text-slate-400">
              {hud.score.toLocaleString()} pts · {hud.collectedVehicleIds.length}/{VEHICLE_SPECS.length} Vehicles · {hud.completedMissionIds.length}/{MISSIONS.length} Missions
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onResume}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              Resume Game
            </button>
            <button
              onClick={onResume}
              aria-label="Close pause menu"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 px-6 py-3 bg-[#090e1a] border-b border-white/10">
          <button
            onClick={() => setTab('missions')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'missions' ? 'bg-white text-slate-950' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Flag className="w-4 h-4" />
            Driving Missions
          </button>
          <button
            onClick={() => setTab('garage')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'garage' ? 'bg-white text-slate-950' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Car className="w-4 h-4" />
            Vehicle Collection
          </button>
          <button
            onClick={() => setTab('settings')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'settings' ? 'bg-white text-slate-950' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Settings className="w-4 h-4" />
            Settings & Controls
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {tab === 'missions' && (
            <div className="space-y-4">
              {hud.activeMission && (
                <div className="flex items-center justify-between p-4 rounded-lg bg-amber-500/15 border border-amber-400/30">
                  <div>
                    <div className="text-sm font-semibold text-amber-300">
                      Active Mission: {hud.activeMission.title}
                    </div>
                    <div className="text-xs text-slate-300 mt-0.5 tabular-nums">
                      Checkpoint {hud.activeMission.checkpointIndex + 1} of {hud.activeMission.totalCheckpoints} · {Math.ceil(hud.activeMission.timeRemaining)}s remaining
                    </div>
                  </div>
                  <button
                    onClick={onCancelMission}
                    className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Abandon Mission
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {MISSIONS.map((m) => {
                  const completed = hud.completedMissionIds.includes(m.id);
                  const isActive = hud.activeMission?.id === m.id;
                  return (
                    <div
                      key={m.id}
                      className="p-4 rounded-lg bg-[#131c31] border border-white/10 flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-lg font-semibold text-white">
                            {m.title}
                          </h3>
                          {completed && (
                            <span className="flex items-center gap-1 text-xs font-medium text-emerald-400 shrink-0">
                              <Check className="w-3.5 h-3.5" />
                              Cleared
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {m.district} · {m.checkpoints.length} Checkpoints · {m.timeLimitSec}s · +{m.reward.toLocaleString()} pts
                        </div>
                        <p className="text-sm text-slate-300 mt-2.5 leading-relaxed">
                          {m.description}
                        </p>
                      </div>
                      <button
                        onClick={() => onStartMission(m.id)}
                        className={`w-full py-2 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            : 'bg-white/10 hover:bg-white text-white hover:text-slate-950'
                        }`}
                      >
                        {isActive ? 'Restart Mission' : completed ? 'Replay Mission' : 'Start Mission'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'garage' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {VEHICLE_SPECS.map((v) => {
                const collected = hud.collectedVehicleIds.includes(v.id);
                const hex = `#${v.primaryColor.toString(16).padStart(6, '0')}`;
                return (
                  <div
                    key={v.id}
                    className="p-4 rounded-lg bg-[#131c31] border border-white/10 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/25"
                            style={{ backgroundColor: hex }}
                          />
                          <h3 className="font-display text-base font-semibold text-white truncate">
                            {v.name}
                          </h3>
                        </div>
                        <span className={`text-xs font-medium shrink-0 ${collected ? 'text-emerald-400' : 'text-slate-400'}`}>
                          {collected ? 'Collected' : 'Locked'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1">
                        {v.category} · {v.topSpeedKmh} km/h
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-300 mt-2.5">
                        <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span>Parked at {v.locationLabel}</span>
                      </div>
                    </div>

                    <button
                      onClick={() => onSummonVehicle(v.id)}
                      disabled={!collected}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                        collected
                          ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer'
                          : 'bg-white/5 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {collected ? 'Summon & Drive' : 'Find in City to Unlock'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'settings' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-5">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-2">
                    Graphics Quality (Laptop Optimization)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['performance', 'balanced', 'high'] as QualityPreset[]).map((q) => (
                      <button
                        key={q}
                        onClick={() => onUpdateSettings({ quality: q })}
                        className={`py-2 px-3 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                          settings.quality === q
                            ? 'bg-white text-slate-950'
                            : 'bg-[#131c31] text-slate-300 hover:bg-white/10 border border-white/10'
                        }`}
                      >
                        {q === 'performance' ? 'Laptop Fast' : q}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-2">
                    Time of Day & Lighting
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      ['golden', 'Golden Hour'],
                      ['noon', 'High Noon'],
                      ['twilight', 'Twilight'],
                    ] as [TimeOfDay, string][]).map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => onUpdateSettings({ timeOfDay: id })}
                        className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          settings.timeOfDay === id
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-[#131c31] text-slate-300 hover:bg-white/10 border border-white/10'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-2">
                    <span>Audio Volume</span>
                    <button
                      onClick={() => onUpdateSettings({ muted: !settings.muted })}
                      className="flex items-center gap-1.5 text-slate-200 hover:text-white cursor-pointer"
                    >
                      {settings.muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                      {settings.muted ? 'Muted' : `${Math.round(settings.volume * 100)}%`}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.volume}
                    onChange={(e) => onUpdateSettings({ volume: parseFloat(e.target.value), muted: false })}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-2">
                    <span>Mouse Camera Sensitivity</span>
                    <span className="text-slate-200 tabular-nums">{settings.mouseSensitivity.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.2}
                    step={0.1}
                    value={settings.mouseSensitivity}
                    onChange={(e) => onUpdateSettings({ mouseSensitivity: parseFloat(e.target.value) })}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* Controls Reference */}
              <div className="p-4 rounded-lg bg-[#131c31] border border-white/10">
                <h3 className="font-display text-base font-semibold text-white mb-3">
                  Controls Reference
                </h3>
                <div className="space-y-2 text-sm">
                  {[
                    ['W A S D / Arrows', 'Move character / Drive, steer, reverse'],
                    ['Mouse Drag / Wheel', 'Rotate camera / Zoom distance'],
                    ['Space', 'Jump (on foot) / Handbrake drift (driving)'],
                    ['Shift', 'Run faster (on foot)'],
                    ['E', 'Enter or Exit nearest vehicle'],
                    ['Esc / P', 'Pause Menu, Missions & Garage'],
                    ['H', 'Toggle bottom controls bar'],
                  ].map(([key, desc]) => (
                    <div key={key} className="flex items-center justify-between gap-4 py-1.5 border-b border-white/5 last:border-0">
                      <span className="font-mono-nums text-xs font-semibold text-amber-400 shrink-0">
                        {key}
                      </span>
                      <span className="text-xs text-slate-300 text-right">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
