import React, { useState } from 'react';
import { MAX_PAGE_LIMIT, datasets, endpoints, experiments } from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { Badge, Message, errorText } from '../../../ui';

const DEFAULT_PROMPTS = [
    'Explain how GPU tensor parallelism differs from pipeline parallelism in 3 bullet points.',
    'Write a concise Python function to compute cosine similarity between two vectors without numpy.',
    'Return a JSON object with keys "status" ("ok") and "speedup" (5).',
].join('\n');

const FALLBACK_RUBRICS = [
    { id: 'general', label: 'General Quality' },
    { id: 'coding', label: 'Code & Engineering' },
    { id: 'reasoning', label: 'Reasoning & Math' },
    { id: 'rag_grounded', label: 'RAG Groundedness' },
    { id: 'safety', label: 'Safety & Policy' },
];

export function EvalArenaModal({ onExperimentLogged }) {
    const epState = useAsync(() => endpoints.list({ page: 1, limit: MAX_PAGE_LIMIT }), []);
    const dsState = useAsync(() => datasets.list({ page: 1, limit: MAX_PAGE_LIMIT }), []);
    const rubricState = useAsync(() => experiments.arenaRubrics(), []);

    const allEndpoints = epState.data?.items || [];
    const allDatasets = dsState.data?.items || [];
    const rubrics = rubricState.data?.rubrics?.length ? rubricState.data.rubrics : FALLBACK_RUBRICS;

    const [name, setName] = useState('Model Arena Comparison');
    const [selectedIds, setSelectedIds] = useState([]);
    const [judgeId, setJudgeId] = useState('');
    const [rubric, setRubric] = useState('general');
    const [datasetId, setDatasetId] = useState('');
    const [promptsText, setPromptsText] = useState(DEFAULT_PROMPTS);
    const [maxTokens, setMaxTokens] = useState(256);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);

    const toggleCandidate = (id) => {
        setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 6 ? [...prev, id] : prev));
    };

    const runArena = async (e) => {
        e.preventDefault();
        if (selectedIds.length < 2 || busy) return;
        setBusy(true);
        setError(null);
        setResult(null);
        try {
            const prompts = promptsText
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean)
                .map((prompt) => ({ prompt }));
            const res = await experiments.runArena({
                name: name.trim() || 'Model Arena Comparison',
                candidate_endpoint_ids: selectedIds,
                prompts: prompts.length ? prompts : undefined,
                dataset_id: datasetId ? Number(datasetId) : undefined,
                judge_endpoint_id: judgeId || undefined,
                rubric,
                max_tokens: Number(maxTokens) || 256,
                save_to_experiment: true,
            });
            setResult(res);
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div data-testid="eval-arena-modal">
            <h2>Model Evaluation Arena (LLM-as-a-Judge)</h2>
            <p className="xg-help">
                Compare 2–6 live endpoints head-to-head on prompts or a Dataset with optional LLM-as-a-Judge rubric scoring.
                Results are automatically logged into Experiments with Grafana-style comparison charts.
            </p>

            <form className="form" onSubmit={runArena}>
                <div className="form-row">
                    <label className="form-group">
                        <span>ARENA RUN NAME</span>
                        <input className="xg-input" value={name} onChange={(e) => setName(e.target.value)} required />
                    </label>
                    <label className="form-group">
                        <span>RUBRIC</span>
                        <select className="xg-input" value={rubric} onChange={(e) => setRubric(e.target.value)}>
                            {rubrics.map((r) => (
                                <option key={r.id} value={r.id}>
                                    {r.label}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                <div className="form-group">
                    <label>CANDIDATE ENDPOINTS (SELECT 2–6)</label>
                    {allEndpoints.length === 0 ? (
                        <p className="xg-help">No inference endpoints found yet. Create at least 2 endpoints in Serving.</p>
                    ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.35rem' }}>
                            {allEndpoints.map((ep) => {
                                const checked = selectedIds.includes(ep.id);
                                return (
                                    <label
                                        key={ep.id}
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '0.4rem',
                                            padding: '0.35rem 0.65rem',
                                            borderRadius: 6,
                                            cursor: 'pointer',
                                            border: checked
                                                ? '1px solid rgba(56,189,248,0.65)'
                                                : '1px solid rgba(255,255,255,0.14)',
                                            background: checked ? 'rgba(56,189,248,0.12)' : 'transparent',
                                        }}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleCandidate(ep.id)}
                                        />
                                        <span>
                                            <strong>{ep.name}</strong>{' '}
                                            <small style={{ opacity: 0.7 }}>({ep.params?.runtime || 'transformers'})</small>
                                        </span>
                                    </label>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="form-row">
                    <label className="form-group">
                        <span>LLM JUDGE ENDPOINT (OPTIONAL)</span>
                        <select className="xg-input" value={judgeId} onChange={(e) => setJudgeId(e.target.value)}>
                            <option value="">None (deterministic checks + speed only)</option>
                            {allEndpoints.map((ep) => (
                                <option key={ep.id} value={ep.id}>
                                    {ep.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="form-group">
                        <span>EVAL DATASET (OPTIONAL)</span>
                        <select className="xg-input" value={datasetId} onChange={(e) => setDatasetId(e.target.value)}>
                            <option value="">Inline prompts below only</option>
                            {allDatasets.map((ds) => (
                                <option key={ds.id} value={String(ds.id)}>
                                    {ds.name} (#{ds.id})
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="form-group">
                        <span>MAX TOKENS</span>
                        <input
                            type="number"
                            className="xg-input"
                            min={16}
                            max={4096}
                            value={maxTokens}
                            onChange={(e) => setMaxTokens(e.target.value)}
                        />
                    </label>
                </div>

                <label className="form-group">
                    <span>PROMPTS (ONE PER LINE)</span>
                    <textarea
                        className="xg-input"
                        rows={4}
                        value={promptsText}
                        onChange={(e) => setPromptsText(e.target.value)}
                        placeholder="Enter one prompt per line…"
                    />
                </label>

                {error && <Message>{error}</Message>}

                <button
                    type="submit"
                    className="submit-button"
                    disabled={selectedIds.length < 2 || (!promptsText.trim() && !datasetId) || busy}
                >
                    {busy ? 'RUNNING ARENA…' : `RUN EVAL ARENA (${selectedIds.length} CANDIDATES)`}
                </button>
            </form>

            {result && (
                <div style={{ marginTop: '1.1rem' }} data-testid="eval-arena-results">
                    <div className="xg-card__header">
                        <h3>Arena Leaderboard</h3>
                        {result.experiment_id && onExperimentLogged && (
                            <button
                                type="button"
                                className="xg-btn xg-btn--primary xg-btn--sm"
                                onClick={() => onExperimentLogged(result.experiment_id)}
                            >
                                <i className="fas fa-chart-line" aria-hidden="true" /> Open Experiment Charts
                            </button>
                        )}
                    </div>
                    <div className="table-scroll">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Rank</th>
                                    <th>Endpoint</th>
                                    <th>Runtime</th>
                                    <th>Score (/10)</th>
                                    <th>Win Rate</th>
                                    <th>Pass Rate</th>
                                    <th>Decode tok/s</th>
                                    <th>Avg Latency</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(result.leaderboard || []).map((row) => (
                                    <tr key={row.endpoint_id}>
                                        <td>
                                            <Badge tone={row.rank === 1 ? 'success' : 'neutral'}>#{row.rank}</Badge>
                                        </td>
                                        <td>
                                            <strong>{row.endpoint_name}</strong>
                                        </td>
                                        <td>{row.runtime}</td>
                                        <td>
                                            <strong>{row.overall_score}</strong>
                                        </td>
                                        <td>{(row.win_rate * 100).toFixed(0)}%</td>
                                        <td>{(row.deterministic_pass_rate * 100).toFixed(0)}%</td>
                                        <td>{row.avg_decode_tok_s != null ? `${row.avg_decode_tok_s} tok/s` : '-'}</td>
                                        <td>{row.avg_latency_ms != null ? `${Math.round(row.avg_latency_ms)} ms` : '-'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}

export default EvalArenaModal;
