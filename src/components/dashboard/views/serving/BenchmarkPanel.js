// Inference Stress Test & Throughput Benchmark runner inside the Serving endpoint view.
import React, { useEffect, useState } from 'react';
import { endpoints, experiments } from '../../../../services';
import { Badge } from '../../../ui';
import { useDashboard } from '../../DashboardContext';
import { MetricChart } from '../experiments/MetricChart';

const PRESETS = [
    { label: 'Smoke (4 × c1)', total_requests: 4, concurrency: 1, max_tokens: 64 },
    { label: 'Throughput (8 × c2)', total_requests: 8, concurrency: 2, max_tokens: 96 },
    { label: 'Stress (16 × c4)', total_requests: 16, concurrency: 4, max_tokens: 128 },
    { label: 'Burst (24 × c8)', total_requests: 24, concurrency: 8, max_tokens: 96 },
];

const DEFAULT_PROMPT =
    'Explain how GPU tensor parallelism splits matrix multiplications across devices in 3 concise bullet points.';

function fmtMs(v) {
    if (v == null) return '-';
    return v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`;
}

export function BenchmarkPanel({ endpoint, onDone }) {
    const { open: openTab } = useDashboard();
    const [totalRequests, setTotalRequests] = useState(8);
    const [concurrency, setConcurrency] = useState(2);
    const [maxTokens, setMaxTokens] = useState(96);
    const [temperature, setTemperature] = useState(0.2);
    const [stream, setStream] = useState(false);
    const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
    const [runName, setRunName] = useState('');
    const [saveToExperiment, setSaveToExperiment] = useState(true);
    const [starting, setStarting] = useState(false);
    const [error, setError] = useState(null);

    const [activeRun, setActiveRun] = useState(null); // { experiment_id, run_id, status, total_requests, summary }
    const [tokSeries, setTokSeries] = useState(null);
    const [latSeries, setLatSeries] = useState(null);

    const applyPreset = (p) => {
        setTotalRequests(p.total_requests);
        setConcurrency(p.concurrency);
        setMaxTokens(p.max_tokens);
    };

    const start = async (event) => {
        event.preventDefault();
        setStarting(true);
        setError(null);
        setTokSeries(null);
        setLatSeries(null);
        try {
            const res = await endpoints.benchmark(endpoint.id, {
                total_requests: Number(totalRequests),
                concurrency: Number(concurrency),
                max_tokens: Number(maxTokens),
                temperature: Number(temperature),
                stream: Boolean(stream),
                prompt: prompt.trim() || DEFAULT_PROMPT,
                run_name: runName.trim() || undefined,
                save_to_experiment: Boolean(saveToExperiment),
                wait: !saveToExperiment,
            });
            setActiveRun({
                experiment_id: res.experiment_id || null,
                run_id: res.run_id || null,
                status: res.status || 'RUNNING',
                total_requests: Number(totalRequests),
                summary: res.summary || { completed_requests: 0, total_requests: Number(totalRequests) },
            });
            if (res.status !== 'RUNNING' && onDone) onDone();
        } catch (err) {
            setError(err?.response?.data?.detail || err?.message || 'Failed to start benchmark');
        } finally {
            setStarting(false);
        }
    };

    useEffect(() => {
        if (!activeRun || activeRun.status !== 'RUNNING' || !activeRun.experiment_id || !activeRun.run_id) {
            return undefined;
        }
        let cancelled = false;
        const poll = async () => {
            try {
                const cmp = await experiments.compare(activeRun.experiment_id);
                const found = (cmp.runs || []).find((r) => r.id === activeRun.run_id);
                if (!found || cancelled) return;
                const [tok, lat] = await Promise.all([
                    experiments.metric(activeRun.run_id, 'tokens_per_second').catch(() => null),
                    experiments.metric(activeRun.run_id, 'latency_ms').catch(() => null),
                ]);
                if (cancelled) return;
                if (tok) setTokSeries(tok);
                if (lat) setLatSeries(lat);
                setActiveRun((prev) =>
                    prev
                        ? {
                              ...prev,
                              status: found.status,
                              summary: found.summary_metrics || prev.summary,
                          }
                        : prev,
                );
                if (found.status !== 'RUNNING' && onDone) onDone();
            } catch {
                // ignore transient poll errors
            }
        };
        poll();
        const timer = window.setInterval(poll, 1800);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [activeRun?.run_id, activeRun?.status, activeRun?.experiment_id, onDone]);

    const summary = activeRun?.summary || null;
    const completed = summary?.succeeded != null ? (summary.succeeded || 0) + (summary.failed || 0) : summary?.completed_requests || 0;
    const total = summary?.total_requests || activeRun?.total_requests || Number(totalRequests);
    const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;

    return (
        <div>
            <p className="xg-help" style={{ marginBottom: 10 }}>
                Send a controlled wave of concurrent requests through live replicas of <strong>{endpoint.name}</strong> to measure{' '}
                <strong>cluster tok/s</strong>, <strong>per-request tok/s</strong>, <strong>TTFT</strong>, <strong>queue wait</strong>, and{' '}
                <strong>peak VRAM</strong>. Results are persisted as an Experiment Run for side-by-side comparison.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {PRESETS.map((p) => (
                    <button key={p.label} type="button" className="xg-btn xg-btn--secondary xg-btn--sm" onClick={() => applyPreset(p)}>
                        {p.label}
                    </button>
                ))}
            </div>

            <form onSubmit={start} style={{ display: 'grid', gap: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                    <label className="xg-field">
                        <span>TOTAL REQUESTS</span>
                        <input
                            type="number"
                            className="xg-input"
                            min={1}
                            max={100}
                            value={totalRequests}
                            onChange={(e) => setTotalRequests(e.target.value)}
                        />
                    </label>
                    <label className="xg-field">
                        <span>CONCURRENCY</span>
                        <input
                            type="number"
                            className="xg-input"
                            min={1}
                            max={16}
                            value={concurrency}
                            onChange={(e) => setConcurrency(e.target.value)}
                        />
                    </label>
                    <label className="xg-field">
                        <span>MAX TOKENS</span>
                        <input
                            type="number"
                            className="xg-input"
                            min={8}
                            max={2048}
                            value={maxTokens}
                            onChange={(e) => setMaxTokens(e.target.value)}
                        />
                    </label>
                    <label className="xg-field">
                        <span>TEMPERATURE</span>
                        <input
                            type="number"
                            step="0.1"
                            className="xg-input"
                            min={0}
                            max={2}
                            value={temperature}
                            onChange={(e) => setTemperature(e.target.value)}
                        />
                    </label>
                </div>

                <label className="xg-field">
                    <span>PROMPT</span>
                    <textarea className="xg-input" rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
                </label>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
                    <label className="xg-field" style={{ flex: '1 1 220px', margin: 0 }}>
                        <span>RUN NAME (OPTIONAL)</span>
                        <input
                            type="text"
                            className="xg-input"
                            placeholder={`${endpoint.name}-c${concurrency}-n${totalRequests}`}
                            value={runName}
                            onChange={(e) => setRunName(e.target.value)}
                        />
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                        <input type="checkbox" checked={stream} onChange={(e) => setStream(e.target.checked)} />
                        Stream mode (measures TTFT)
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                        <input type="checkbox" checked={saveToExperiment} onChange={(e) => setSaveToExperiment(e.target.checked)} />
                        Save to Experiments
                    </label>
                    <button
                        type="submit"
                        className="xg-btn xg-btn--primary"
                        disabled={starting || activeRun?.status === 'RUNNING'}
                    >
                        {starting ? 'Starting…' : activeRun?.status === 'RUNNING' ? `Running (${completed}/${total})…` : 'Run Stress Test'}
                    </button>
                </div>
            </form>

            {error && <p className="xg-error" style={{ marginTop: 10 }}>{error}</p>}

            {activeRun && (
                <div
                    style={{
                        marginTop: 16,
                        padding: 14,
                        borderRadius: 10,
                        border: '1px solid var(--xg-border, rgba(255,255,255,0.12))',
                        background: 'rgba(255,255,255,0.02)',
                    }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Badge tone={activeRun.status === 'SUCCEEDED' ? 'success' : activeRun.status === 'FAILED' ? 'danger' : 'info'}>
                                {activeRun.status}
                            </Badge>
                            <strong>
                                {completed} / {total} requests ({pct}%)
                            </strong>
                        </div>
                        {activeRun.experiment_id && (
                            <button
                                type="button"
                                className="xg-btn xg-btn--secondary xg-btn--sm"
                                onClick={() => openTab('experiments', activeRun.experiment_id)}
                            >
                                Open in Experiments
                            </button>
                        )}
                    </div>

                    <div className="xg-meter" style={{ height: 6, marginBottom: 12 }}>
                        <div className="xg-meter__fill" style={{ width: `${pct}%` }} />
                    </div>

                    {summary && (summary.cluster_tokens_per_second != null || summary.avg_tokens_per_second != null) && (
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                                gap: 10,
                                marginBottom: 12,
                            }}
                        >
                            {[
                                {
                                    label: 'Cluster throughput',
                                    val: summary.cluster_tokens_per_second != null ? `${Number(summary.cluster_tokens_per_second).toFixed(1)} tok/s` : '-',
                                    sub: summary.requests_per_second != null ? `${Number(summary.requests_per_second).toFixed(2)} req/s` : null,
                                },
                                {
                                    label: 'Per-request tok/s',
                                    val: summary.avg_tokens_per_second != null ? `${Number(summary.avg_tokens_per_second).toFixed(1)} tok/s` : '-',
                                    sub: summary.peak_tokens_per_second != null ? `peak ${Number(summary.peak_tokens_per_second).toFixed(1)} tok/s` : null,
                                },
                                {
                                    label: 'Latency (p50 / p95)',
                                    val: `${fmtMs(summary.latency_p50_ms)} / ${fmtMs(summary.latency_p95_ms)}`,
                                    sub: summary.queue_wait_p95_ms != null ? `queue p95 ${fmtMs(summary.queue_wait_p95_ms)}` : null,
                                },
                                {
                                    label: 'TTFT (p50 / p95)',
                                    val: `${fmtMs(summary.ttft_p50_ms)} / ${fmtMs(summary.ttft_p95_ms)}`,
                                    sub: summary.peak_vram_mb != null ? `Peak VRAM ${summary.peak_vram_mb} MB` : null,
                                },
                            ].map((c) => (
                                <div
                                    key={c.label}
                                    style={{
                                        border: '1px solid rgba(255,255,255,0.1)',
                                        borderRadius: 8,
                                        padding: '8px 10px',
                                    }}
                                >
                                    <div style={{ fontSize: '0.73rem', opacity: 0.7 }}>{c.label}</div>
                                    <div style={{ fontSize: '1.0rem', fontWeight: 600 }}>{c.val}</div>
                                    {c.sub && <div style={{ fontSize: '0.73rem', opacity: 0.7 }}>{c.sub}</div>}
                                </div>
                            ))}
                        </div>
                    )}

                    {tokSeries?.points?.length > 0 && <MetricChart series={tokSeries} metricName="tokens_per_second" />}
                    {latSeries?.points?.length > 0 && <MetricChart series={latSeries} metricName="latency_ms" />}
                </div>
            )}
        </div>
    );
}

export default BenchmarkPanel;
