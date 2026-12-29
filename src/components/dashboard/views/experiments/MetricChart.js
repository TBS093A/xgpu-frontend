// Grafana-style interactive, scriptable SVG metric chart (zero external dependencies):
// - Snap-to-step crosshair + dynamic floating hover popover (all series sorted by value + delta)
// - Click-drag horizontal brush-to-zoom + double-click / button Reset Zoom
// - Style switcher (Line / Area / Points), EMA smoothing, Linear/Log Y-scale, Zero baseline
// - Expand fullscreen modal, Export CSV, and interactive Legend table (toggle & Solo)
import React, { useMemo, useRef, useState } from 'react';
import { formatMetricValue, metricLabel } from '../../../../utils/metricsFormat';
import { Modal } from '../../../ui';

const WIDTH = 720;
const HEIGHT = 250;
const PAD_L = 64;
const PAD_R = 20;
const PAD_T = 18;
const PAD_B = 34;

const PALETTE = ['#38bdf8', '#22c55e', '#f59e0b', '#a855f7', '#fb7185', '#14b8a6', '#eab308', '#818cf8'];

function applyEma(points, alpha) {
    if (!alpha || alpha <= 0 || points.length < 2) return points;
    let ema = points[0].value;
    return points.map((pt, idx) => {
        if (idx === 0) return pt;
        ema = alpha * ema + (1 - alpha) * pt.value;
        return { ...pt, value: ema, rawValue: pt.value };
    });
}

function nearestPoint(points, targetStep) {
    if (!points.length) return null;
    let best = points[0];
    let bestDist = Math.abs(points[0].step - targetStep);
    for (let i = 1; i < points.length; i += 1) {
        const d = Math.abs(points[i].step - targetStep);
        if (d < bestDist) {
            best = points[i];
            bestDist = d;
        }
    }
    return best;
}

