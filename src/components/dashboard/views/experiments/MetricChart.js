// Single-run or multi-run overlay SVG metric chart (no external charting library).
import React, { useState } from 'react';

const WIDTH = 640;
const HEIGHT = 220;
const PAD_L = 52;
const PAD_R = 20;
const PAD_T = 18;
const PAD_B = 30;

const PALETTE = ['#38bdf8', '#22c55e', '#f59e0b', '#a855f7', '#fb7185', '#14b8a6', '#eab308', '#818cf8'];

const fmt = (value) => {
    if (value == null || Number.isNaN(value)) return '-';
    if (Math.abs(value) >= 10000 || (value !== 0 && Math.abs(value) < 0.001)) return value.toExponential(2);
    return Number(value.toFixed(3));
};

export function MetricChart({ series, runs, metricName }) {
    const [hiddenIds, setHiddenIds] = useState({});

    // Normalize single-series or multi-run input into a unified list of plotted curves.
    const rawCurves = Array.isArray(runs)
        ? runs.map((r, idx) => ({
              id: r.run_id || r.id || String(idx),
              label: r.run_name || r.name || `Run ${idx + 1}`,
              points: r.points || [],
              totalPoints: r.total_points ?? (r.points || []).length,
              downsampled: Boolean(r.downsampled),
              color: PALETTE[idx % PALETTE.length],
          }))
        : series
          ? [
                {
                    id: series.run_id || 'single',
                    label: series.name || metricName || 'metric',
                    points: series.points || [],
                    totalPoints: series.total_points ?? (series.points || []).length,
                    downsampled: Boolean(series.downsampled),
                    color: PALETTE[0],
                },
            ]
          : [];

    const nonEmpty = rawCurves.filter((c) => c.points.length > 0);
    if (!nonEmpty.length) {
        return <p className="xg-help">No points recorded for “{metricName || series?.name || 'metric'}”.</p>;
    }

    const visible = nonEmpty.filter((c) => !hiddenIds[c.id]);
    const plotted = visible.length ? visible : nonEmpty;

    const allSteps = plotted.flatMap((c) => c.points.map((p) => p.step));
    const allValues = plotted.flatMap((c) => c.points.map((p) => p.value));
    const minX = Math.min(...allSteps);
    const maxX = Math.max(...allSteps);
    const rawMinY = Math.min(...allValues);
    const rawMaxY = Math.max(...allValues);
    const spanY = rawMaxY - rawMinY || Math.abs(rawMaxY) * 0.1 || 1;
    const minY = rawMinY === rawMaxY ? rawMinY - spanY * 0.5 : rawMinY;
    const maxY = rawMinY === rawMaxY ? rawMaxY + spanY * 0.5 : rawMaxY;

    const x = (step) => PAD_L + ((step - minX) / (maxX - minX || 1)) * (WIDTH - PAD_L - PAD_R);
    const y = (value) => HEIGHT - PAD_B - ((value - minY) / (maxY - minY || 1)) * (HEIGHT - PAD_T - PAD_B);
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minY + t * (maxY - minY));
    const title = metricName || series?.name || 'Metric';

    const toggleCurve = (id) => setHiddenIds((prev) => ({ ...prev, [id]: !prev[id] }));

    return (
        <figure className="metric-chart" style={{ margin: '8px 0 12px' }}>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`${title} comparison across ${plotted.length} run(s)`}>
                {yTicks.map((tick, idx) => {
                    const py = y(tick);
                    return (
                        <g key={idx}>
                            <line
                                x1={PAD_L}
                                y1={py}
                                x2={WIDTH - PAD_R}
                                y2={py}
                                stroke="rgba(255,255,255,0.08)"
                                strokeDasharray={idx === 0 ? undefined : '3 3'}
                            />
                            <text className="metric-chart__tick" x={PAD_L - 6} y={py + 3} textAnchor="end">
                                {fmt(tick)}
                            </text>
                        </g>
                    );
                })}
                <line className="metric-chart__axis" x1={PAD_L} y1={HEIGHT - PAD_B} x2={WIDTH - PAD_R} y2={HEIGHT - PAD_B} />
                <text className="metric-chart__tick" x={PAD_L} y={HEIGHT - 8}>
                    step {minX}
                </text>
                <text className="metric-chart__tick" x={WIDTH - PAD_R} y={HEIGHT - 8} textAnchor="end">
                    step {maxX}
                </text>
                {plotted.map((curve) => {
                    const d = curve.points
                        .map((pt, i) => `${i ? 'L' : 'M'}${x(pt.step).toFixed(1)},${y(pt.value).toFixed(1)}`)
                        .join(' ');
                    const last = curve.points[curve.points.length - 1];
                    return (
                        <g key={curve.id}>
                            <path d={d} fill="none" stroke={curve.color} strokeWidth={2} strokeLinejoin="round" />
                            {curve.points.length <= 40 &&
                                curve.points.map((pt, i) => (
                                    <circle key={i} cx={x(pt.step)} cy={y(pt.value)} r={2.4} fill={curve.color} />
                                ))}
                            <circle cx={x(last.step)} cy={y(last.value)} r={4} fill={curve.color} />
                        </g>
                    );
                })}
            </svg>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                {nonEmpty.map((curve) => {
                    const values = curve.points.map((p) => p.value);
                    const last = curve.points[curve.points.length - 1];
                    const avg = values.reduce((a, b) => a + b, 0) / values.length;
                    const isHidden = Boolean(hiddenIds[curve.id]);
                    return (
                        <button
                            key={curve.id}
                            type="button"
                            onClick={() => nonEmpty.length > 1 && toggleCurve(curve.id)}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '4px 9px',
                                borderRadius: 6,
                                fontSize: '0.78rem',
                                border: '1px solid rgba(255,255,255,0.14)',
                                background: isHidden ? 'transparent' : 'rgba(255,255,255,0.04)',
                                color: 'inherit',
                                opacity: isHidden ? 0.45 : 1,
                                cursor: nonEmpty.length > 1 ? 'pointer' : 'default',
                            }}
                        >
                            <span
                                style={{
                                    width: 10,
                                    height: 10,
                                    borderRadius: '50%',
                                    background: curve.color,
                                    display: 'inline-block',
                                }}
                            />
                            <strong>{curve.label}</strong>
                            <span style={{ opacity: 0.78 }}>
                                last {fmt(last.value)} · avg {fmt(avg)} · min {fmt(Math.min(...values))} / max {fmt(Math.max(...values))}
                            </span>
                        </button>
                    );
                })}
            </div>
        </figure>
    );
}

export default MetricChart;
