import { RUBEZH_COLLIDERS, RUBEZH_ROADS } from '../game/largeMapData';
import type { HudSnapshot } from '../game/types';
import { FLAG_BASES, MAP_COLLIDERS } from '../game/worldData';

interface MinimapProps {
  hud: HudSnapshot;
}

const SIZE = 128;

export function Minimap({ hud }: MinimapProps) {
  const isRubezh = hud.mapId === 'rubezh';
  const viewRange = isRubezh ? 195 : 62;
  const colliders = isRubezh ? RUBEZH_COLLIDERS : MAP_COLLIDERS;
  const half = SIZE / 2;
  const scale = half / viewRange;

  const toMap = (wx: number, wz: number) => {
    const dx = wx - hud.playerX;
    const dz = wz - hud.playerZ;
    // Rotate so camera forward (-Z at yaw=0) points straight UP on minimap
    const cos = Math.cos(hud.playerYaw);
    const sin = Math.sin(hud.playerYaw);
    const rx = dx * cos - dz * sin;
    const ry = dx * sin + dz * cos;
    return { x: half + rx * scale, y: half + ry * scale };
  };

  return (
    <div
      className="relative overflow-hidden border border-[#d6c9aa]/35"
      style={{
        width: SIZE,
        height: SIZE,
        backgroundColor: 'rgba(18, 22, 23, 0.8)',
        borderRadius: '4px',
        boxShadow: '0 4px 16px rgba(0,0,0,0.45)',
      }}
      aria-label="Тактический радар"
    >
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="block">
        <defs>
          <clipPath id="minimap-clip">
            <rect x="0" y="0" width={SIZE} height={SIZE} />
          </clipPath>
        </defs>

        {/* Subtle range rings */}
        <circle cx={half} cy={half} r={half * 0.45} fill="none" stroke="rgba(214,201,170,0.12)" strokeWidth="1" />
        <circle cx={half} cy={half} r={half * 0.88} fill="none" stroke="rgba(214,201,170,0.12)" strokeWidth="1" />
        <line x1={half} y1="0" x2={half} y2={SIZE} stroke="rgba(214,201,170,0.08)" strokeWidth="1" />
        <line x1="0" y1={half} x2={SIZE} y2={half} stroke="rgba(214,201,170,0.08)" strokeWidth="1" />

        <g clipPath="url(#minimap-clip)">
          {/* Road network on Полигон «Рубеж» */}
          {isRubezh &&
            RUBEZH_ROADS.map((rd) => {
              const a = toMap(rd.x1, rd.z1);
              const b = toMap(rd.x2, rd.z2);
              return (
                <line
                  key={rd.id}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={rd.surface === 'asphalt' ? 'rgba(90,98,104,0.75)' : 'rgba(130,115,92,0.52)'}
                  strokeWidth={rd.surface === 'asphalt' ? 3.2 : 2.0}
                />
              );
            })}

          {/* Real level geometry projected relative to player */}
          {colliders.map((c) => {
            if (c.kind === 'rock') return null;
            const p1 = toMap(c.minX, c.minZ);
            const p2 = toMap(c.maxX, c.minZ);
            const p3 = toMap(c.maxX, c.maxZ);
            const p4 = toMap(c.minX, c.maxZ);
            const fill =
              c.kind === 'tower'
                ? '#c89138'
                : c.kind === 'bunker'
                ? '#7a7e7b'
                : c.kind === 'tank'
                ? '#a8aeb0'
                : c.kind === 'solar'
                ? '#36658c'
                : c.kind === 'container'
                ? '#5e6b62'
                : 'rgba(180,174,158,0.5)';
            return (
              <polygon
                key={c.id}
                points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y} ${p4.x},${p4.y}`}
                fill={fill}
              />
            );
          })}

          {/* Pickups */}
          {hud.pickupPositions.map((p, i) => {
            const pt = toMap(p.x, p.z);
            if (p.kind === 'weapon') {
              return (
                <polygon
                  key={`pk-${i}`}
                  points={`${pt.x},${pt.y - 4.2} ${pt.x + 4.2},${pt.y} ${pt.x},${pt.y + 4.2} ${pt.x - 4.2},${pt.y}`}
                  fill="#44d7f5"
                  stroke="#101417"
                  strokeWidth="1"
                />
              );
            }
            return (
              <rect
                key={`pk-${i}`}
                x={pt.x - 2.2}
                y={pt.y - 2.2}
                width="4.4"
                height="4.4"
                fill={p.kind === 'medkit' ? '#52d681' : '#e8b53a'}
              />
            );
          })}

          {/* Explosive barrels */}
          {hud.barrelPositions.map((b, i) => {
            const pt = toMap(b.x, b.z);
            return <circle key={`br-${i}`} cx={pt.x} cy={pt.y} r="1.9" fill="#c94032" />;
          })}

          {/* Civilian vehicles */}
          {hud.vehicleBlips.map((v, i) => {
            const pt = toMap(v.x, v.z);
            const relDeg = ((hud.playerYaw - v.yaw) * 180) / Math.PI;
            return (
              <g key={`vh-${i}`} transform={`translate(${pt.x}, ${pt.y}) rotate(${relDeg})`}>
                <rect
                  x={v.kind === 'suv' ? -3.0 : -2.5}
                  y={v.kind === 'suv' ? -5.0 : -4.2}
                  width={v.kind === 'suv' ? 6.0 : 5.0}
                  height={v.kind === 'suv' ? 10.0 : 8.4}
                  rx="1.2"
                  fill={v.kind === 'suv' ? '#8ab2d6' : '#df7872'}
                  stroke="#121618"
                  strokeWidth="1"
                />
                <rect x="-1.8" y="-2.2" width="3.6" height="2.4" fill="#d9eefc" opacity="0.85" />
              </g>
            );
          })}

          {/* Allied squadmates */}
          {hud.allyBlips.map((a, i) => {
            const pt = toMap(a.x, a.z);
            const col = i === 0 ? '#38e59b' : '#42cfff';
            return (
              <g key={`al-${i}`}>
                <circle cx={pt.x} cy={pt.y} r="5.2" fill="rgba(0,0,0,0.68)" />
                <polygon
                  points={`${pt.x},${pt.y - 4.2} ${pt.x + 3.8},${pt.y + 3.4} ${pt.x - 3.8},${pt.y + 3.4}`}
                  fill={col}
                  stroke="#0c1312"
                  strokeWidth="0.9"
                />
              </g>
            );
          })}

          {/* Enemies */}
          {hud.enemyBlips.map((e, i) => {
            const pt = toMap(e.x, e.z);
            const isBoss = e.archetype === 'boss_juggernaut' || e.archetype === 'boss_valkyrie';
            if (isBoss) {
              const color = e.archetype === 'boss_juggernaut' ? '#ffa61a' : '#ff3b52';
              return (
                <g key={`en-${i}`}>
                  <circle cx={pt.x} cy={pt.y} r="7.4" fill="none" stroke={color} strokeWidth="1.2" strokeOpacity="0.85" />
                  <circle cx={pt.x} cy={pt.y} r="5.2" fill={color} stroke="#101417" strokeWidth="1.2" />
                </g>
              );
            }
            const color = e.archetype === 'heavy' ? '#f0aa2c' : e.archetype === 'marksman' ? '#46d1f0' : '#ff4c3b';
            const r = e.archetype === 'heavy' ? 4 : 3.2;
            return (
              <g key={`en-${i}`}>
                <circle cx={pt.x} cy={pt.y} r={r + 1.2} fill="rgba(0,0,0,0.65)" />
                <circle cx={pt.x} cy={pt.y} r={r} fill={color} />
              </g>
            );
          })}

          {/* Two-half sector divider & CTF bases/flags */}
          {hud.multiplayer && hud.multiplayerModeKind === 'ctf' && (() => {
            const dL = toMap(-78, 0);
            const dR = toMap(78, 0);
            const aBase = toMap(FLAG_BASES.alpha.x, FLAG_BASES.alpha.z);
            const bBase = toMap(FLAG_BASES.bravo.x, FLAG_BASES.bravo.z);
            const aFlagState = hud.ctfState?.flags.alpha;
            const bFlagState = hud.ctfState?.flags.bravo;
            const aFlagPt = aFlagState ? toMap(aFlagState.x, aFlagState.z) : aBase;
            const bFlagPt = bFlagState ? toMap(bFlagState.x, bFlagState.z) : bBase;
            return (
              <g>
                <line
                  x1={dL.x}
                  y1={dL.y}
                  x2={dR.x}
                  y2={dR.y}
                  stroke="rgba(235, 216, 155, 0.72)"
                  strokeWidth="1.4"
                  strokeDasharray="4 3"
                />
                <rect x={aBase.x - 4} y={aBase.y - 4} width="8" height="8" fill="none" stroke="#3b82f6" strokeWidth="1.3" />
                <rect x={bBase.x - 4} y={bBase.y - 4} width="8" height="8" fill="none" stroke="#ef4444" strokeWidth="1.3" />
                {(!aFlagState || aFlagState.status !== 'carried') && (
                  <polygon
                    points={`${aFlagPt.x},${aFlagPt.y - 4.5} ${aFlagPt.x + 4},${aFlagPt.y + 3} ${aFlagPt.x - 4},${aFlagPt.y + 3}`}
                    fill="#3b82f6"
                    stroke="#ffffff"
                    strokeWidth="0.9"
                  />
                )}
                {(!bFlagState || bFlagState.status !== 'carried') && (
                  <polygon
                    points={`${bFlagPt.x},${bFlagPt.y - 4.5} ${bFlagPt.x + 4},${bFlagPt.y + 3} ${bFlagPt.x - 4},${bFlagPt.y + 3}`}
                    fill="#ef4444"
                    stroke="#ffffff"
                    strokeWidth="0.9"
                  />
                )}
              </g>
            );
          })()}

          {/* Domination Control Points (A-E) */}
          {hud.dominationState?.points.map((pt) => {
            const mp = toMap(pt.x, pt.z);
            const col = pt.contested
              ? '#f59e0b'
              : pt.owner === 'alpha'
              ? '#3b82f6'
              : pt.owner === 'bravo'
              ? '#ef4444'
              : '#cbd5e1';
            return (
              <g key={pt.id}>
                <circle cx={mp.x} cy={mp.y} r="7.5" fill="rgba(12,16,19,0.78)" stroke={col} strokeWidth="1.4" />
                <text
                  x={mp.x}
                  y={mp.y + 3}
                  textAnchor="middle"
                  fill="#f8f4ec"
                  fontSize="8"
                  fontWeight="800"
                >
                  {pt.label}
                </text>
              </g>
            );
          })}

          {/* Remote multiplayer operators */}
          {hud.remotePlayerBlips.map((rp) => {
            const pt = toMap(rp.x, rp.z);
            if (!rp.alive) {
              return (
                <circle
                  key={`mp-${rp.id}`}
                  cx={pt.x}
                  cy={pt.y}
                  r="2.6"
                  fill="rgba(165,172,178,0.4)"
                  stroke="rgba(12,16,18,0.75)"
                  strokeWidth="0.9"
                />
              );
            }
            const blipColor =
              hud.multiplayerModeKind === 'ctf' || hud.multiplayerModeKind === 'domination'
                ? rp.team === 'alpha'
                  ? '#3b82f6'
                  : '#ef4444'
                : '#ff5247';
            return (
              <g key={`mp-${rp.id}`}>
                {rp.carryingFlag && (
                  <circle cx={pt.x} cy={pt.y} r="7.2" fill="none" stroke="#f0b93c" strokeWidth="1.3" />
                )}
                <circle cx={pt.x} cy={pt.y} r="5.6" fill="rgba(0,0,0,0.7)" />
                <polygon
                  points={`${pt.x},${pt.y - 4.4} ${pt.x + 4.4},${pt.y} ${pt.x},${pt.y + 4.4} ${pt.x - 4.4},${pt.y}`}
                  fill={blipColor}
                  stroke="#fff5eb"
                  strokeWidth="1"
                />
              </g>
            );
          })}
        </g>

        {/* Field-of-view cone */}
        <polygon
          points={`${half},${half} ${half - 24},${half - 44} ${half + 24},${half - 44}`}
          fill="rgba(235, 224, 198, 0.08)"
        />
        {/* Player chevron */}
        <polygon
          points={`${half},${half - 6} ${half - 4.5},${half + 5} ${half},${half + 2.5} ${half + 4.5},${half + 5}`}
          fill="#ebe4d4"
          stroke="#15181a"
          strokeWidth="1"
        />
      </svg>
      <div className="pointer-events-none absolute top-1 left-1.5 text-[9px] font-bold tracking-[0.14em] text-[#d6c9aa]/80">
        С
      </div>
    </div>
  );
}