function exportCsv(metricKey, curves) {
    const header = ['run', 'step', metricKey];
    const rows = [header.join(',')];
    for (const c of curves) {
        for (const p of c.points) {
            rows.push(`${JSON.stringify(c.label)},${p.step},${p.rawValue ?? p.value}`);
        }
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${metricKey || 'metrics'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
}

function ChartCanvas({
    curves,
    metricKey,
    chartType,
    smoothing,
    logScale,
    zeroBaseline,
    zoomRange,
    onZoomChange,
    hiddenIds,
    height = HEIGHT,
}) {
    const svgRef = useRef(null);
    const [hoverStep, setHoverStep] = useState(null);
    const [dragStartStep, setDragStartStep] = useState(null);
    const [dragCurrStep, setDragCurrStep] = useState(null);

    const activeCurves = useMemo(() => {
        const visible = curves.filter((c) => !hiddenIds[c.id]);
        const list = visible.length ? visible : curves;
        return list
            .map((c) => {
                let pts = [...c.points].sort((a, b) => a.step - b.step);
                if (zoomRange) {
                    const [zMin, zMax] = zoomRange;
                    const sliced = pts.filter((p) => p.step >= zMin && p.step <= zMax);
                    if (sliced.length) pts = sliced;
                }
                if (logScale) pts = pts.filter((p) => p.value > 0);
                pts = applyEma(pts, smoothing);
                return { ...c, points: pts };
            })
            .filter((c) => c.points.length > 0);
    }, [curves, hiddenIds, zoomRange, logScale, smoothing]);

    if (!activeCurves.length) {
        return <p className="xg-help">No positive data points in current view.</p>;
    }

    const allSteps = activeCurves.flatMap((c) => c.points.map((p) => p.step));
    const uniqueSteps = [...new Set(allSteps)].sort((a, b) => a - b);
    const minX = uniqueSteps[0];
    const maxX = uniqueSteps[uniqueSteps.length - 1];

    const transformY = (v) => (logScale ? Math.log10(Math.max(1e-9, v)) : v);
    const rawVals = activeCurves.flatMap((c) => c.points.map((p) => p.value));
    const rawMinY = zeroBaseline && !logScale ? Math.min(0, ...rawVals) : Math.min(...rawVals);
    const rawMaxY = Math.max(...rawVals);
    let minYt = transformY(rawMinY);
    let maxYt = transformY(rawMaxY);
    if (minYt === maxYt) {
        const pad = Math.abs(maxYt) * 0.1 || 1;
        minYt -= pad;
        maxYt += pad;
    } else {
        const pad = (maxYt - minYt) * 0.06;
        if (!(zeroBaseline && !logScale && rawMinY === 0)) minYt -= pad;
        maxYt += pad;
    }

    const plotW = WIDTH - PAD_L - PAD_R;
    const plotH = height - PAD_T - PAD_B;
    const xOf = (step) => PAD_L + ((step - minX) / (maxX - minX || 1)) * plotW;
    const yOf = (val) => height - PAD_B - ((transformY(val) - minYt) / (maxYt - minYt || 1)) * plotH;

    const stepFromClientX = (clientX) => {
        const svg = svgRef.current;
        if (!svg) return minX;
        const rect = svg.getBoundingClientRect();
        const relX = ((clientX - rect.left) / (rect.width || 1)) * WIDTH;
        const frac = Math.max(0, Math.min(1, (relX - PAD_L) / plotW));
        const rawStep = minX + frac * (maxX - minX);
        let best = uniqueSteps[0];
        let bestDist = Math.abs(best - rawStep);
        for (const s of uniqueSteps) {
            const d = Math.abs(s - rawStep);
            if (d < bestDist) {
                best = s;
                bestDist = d;
            }
        }
        return best;
    };

    const onPointerMove = (e) => {
        const step = stepFromClientX(e.clientX);
        setHoverStep(step);
        if (dragStartStep !== null) setDragCurrStep(step);
    };

    const onPointerDown = (e) => {
        if (e.button !== 0 || uniqueSteps.length < 2) return;
        const step = stepFromClientX(e.clientX);
        setDragStartStep(step);
        setDragCurrStep(step);
    };

    const onPointerUp = () => {
        if (dragStartStep !== null && dragCurrStep !== null && dragStartStep !== dragCurrStep) {
            const lo = Math.min(dragStartStep, dragCurrStep);
            const hi = Math.max(dragStartStep, dragCurrStep);
            onZoomChange([lo, hi]);
        }
        setDragStartStep(null);
        setDragCurrStep(null);
    };

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
        const yt = minYt + t * (maxYt - minYt);
        return logScale ? 10 ** yt : yt;
    });

    const xTickCount = Math.min(uniqueSteps.length, 6);
    const xTicks =
        xTickCount <= 1
            ? uniqueSteps
            : Array.from({ length: xTickCount }, (_, i) =>
                  uniqueSteps[Math.round((i / (xTickCount - 1)) * (uniqueSteps.length - 1))],
              );

    const hoverRows =
        hoverStep == null
            ? []
            : activeCurves
                  .map((c) => {
                      const pt = nearestPoint(c.points, hoverStep);
                      if (!pt) return null;
                      const idx = c.points.indexOf(pt);
                      const prev = idx > 0 ? c.points[idx - 1] : null;
                      const delta = prev ? pt.value - prev.value : null;
                      return {
                          id: c.id,
                          label: c.label,
                          color: c.color,
                          step: pt.step,
                          value: pt.value,
                          rawValue: pt.rawValue,
                          delta,
                      };
                  })
                  .filter(Boolean)
                  .sort((a, b) => b.value - a.value);

    const hoverX = hoverStep != null ? xOf(hoverStep) : null;
    const tooltipOnLeft = hoverX != null && hoverX > WIDTH * 0.58;

    const dragRect =
        dragStartStep !== null && dragCurrStep !== null && dragStartStep !== dragCurrStep
            ? {
                  x: Math.min(xOf(dragStartStep), xOf(dragCurrStep)),
                  w: Math.abs(xOf(dragCurrStep) - xOf(dragStartStep)),
              }
            : null;

    return (
        <div
            style={{ position: 'relative', userSelect: 'none', cursor: dragStartStep !== null ? 'col-resize' : 'crosshair' }}
            onPointerLeave={() => {
                setHoverStep(null);
                setDragStartStep(null);
                setDragCurrStep(null);
            }}
        >
            <svg
                ref={svgRef}
                viewBox={`0 0 ${WIDTH} ${height}`}
                style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
                role="img"
                aria-label={`${metricLabel(metricKey)} chart across ${activeCurves.length} series`}
                onPointerMove={onPointerMove}
                onPointerDown={onPointerDown}
                onPointerUp={onPointerUp}
                onDoubleClick={() => onZoomChange(null)}
            >
                <defs>
                    {activeCurves.map((c) => (
                        <linearGradient key={c.id} id={`xg-area-${c.id.replace(/[^a-zA-Z0-9_-]/g, '')}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={c.color} stopOpacity="0.32" />
                            <stop offset="100%" stopColor={c.color} stopOpacity="0.02" />
                        </linearGradient>
                    ))}
                </defs>

                {/* Horizontal gridlines + Y labels */}
                {yTicks.map((tick, idx) => {
                    const py = yOf(tick);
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
                            <text className="metric-chart__tick" x={PAD_L - 8} y={py + 3} textAnchor="end">
                                {formatMetricValue(metricKey, tick, { compact: true })}
                            </text>
                        </g>
                    );
                })}

                {/* Vertical gridlines + X labels */}
                {xTicks.map((step, idx) => {
                    const px = xOf(step);
                    return (
                        <g key={`${step}-${idx}`}>
                            <line
                                x1={px}
                                y1={PAD_T}
                                x2={px}
                                y2={height - PAD_B}
                                stroke="rgba(255,255,255,0.05)"
                                strokeDasharray="2 4"
                            />
                            <text className="metric-chart__tick" x={px} y={height - 10} textAnchor="middle">
                                #{step}
                            </text>
                        </g>
                    );
                })}

                <line className="metric-chart__axis" x1={PAD_L} y1={height - PAD_B} x2={WIDTH - PAD_R} y2={height - PAD_B} />

                {/* Brush zoom highlight */}
                {dragRect && (
                    <rect
                        x={dragRect.x}
                        y={PAD_T}
                        width={dragRect.w}
                        height={plotH}
                        fill="rgba(56, 189, 248, 0.18)"
                        stroke="rgba(56, 189, 248, 0.75)"
                        strokeWidth={1}
                    />
                )}

                {/* Series curves */}
                {activeCurves.map((c) => {
                    const linePath = c.points
                        .map((pt, i) => `${i ? 'L' : 'M'}${xOf(pt.step).toFixed(1)},${yOf(pt.value).toFixed(1)}`)
                        .join(' ');
                    const first = c.points[0];
                    const last = c.points[c.points.length - 1];
                    const baseY = (height - PAD_B).toFixed(1);
                    const areaPath = `${linePath} L${xOf(last.step).toFixed(1)},${baseY} L${xOf(first.step).toFixed(1)},${baseY} Z`;
                    const gradId = `xg-area-${c.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
                    return (
                        <g key={c.id}>
                            {chartType === 'area' && <path d={areaPath} fill={`url(#${gradId})`} />}
                            {chartType !== 'points' && (
                                <path d={linePath} fill="none" stroke={c.color} strokeWidth={2.2} strokeLinejoin="round" />
                            )}
                            {(chartType === 'points' || c.points.length <= 24) &&
                                c.points.map((pt, i) => (
                                    <circle
                                        key={i}
                                        cx={xOf(pt.step)}
                                        cy={yOf(pt.value)}
                                        r={chartType === 'points' ? 3.8 : 2.6}
                                        fill={c.color}
                                    />
                                ))}
                        </g>
                    );
                })}

                {/* Crosshair + active hover points */}
                {hoverX != null && (
                    <g pointerEvents="none">
                        <line
                            x1={hoverX}
                            y1={PAD_T}
                            x2={hoverX}
                            y2={height - PAD_B}
                            stroke="rgba(255,255,255,0.45)"
                            strokeWidth={1}
                            strokeDasharray="4 3"
                        />
                        {hoverRows.map((row) => (
                            <circle
                                key={row.id}
                                cx={xOf(row.step)}
                                cy={yOf(row.value)}
                                r={5}
                                fill={row.color}
                                stroke="#0f172a"
                                strokeWidth={2}
                            />
                        ))}
                    </g>
                )}
            </svg>

            {/* Floating Grafana-style Popover Tooltip */}
            {hoverRows.length > 0 && hoverX != null && (
                <div
                    style={{
                        position: 'absolute',
                        top: 12,
                        left: tooltipOnLeft ? undefined : `calc(${Math.min(72, (hoverX / WIDTH) * 100)}% + 12px)`,
                        right: tooltipOnLeft ? `calc(${Math.min(72, ((WIDTH - hoverX) / WIDTH) * 100)}% + 12px)` : undefined,
                        zIndex: 20,
                        minWidth: 215,
                        maxWidth: 320,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'rgba(13, 18, 28, 0.96)',
                        border: '1px solid rgba(148, 163, 184, 0.28)',
                        boxShadow: '0 10px 28px rgba(0, 0, 0, 0.55)',
                        pointerEvents: 'none',
                        fontSize: '0.78rem',
                        color: '#f1f5f9',
                    }}
                >
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            borderBottom: '1px solid rgba(255,255,255,0.1)',
                            paddingBottom: 4,
                            marginBottom: 5,
                            fontWeight: 600,
                        }}
                    >
                        <span>{metricLabel(metricKey)}</span>
                        <span style={{ opacity: 0.72 }}>Step #{hoverStep}</span>
                    </div>
                    <div style={{ display: 'grid', gap: 4 }}>
                        {hoverRows.map((row) => (
                            <div key={row.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, overflow: 'hidden' }}>
                                    <span
                                        style={{
                                            width: 8,
                                            height: 8,
                                            borderRadius: '50%',
                                            background: row.color,
                                            flexShrink: 0,
                                        }}
                                    />
                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.label}</span>
                                </span>
                                <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                                    {formatMetricValue(metricKey, row.value, { compact: true })}
                                    {row.delta != null && row.delta !== 0 && (
                                        <span style={{ marginLeft: 5, fontSize: '0.7rem', opacity: 0.65 }}>
                                            ({row.delta > 0 ? '+' : ''}
                                            {Number(row.delta.toFixed(2))})
                                        </span>
                                    )}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

export function MetricChart({ series, runs, metricName }) {
    const [hiddenIds, setHiddenIds] = useState({});
    const [chartType, setChartType] = useState('area');
    const [smoothing, setSmoothing] = useState(0);
    const [logScale, setLogScale] = useState(false);
    const [zeroBaseline, setZeroBaseline] = useState(false);
    const [zoomRange, setZoomRange] = useState(null);
    const [expanded, setExpanded] = useState(false);

    const metricKey = metricName || series?.name || 'metric';

    const curves = useMemo(() => {
        const raw = Array.isArray(runs)
            ? runs.map((r, idx) => ({
                  id: r.run_id || r.id || String(idx),
                  label: r.run_name || r.name || `Run ${idx + 1}`,
                  points: r.points || [],
                  color: PALETTE[idx % PALETTE.length],
              }))
            : series
              ? [
                    {
                        id: series.run_id || 'single',
                        label: metricLabel(series.name || metricKey),
                        points: series.points || [],
                        color: PALETTE[0],
                    },
                ]
              : [];
        return raw.filter((c) => c.points.length > 0);
    }, [runs, series, metricKey]);

    if (!curves.length) {
        return <p className="xg-help">No points recorded for “{metricLabel(metricKey)}”.</p>;
    }

    const toggleCurve = (id) => setHiddenIds((prev) => ({ ...prev, [id]: !prev[id] }));
    const soloCurve = (id) => {
        const othersHidden = curves.every((c) => c.id === id || hiddenIds[c.id]);
        if (othersHidden) {
            setHiddenIds({});
        } else {
            const next = {};
            for (const c of curves) {
                if (c.id !== id) next[c.id] = true;
            }
            setHiddenIds(next);
        }
    };

    const renderPanel = (isModal = false) => (
        <figure className="metric-chart" style={{ margin: '6px 0 10px' }}>
            {/* Grafana-style interactive controls toolbar */}
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginBottom: 8,
                    fontSize: '0.78rem',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.88rem' }}>{metricLabel(metricKey)}</strong>
                    <span style={{ opacity: 0.65 }}>· drag to zoom, double-click to reset</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {['line', 'area', 'points'].map((mode) => (
                        <button
                            key={mode}
                            type="button"
                            className={`xg-btn xg-btn--sm ${chartType === mode ? 'xg-btn--primary' : 'xg-btn--secondary'}`}
                            onClick={() => setChartType(mode)}
                        >
                            {mode.charAt(0).toUpperCase() + mode.slice(1)}
                        </button>
                    ))}
                    <select
                        aria-label="Smoothing"
                        className="status-filter"
                        style={{ padding: '3px 6px', fontSize: '0.78rem' }}
                        value={smoothing}
                        onChange={(e) => setSmoothing(Number(e.target.value))}
                    >
                        <option value={0}>Smooth: Off</option>
                        <option value={0.3}>Smooth: Light</option>
                        <option value={0.6}>Smooth: Medium</option>
                        <option value={0.8}>Smooth: Heavy</option>
                    </select>
                    <button
                        type="button"
                        className={`xg-btn xg-btn--sm ${logScale ? 'xg-btn--primary' : 'xg-btn--secondary'}`}
                        onClick={() => setLogScale((v) => !v)}
                        title="Toggle logarithmic Y-axis"
                    >
                        {logScale ? 'Log Y' : 'Linear Y'}
                    </button>
                    <button
                        type="button"
                        className={`xg-btn xg-btn--sm ${zeroBaseline ? 'xg-btn--primary' : 'xg-btn--secondary'}`}
                        onClick={() => setZeroBaseline((v) => !v)}
                        disabled={logScale}
                        title="Include zero on Y-axis"
                    >
                        Zero
                    </button>
                    {zoomRange && (
                        <button type="button" className="xg-btn xg-btn--sm xg-btn--primary" onClick={() => setZoomRange(null)}>
                            Reset Zoom
                        </button>
                    )}
                    <button type="button" className="xg-btn xg-btn--sm xg-btn--secondary" onClick={() => exportCsv(metricKey, curves)}>
                        CSV
                    </button>
                    {!isModal && (
                        <button type="button" className="xg-btn xg-btn--sm xg-btn--secondary" onClick={() => setExpanded(true)}>
                            Expand
                        </button>
                    )}
                </div>
            </div>

            <ChartCanvas
                curves={curves}
                metricKey={metricKey}
                chartType={chartType}
                smoothing={smoothing}
                logScale={logScale}
                zeroBaseline={zeroBaseline}
                zoomRange={zoomRange}
                onZoomChange={setZoomRange}
                hiddenIds={hiddenIds}
                height={isModal ? 340 : HEIGHT}
            />

            {/* Grafana-style interactive Legend Table */}
            <div className="table-scroll" style={{ marginTop: 8 }}>
                <table className="data-table" style={{ fontSize: '0.8rem' }}>
                    <thead>
                        <tr>
                            <th scope="col">Series</th>
                            <th scope="col">Last</th>
                            <th scope="col">Avg</th>
                            <th scope="col">Min</th>
                            <th scope="col">Max</th>
                            {curves.length > 1 && <th scope="col" aria-label="Solo" />}
                        </tr>
                    </thead>
                    <tbody>
                        {curves.map((c) => {
                            const vals = c.points.map((p) => p.value);
                            const last = c.points[c.points.length - 1];
                            const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
                            const isHidden = Boolean(hiddenIds[c.id]);
                            return (
                                <tr
                                    key={c.id}
                                    onClick={() => curves.length > 1 && toggleCurve(c.id)}
                                    style={{
                                        opacity: isHidden ? 0.42 : 1,
                                        cursor: curves.length > 1 ? 'pointer' : 'default',
                                    }}
                                >
                                    <td>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                                            <span
                                                style={{
                                                    width: 10,
                                                    height: 10,
                                                    borderRadius: 3,
                                                    background: c.color,
                                                    display: 'inline-block',
                                                    flexShrink: 0,
                                                }}
                                            />
                                            <strong>{c.label}</strong>
                                        </span>
                                    </td>
                                    <td>{formatMetricValue(metricKey, last.value, { compact: true })}</td>
                                    <td>{formatMetricValue(metricKey, avg, { compact: true })}</td>
                                    <td>{formatMetricValue(metricKey, Math.min(...vals), { compact: true })}</td>
                                    <td>{formatMetricValue(metricKey, Math.max(...vals), { compact: true })}</td>
                                    {curves.length > 1 && (
                                        <td className="cell-actions">
                                            <button
                                                type="button"
                                                className="update-button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    soloCurve(c.id);
                                                }}
                                            >
                                                Solo
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </figure>
    );

    return (
        <>
            {renderPanel(false)}
            {expanded && (
                <Modal onClose={() => setExpanded(false)} label={metricLabel(metricKey)}>
                    {renderPanel(true)}
                </Modal>
            )}
        </>
    );
}

export default MetricChart;
