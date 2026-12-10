import { useEffect, useRef } from 'react';
import {
  BRIDGE_RAMP_END_Z,
  BRIDGE_RAMP_START_Z,
  BRIDGE_X,
  EW_ROADS_Z,
  NS_ROADS_X,
  RIVER_MAX_Z,
  RIVER_MIN_Z,
} from '../game/cityLayout';
import { MinimapMarker } from '../game/types';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  zoneName: string;
  markers: MinimapMarker[];
}

export function Minimap({ playerX, playerZ, playerYaw, zoneName, markers }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 164;
    const r = size / 2;
    const scale = 0.56; // pixels per world meter

    ctx.clearRect(0, 0, size, size);

    ctx.save();
    // Circular radar mask
    ctx.beginPath();
    ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.clip();

    // Base city slate
    ctx.fillStyle = '#0f1726';
    ctx.fillRect(0, 0, size, size);

    // Helper: world (wx, wz) -> minimap (mx, my) centered on player
    const toMap = (wx: number, wz: number): [number, number] => [
      r + (wx - playerX) * scale,
      r + (wz - playerZ) * scale,
    ];

    // Central Park & Waterfront Park tint
    const drawPark = (x1: number, z1: number, x2: number, z2: number) => {
      const [mx1, mz1] = toMap(x1, z1);
      ctx.fillStyle = '#1b3a2b';
      ctx.fillRect(mx1, mz1, (x2 - x1) * scale, (z2 - z1) * scale);
    };
    drawPark(-168, -78, -102, -12);
    drawPark(-168, 12, -102, 52);
    drawPark(102, 128, 168, 168);

    // Dominic River
    const [, rTop] = toMap(0, RIVER_MIN_Z);
    const [, rBot] = toMap(0, RIVER_MAX_Z);
    ctx.fillStyle = '#164e73';
    ctx.fillRect(0, rTop, size, rBot - rTop);

    // Roads
    ctx.fillStyle = '#2d3748';
    EW_ROADS_Z.forEach((rz) => {
      const [rx1, ry] = toMap(-220, rz);
      ctx.fillRect(rx1, ry - 8 * scale, 440 * scale, 16 * scale);
    });
    NS_ROADS_X.forEach((rx) => {
      const isBridge = BRIDGE_X.includes(rx as (typeof BRIDGE_X)[number]);
      const [mx, myN] = toMap(rx, -220);
      const [, myMidN] = toMap(rx, isBridge ? RIVER_MAX_Z + 80 : 58);
      ctx.fillRect(mx - 8 * scale, myN, 16 * scale, myMidN - myN);

      if (!isBridge) {
        const [, myS1] = toMap(rx, 124);
        const [, myS2] = toMap(rx, 248);
        ctx.fillRect(mx - 8 * scale, myS1, 16 * scale, myS2 - myS1);
      }
    });

    // Bridges highlight
    ctx.fillStyle = '#64748b';
    BRIDGE_X.forEach((bx) => {
      const [mx, my1] = toMap(bx, BRIDGE_RAMP_START_Z);
      const [, my2] = toMap(bx, BRIDGE_RAMP_END_Z);
      ctx.fillRect(mx - 8 * scale, my1, 16 * scale, my2 - my1);
    });

    // Markers (Traffic, Collectible Supercars, Checkpoints)
    markers.forEach((m) => {
      const [mx, my] = toMap(m.x, m.z);
      if (m.type === 'traffic') {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
      } else if (m.type === 'vehicle' || m.type === 'collected_vehicle') {
        ctx.fillStyle = m.type === 'vehicle' ? '#38bdf8' : '#64748b';
        ctx.beginPath();
        ctx.arc(mx, my, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f1726';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (m.type === 'checkpoint') {
        // Clamp checkpoint indicator inside radar edge so GPS always guides player
        const dx = mx - r;
        const dy = my - r;
        const dist = Math.hypot(dx, dy);
        const maxR = r - 9;
        const drawX = dist > maxR ? r + (dx / dist) * maxR : mx;
        const drawY = dist > maxR ? r + (dy / dist) * maxR : my;

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(drawX, drawY, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    });

    // Player heading arrow at center
    ctx.save();
    ctx.translate(r, r);
    // In Three.js +Z is south (down on map), +X is east (right on map), rotY=0 faces +Z (down)
    ctx.rotate(-playerYaw);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(0, 7);   // nose pointing +Z (down when yaw=0)
    ctx.lineTo(-5, -5);
    ctx.lineTo(0, -2.5);
    ctx.lineTo(5, -5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // Crisp outer border
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(r, r, r - 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }, [playerX, playerZ, playerYaw, markers]);

  return (
    <div className="flex flex-col items-start gap-1.5 select-none">
      <div className="relative w-[164px] h-[164px] rounded-full bg-[#0b111e] shadow-xl">
        <canvas ref={canvasRef} width={164} height={164} className="w-[164px] h-[164px] rounded-full block" />
        <span className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[10px] font-display font-bold text-slate-300 tracking-wider">
          N
        </span>
      </div>
      <div className="px-2.5 py-1 rounded-md bg-[#0b111e]/90 border border-white/10 text-xs font-medium text-slate-200 tracking-tight">
        {zoneName}
      </div>
    </div>
  );
}
