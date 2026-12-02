import React from 'react';
import type {
  CarModelSpec,
  CircuitProfile,
  DriverSeasonPerformance,
  SimDriverResult,
  SimLapSnapshot,
} from '../types/f1';
import { formatPaceDelta } from '../lib/paceEngine';
import { getTeamPalette } from '../data/teamColors';

/**
 * Diverging horizontal pace delta chart centered on Field Mean (0.000s).
 * Faster drivers extend left (negative delta), slower drivers extend right (positive delta).
 */
export function PaceDeltaBarChart({
  rows,
  maxItems = 14,
}: {
  rows: Array<{
    id: string;
    label: string;
    sublabel?: string;
    constructorId?: string;
    delta: number;
  }>;
  maxItems?: number;
}) {
  const sliced = rows.slice(0, maxItems);
  if (sliced.length === 0) return null;

  const maxAbs = Math.max(0.5, ...sliced.map((r) => Math.abs(r.delta)));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-subtle font-mono px-1">
        <span>Faster than mean (-{maxAbs.toFixed(2)}s)</span>
        <span>Field Mean (0.000s)</span>
        <span>Slower (+{maxAbs.toFixed(2)}s)</span>
      </div>
      <div className="space-y-1.5">
        {sliced.map((r) => {
          const pct = Math.min(48, (Math.abs(r.delta) / maxAbs) * 48);
          const isFaster = r.delta <= 0;
          const color = r.constructorId
            ? getTeamPalette(r.constructorId).accent
            : 'var(--team-accent)';

          return (
            <div
              key={r.id}
              className="grid grid-cols-[120px_1fr_76px] sm:grid-cols-[150px_1fr_80px] items-center gap-3 text-xs"
            >
              <div className="truncate font-medium text-ink" title={r.label}>
                {r.label}
              </div>
              <div className="relative h-5 bg-elevated rounded-sm overflow-hidden">
                <div
                  className="absolute top-0 bottom-0 left-1/2 w-px bg-line-strong"
                  aria-hidden="true"
                />
                <div
                  className="absolute top-1 bottom-1 rounded-xs transition-all duration-200"
                  style={{
                    backgroundColor: color,
                    opacity: isFaster ? 0.92 : 0.55,
                    left: isFaster ? `${50 - pct}%` : '50%',
                    width: `${Math.max(1.5, pct)}%`,
                  }}
                />
              </div>
              <div
                className={`text-right font-mono tabular-nums font-medium ${
                  isFaster
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatPaceDelta(r.delta)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Season-by-season career pace timeline showing driver's delta relative to field mean (0.000s).
 * Higher on the chart = faster (more negative delta).
 */
export function SeasonPaceTimeline({
  seasons,
  accentColor,
}: {
  seasons: DriverSeasonPerformance[];
  accentColor: string;
}) {
  const ordered = [...seasons].sort((a, b) => a.season - b.season);
  if (ordered.length === 0) return null;

  const width = 680;
  const height = 220;
  const padL = 52;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxAbs = Math.max(
    0.8,
    ...ordered.map((s) => Math.max(Math.abs(s.paceDeltaVsMean), Math.abs(s.qualiDeltaVsMean)))
  );
  const yMax = Number((maxAbs * 1.15).toFixed(2));
  const yMin = -yMax;

  // Map delta -> Y so faster (negative) is higher up
  const yFor = (delta: number) => padT + ((delta - yMin) / (yMax - yMin)) * plotH;
  const xFor = (idx: number) =>
    ordered.length === 1 ? padL + plotW / 2 : padL + (idx / (ordered.length - 1)) * plotW;

  const zeroY = yFor(0);
  const overallPath = ordered
    .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(idx).toFixed(1)} ${yFor(s.paceDeltaVsMean).toFixed(1)}`)
    .join(' ');
  const qualiPath = ordered
    .map((s, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(idx).toFixed(1)} ${yFor(s.qualiDeltaVsMean).toFixed(1)}`)
    .join(' ');

  const ticks = [-yMax, -yMax / 2, 0, yMax / 2, yMax];

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto min-w-[460px]"
        role="img"
        aria-label="Season by season pace delta relative to field mean"
      >
        {/* Horizontal gridlines */}
        {ticks.map((t, i) => {
          const y = yFor(t);
          const isZero = Math.abs(t) < 0.001;
          return (
            <g key={i}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke={isZero ? 'var(--border-strong)' : 'var(--border-subtle)'}
                strokeWidth={isZero ? 1.5 : 1}
                strokeDasharray={isZero ? undefined : '3 3'}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-subtle text-[10px] font-mono"
              >
                {t === 0 ? '0.00s' : `${t > 0 ? '+' : ''}${t.toFixed(2)}s`}
              </text>
            </g>
          );
        })}

        {/* Faster / Slower annotations */}
        <text x={padL + 6} y={padT + 10} className="fill-emerald-600 dark:fill-emerald-400 text-[9px] font-mono">
          Faster than field mean
        </text>
        <text x={padL + 6} y={height - padB - 4} className="fill-rose-600 dark:fill-rose-400 text-[9px] font-mono">
          Slower than field mean
        </text>

        {/* Qualifying dashed trace */}
        {ordered.length > 1 && (
          <path
            d={qualiPath}
            fill="none"
            stroke="var(--text-subtle)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            opacity={0.75}
          />
        )}

        {/* Overall pace trace */}
        {ordered.length > 1 && (
          <path
            d={overallPath}
            fill="none"
            stroke={accentColor}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {/* Data points */}
        {ordered.map((s, idx) => {
          const cx = xFor(idx);
          const cy = yFor(s.paceDeltaVsMean);
          const showLabel =
            ordered.length <= 12 ||
            idx === 0 ||
            idx === ordered.length - 1 ||
            idx % Math.ceil(ordered.length / 8) === 0;
          return (
            <g key={s.season}>
              <line
                x1={cx}
                x2={cx}
                y1={zeroY}
                y2={cy}
                stroke={accentColor}
                strokeOpacity={0.22}
                strokeWidth={1}
              />
              <circle cx={cx} cy={cy} r={3.5} fill={accentColor} stroke="var(--bg-surface)" strokeWidth={1.5}>
                <title>
                  {s.season} ({s.carModel}): Overall {formatPaceDelta(s.paceDeltaVsMean)} · Quali{' '}
                  {formatPaceDelta(s.qualiDeltaVsMean)}
                </title>
              </circle>
              {showLabel && (
                <text
                  x={cx}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-muted text-[10px] font-mono"
                >
                  {s.season}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="flex items-center gap-5 text-xs text-muted mt-1 px-2">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block w-4 h-0.5" style={{ backgroundColor: accentColor }} />
          Overall Mean Delta
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block w-4 h-0.5 border-t border-dashed border-subtle" />
          Qualifying Delta
        </span>
      </div>
    </div>
  );
}

/**
 * 6-axis Spider / Radar Chart comparing up to 4 same-season F1 car models.
 */
export function CarRadarChart({ cars }: { cars: CarModelSpec[] }) {
  if (cars.length === 0) return null;

  const axes = [
    { key: 'sector1Score' as const, label: 'Sector 1 (Power)' },
    { key: 'sector2Score' as const, label: 'Sector 2 (Aero)' },
    { key: 'sector3Score' as const, label: 'Sector 3 (Traction)' },
    { key: 'aeroEfficiency' as const, label: 'Aero Efficiency' },
    { key: 'tyrePreservation' as const, label: 'Tyre Life' },
    { key: 'reliabilityPct' as const, label: 'Reliability' },
  ];

  const width = 420;
  const height = 320;
  const cx = width / 2;
  const cy = height / 2;
  const radius = 94;
  const rings = [25, 50, 75, 100];

  const pointFor = (axisIdx: number, value: number) => {
    const angle = (Math.PI * 2 * axisIdx) / axes.length - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, value)) / 100) * radius;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-[400px] h-auto"
        role="img"
        aria-label="Car model telemetry comparison radar chart"
      >
        {/* Concentric rings */}
        {rings.map((ring) => {
          const pts = axes
            .map((_, i) => {
              const p = pointFor(i, ring);
              return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
            })
            .join(' ');
          return (
            <polygon
              key={ring}
              points={pts}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth={1}
            />
          );
        })}

        {/* Axis lines & non-overlapping labels */}
        {axes.map((ax, i) => {
          const end = pointFor(i, 100);
          const lbl = pointFor(i, 118);
          const dx = lbl.x - cx;
          const anchor = Math.abs(dx) < 8 ? 'middle' : dx > 0 ? 'start' : 'end';
          const yNudge = Math.abs(dx) < 8 ? (lbl.y < cy ? -4 : 10) : 3;
          return (
            <g key={ax.key}>
              <line
                x1={cx}
                y1={cy}
                x2={end.x}
                y2={end.y}
                stroke="var(--border-subtle)"
                strokeWidth={1}
              />
              <text
                x={lbl.x + (anchor === 'start' ? 4 : anchor === 'end' ? -4 : 0)}
                y={lbl.y + yNudge}
                textAnchor={anchor}
                className="fill-muted text-[10px] font-mono"
              >
                {ax.label}
              </text>
            </g>
          );
        })}

        {/* Car polygons */}
        {cars.map((car) => {
          const pts = axes
            .map((ax, i) => {
              const p = pointFor(i, car[ax.key]);
              return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
            })
            .join(' ');
          return (
            <g key={car.id}>
              <polygon
                points={pts}
                fill={car.color.accent}
                fillOpacity={0.14}
                stroke={car.color.accent}
                strokeWidth={2}
              />
              {axes.map((ax, i) => {
                const p = pointFor(i, car[ax.key]);
                return (
                  <circle
                    key={ax.key}
                    cx={p.x}
                    cy={p.y}
                    r={3}
                    fill={car.color.accent}
                    stroke="var(--bg-surface)"
                    strokeWidth={1}
                  >
                    <title>
                      {car.modelName} · {ax.label}: {car[ax.key]}/100
                    </title>
                  </circle>
                );
              })}
            </g>
          );
        })}
      </svg>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 mt-2 text-xs">
        {cars.map((car) => (
          <div key={car.id} className="inline-flex items-center gap-2 text-ink font-medium">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: car.color.accent }}
            />
            <span>{car.modelName}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Interactive SVG Circuit Track Replay showing simulated car positions on the selected lap.
 */
export function CircuitReplayCanvas({
  circuit,
  snapshot,
  results,
}: {
  circuit: CircuitProfile;
  snapshot: SimLapSnapshot | null;
  results: SimDriverResult[];
}) {
  const pathRef = React.useRef<SVGPathElement | null>(null);
  const [totalLen, setTotalLen] = React.useState(0);

  React.useEffect(() => {
    if (pathRef.current) {
      setTotalLen(pathRef.current.getTotalLength());
    }
  }, [circuit.svgPath]);

  const colorMap = React.useMemo(
    () => new Map(results.map((r) => [r.slotId, r.carColor])),
    [results]
  );

  const markers = React.useMemo(() => {
    if (!snapshot || !pathRef.current || totalLen <= 0) return [];
    const liveLen = pathRef.current.getTotalLength() || totalLen;
    if (liveLen <= 0) return [];
    const active = snapshot.standings.filter((s) => !s.retired).slice(0, 12);
    return active.map((st, idx) => {
      // Position cars smoothly along track based on lap progress and gap to leader
      const lapPhase = (snapshot.lap * 0.23) % 1;
      const gapFrac = Math.min(0.82, st.gapToLeaderSec / Math.max(55, circuit.baseLapSec));
      const frac = ((lapPhase - gapFrac) % 1 + 1) % 1;
      const pt = pathRef.current!.getPointAtLength(Math.min(liveLen, frac * liveLen));
      return {
        slotId: st.slotId,
        code: st.code,
        pos: idx + 1,
        x: pt.x,
        y: pt.y,
        color: colorMap.get(st.slotId) || '#e10600',
      };
    });
  }, [snapshot, totalLen, circuit.svgPath, circuit.baseLapSec, colorMap]);

  return (
    <div className="relative bg-elevated/60 border border-line rounded-lg p-4">
      <div className="flex items-center justify-between text-xs text-muted mb-2">
        <span className="font-medium text-ink">{circuit.name}</span>
        <span className="font-mono tabular-nums">
          {circuit.lengthKm.toFixed(3)} km · {circuit.laps} laps
        </span>
      </div>
      <svg
        viewBox="0 0 200 120"
        className="w-full h-48"
        role="img"
        aria-label={`${circuit.name} track map with simulated car markers`}
      >
        {/* Track base asphalt */}
        <path
          d={circuit.svgPath}
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth={7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Track centerline */}
        <path
          ref={pathRef}
          d={circuit.svgPath}
          fill="none"
          stroke="var(--text-subtle)"
          strokeOpacity={0.45}
          strokeWidth={1.2}
          strokeDasharray="3 3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Animated car markers */}
        {markers.map((m) => (
          <g key={m.slotId} transform={`translate(${m.x.toFixed(1)}, ${m.y.toFixed(1)})`}>
            <circle
              r={m.pos <= 3 ? 4.4 : 3.2}
              fill={m.color}
              stroke="var(--bg-surface)"
              strokeWidth={1.2}
            />
            {m.pos <= 3 && (
              <text
                y={-6.5}
                textAnchor="middle"
                className="fill-ink text-[6.5px] font-mono font-semibold"
              >
                {m.code}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Lap-by-lap position trace chart for the top 8 finishers in a simulated race.
 */
export function LapPositionChart({
  lapSnapshots,
  results,
}: {
  lapSnapshots: SimLapSnapshot[];
  results: SimDriverResult[];
}) {
  if (lapSnapshots.length === 0 || results.length === 0) return null;

  const tracked = results.slice(0, Math.min(8, results.length));
  const totalLaps = lapSnapshots.length;

  // Scale Y-axis dynamically to the actual range occupied by the top 8 finishers so lines & labels breathe
  let maxObservedPos = Math.max(8, tracked.length);
  for (const driver of tracked) {
    for (const snap of lapSnapshots) {
      const st = snap.standings.find((s) => s.slotId === driver.slotId);
      if (st && st.position > maxObservedPos) maxObservedPos = st.position;
    }
  }
  const yDomainMax = Math.min(results.length, Math.max(10, maxObservedPos));

  const width = 660;
  const height = 225;
  const padL = 36;
  const padR = 64;
  const padT = 18;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xFor = (lapIdx: number) =>
    totalLaps <= 1 ? padL : padL + (lapIdx / (totalLaps - 1)) * plotW;
  const yFor = (pos: number) =>
    padT + ((Math.min(yDomainMax, Math.max(1, pos)) - 1) / Math.max(1, yDomainMax - 1)) * plotH;

  // Compute collision-free right-side label Y positions clamped within [padT, height - padB - 2]
  const labelPositions: number[] = [];
  const minLabelGap = 15;
  const maxLabelY = height - padB - 2;
  tracked.forEach((driver, idx) => {
    const rawY = yFor(driver.position);
    const prevY = idx > 0 ? labelPositions[idx - 1] : -999;
    labelPositions.push(Math.max(rawY, prevY + minLabelGap));
  });
  if (labelPositions.length > 0 && labelPositions[labelPositions.length - 1] > maxLabelY) {
    labelPositions[labelPositions.length - 1] = maxLabelY;
    for (let i = labelPositions.length - 2; i >= 0; i--) {
      if (labelPositions[i] > labelPositions[i + 1] - minLabelGap) {
        labelPositions[i] = Math.max(padT, labelPositions[i + 1] - minLabelGap);
      }
    }
  }

  const gridTicks = Array.from(new Set([1, Math.ceil(yDomainMax / 2), yDomainMax]));

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto min-w-[440px]"
        role="img"
        aria-label="Lap-by-lap race position chart"
      >
        {gridTicks.map((p) => (
          <g key={p}>
            <line
              x1={padL}
              x2={width - padR}
              y1={yFor(p)}
              y2={yFor(p)}
              stroke="var(--border-subtle)"
              strokeDasharray="2 3"
            />
            <text
              x={padL - 6}
              y={yFor(p) + 3.5}
              textAnchor="end"
              className="fill-subtle text-[9.5px] font-mono"
            >
              P{p}
            </text>
          </g>
        ))}

        {tracked.map((driver, dIdx) => {
          const pts: string[] = [];
          lapSnapshots.forEach((snap, idx) => {
            const st = snap.standings.find((s) => s.slotId === driver.slotId);
            if (st) {
              pts.push(`${idx === 0 ? 'M' : 'L'} ${xFor(idx).toFixed(1)} ${yFor(st.position).toFixed(1)}`);
            }
          });
          const labelY = labelPositions[dIdx] ?? yFor(driver.position);
          return (
            <g key={driver.slotId}>
              <path
                d={pts.join(' ')}
                fill="none"
                stroke={driver.carColor}
                strokeWidth={2}
                strokeLinejoin="round"
                opacity={0.92}
              />
              <text
                x={width - padR + 8}
                y={labelY + 3.5}
                className="text-[9.5px] font-mono font-semibold"
                fill={driver.carColor}
              >
                P{driver.position} {driver.code}
              </text>
            </g>
          );
        })}

        <text x={padL} y={height - 6} className="fill-subtle text-[9.5px] font-mono">
          Lap 1
        </text>
        <text x={width - padR} y={height - 6} textAnchor="end" className="fill-subtle text-[9.5px] font-mono">
          Lap {totalLaps}
        </text>
      </svg>
    </div>
  );
}
