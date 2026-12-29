// Experiments: standardized on <ResourceList> (click any row to inspect), Grafana-style multi-run
// overlay charts, human-readable metric labels (no underscores), and runs grouped by Node & GPU card.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { experiments } from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { useClientResource } from '../../../../hooks/useClientResource';
import { formatAgo, formatDate, shortId } from '../../../../utils/format';
import { describeRunHardware, formatMetricValue, humanizeKey, metricLabel } from '../../../../utils/metricsFormat';
import { AsyncTable } from '../../../DataTable';
import { Field } from '../../../forms/Field';
import { Form, useForm } from '../../../forms/Form';
import { ResourceList } from '../../../ResourceList';
import { AsyncContent, Badge, CopyButton, DetailRows, EmptyState, Message, Modal, confirmed } from '../../../ui';
import { useDashboard, useSelection } from '../../DashboardContext';
import { useActionRunner, useModal } from '../../common';
import { useProjectNames } from '../../projectOptions';
import { ExperimentForm, RegisterFromRunForm, RunForm } from './ExperimentForms';
import { EvalArenaModal } from './EvalArenaModal';
import { MetricChart } from './MetricChart';
import { tagList } from './RecentWorkspace';

const RUN_TONES = {
    RUNNING: 'info',
    SUCCEEDED: 'success',
    COMPLETED: 'success',
    FAILED: 'danger',
    CREATED: 'neutral',
    CANCELLED: 'warning',
};

const HEADLINE_METRICS = [
    'cluster_tokens_per_second',
    'avg_decode_tokens_per_second',
    'avg_tokens_per_second',
    'ttft_p50_ms',
    'latency_p50_ms',
    'latency_p95_ms',
    'avg_inter_token_latency_ms',
    'peak_vram_mb',
    'error_rate',
    'loss',
    'eval_loss',
];

const HIDDEN_PARAMS = new Set([
    'endpoint_id',
    'executor_nodes',
    'gpu_cards',
    'compute_pools',
    'is_cross_pool',
    'node_gpus',
    'hardware_group',
]);

const rawPairs = (object) =>
    Object.entries(object || {})
        .map(([key, value]) => `${key}=${typeof value === 'number' ? Number(value.toPrecision(4)) : JSON.stringify(value)}`)
        .join(' · ') || '-';

function PrettyMetricsChips({ metrics }) {
    const entries = Object.entries(metrics || {}).filter(([, v]) => v != null);
    if (!entries.length) return <span className="xg-help">-</span>;

    const prioritized = [
        ...HEADLINE_METRICS.filter((k) => metrics[k] != null).map((k) => [k, metrics[k]]),
        ...entries.filter(([k]) => !HEADLINE_METRICS.includes(k)).slice(0, 4),
    ];

    return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {prioritized.map(([key, val]) => (
                <span
                    key={key}
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '3px 8px',
                        borderRadius: 6,
                        fontSize: '0.78rem',
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: 'rgba(255,255,255,0.03)',
                    }}
                >
                    <span style={{ opacity: 0.7 }}>{metricLabel(key)}:</span>
                    <strong>{formatMetricValue(key, val, { compact: true })}</strong>
                </span>
            ))}
        </div>
    );
}

function PrettyParamsChips({ params }) {
    const entries = Object.entries(params || {}).filter(([k, v]) => !HIDDEN_PARAMS.has(k) && v != null && v !== '');
    if (!entries.length) return <span className="xg-help">-</span>;
    return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {entries.map(([key, val]) => (
                <span
                    key={key}
                    style={{
                        padding: '2px 7px',
                        borderRadius: 5,
                        fontSize: '0.74rem',
                        background: 'rgba(148,163,184,0.1)',
                        color: 'inherit',
                    }}
                >
                    <span style={{ opacity: 0.7 }}>{humanizeKey(key)}:</span>{' '}
                    <span>{typeof val === 'object' ? JSON.stringify(val) : String(val)}</span>
                </span>
            ))}
        </div>
    );
}

function MetricViewer({ experimentId, run }) {
    const [selectedMetric, setSelectedMetric] = useState('');
    const seriesState = useAsync(
        () =>
            experiments.series(experimentId, {
                run_ids: run.id,
                ...(selectedMetric ? { metric: selectedMetric } : {}),
            }),
        [experimentId, run.id, selectedMetric],
    );
    const data = seriesState.data;
    const available = data?.available_metrics || [];
    const activeMetric = selectedMetric || data?.metric || '';
    const runSeries = (data?.runs || [])[0];

    return (
        <>
            <h2>Metrics of {run.name}</h2>
            {Object.keys(run.summary_metrics || {}).length > 0 && (
                <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: '0.78rem', opacity: 0.72, marginBottom: 6 }}>Summary Metrics</div>
                    <PrettyMetricsChips metrics={run.summary_metrics} />
                </div>
            )}
            {seriesState.loading && !data ? (
                <p className="xg-help">Loading time-series metrics…</p>
            ) : available.length > 0 ? (
                <>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                        {available.map((name) => (
                            <button
                                key={name}
                                type="button"
                                className={`xg-btn xg-btn--sm ${name === activeMetric ? 'xg-btn--primary' : 'xg-btn--secondary'}`}
                                onClick={() => setSelectedMetric(name)}
                            >
                                {metricLabel(name)}
                            </button>
                        ))}
                    </div>
                    {runSeries ? (
                        <MetricChart runs={[runSeries]} metricName={activeMetric} />
                    ) : (
                        <p className="xg-help">No points recorded for {metricLabel(activeMetric)}.</p>
                    )}
                </>
            ) : (
                <p className="xg-help">
                    No per-step time-series points were logged for this run. Summary metrics (if any) are shown above.
                </p>
            )}
        </>
    );
}

function ManifestViewer({ run }) {
    const state = useAsync(async () => {
        try {
            const answer = await experiments.manifest(run.id);
            return { formal: true, payload: answer.manifest };
        } catch (err) {
            if (err?.response?.status === 404) {
                return {
                    formal: false,
                    payload: {
                        run_id: run.id,
                        name: run.name,
                        status: run.status,
                        tags: run.tags || [],
                        params: run.params || {},
                        summary_metrics: run.summary_metrics || {},
                        note: 'Legacy run recorded without a formal RunManifest; showing captured run configuration snapshot.',
                    },
                };
            }
            throw err;
        }
    }, [run.id]);
    return (
        <>
            <h2>Manifest of {run.name}</h2>
            <AsyncContent state={state}>
                {({ formal, payload }) => {
                    const text = JSON.stringify(payload, null, 2);
                    return (
                        <>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                <Badge tone={formal ? 'success' : 'warning'}>
                                    {formal ? 'Immutable RunManifest' : 'Captured Config Snapshot'}
                                </Badge>
                                <CopyButton text={text} />
                            </div>
                            <pre className="code-block">{text}</pre>
                        </>
                    );
                }}
            </AsyncContent>
        </>
    );
}

function ExperimentCompareChart({ experimentId, reloadKey }) {
    const [selectedMetric, setSelectedMetric] = useState('');
    const state = useAsync(
        () => experiments.series(experimentId, selectedMetric ? { metric: selectedMetric } : {}),
        [experimentId, selectedMetric, reloadKey],
    );

    const data = state.data;
    const available = data?.available_metrics || [];
    const activeMetric = selectedMetric || data?.metric || '';

    if (state.loading && !data) return <p className="xg-help">Loading metric curves…</p>;
    if (!available.length) {
        return (
            <p className="xg-help" style={{ marginBottom: 12 }}>
                No time-series metrics logged in this experiment yet. Run a Serving Stress Test or a training job to plot interactive curves here.
            </p>
        );
    }

    return (
        <div
            style={{
                border: '1px solid var(--xg-border, rgba(255,255,255,0.12))',
                borderRadius: 10,
                padding: '12px 14px',
                marginBottom: 16,
                background: 'rgba(255,255,255,0.015)',
            }}
        >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                <strong style={{ fontSize: '0.92rem' }}>Interactive Metric Comparison</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {available.map((name) => (
                        <button
                            key={name}
                            type="button"
                            className={`xg-btn xg-btn--sm ${name === activeMetric ? 'xg-btn--primary' : 'xg-btn--secondary'}`}
                            onClick={() => setSelectedMetric(name)}
                        >
                            {metricLabel(name)}
                        </button>
                    ))}
                </div>
            </div>
            <MetricChart runs={data?.runs || []} metricName={activeMetric} />
        </div>
    );
}

function HardwareGroupedRuns({ runs, openModal, openView, onClone, onDelete }) {
    const groups = useMemo(() => {
        const map = new Map();
        for (const item of runs) {
            const hw = describeRunHardware(item);
            if (!map.has(hw.key)) map.set(hw.key, { ...hw, runs: [] });
            map.get(hw.key).runs.push(item);
        }
        return [...map.values()];
    }, [runs]);

    if (!groups.length) {
        return (
            <EmptyState
                icon="fa-flask"
                title="No runs yet."
                text="Run an Endpoint Stress Test, a training job, or add a run manually."
            />
        );
    }

    return (
        <div style={{ display: 'grid', gap: 14 }}>
            {groups.map((group) => (
                <div
                    key={group.key}
                    style={{
                        border: '1px solid var(--xg-border, rgba(255,255,255,0.14))',
                        borderRadius: 10,
                        padding: '12px 14px',
                        background: 'rgba(255,255,255,0.018)',
                    }}
                >
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 8,
                            marginBottom: 10,
                            paddingBottom: 8,
                            borderBottom: '1px solid rgba(255,255,255,0.08)',
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <i className="fas fa-microchip" aria-hidden="true" style={{ opacity: 0.78 }} />
                            {group.isCrossPool ? (
                                <>
                                    <Badge tone="warning">
                                        Cross-Pool ({group.computePools.join(' + ') || 'Mixed'})
                                    </Badge>
                                    <span style={{ opacity: 0.65 }}>→</span>
                                </>
                            ) : group.computePools?.length === 1 ? (
                                <>
                                    <Badge tone="queued">Compute Pool: {group.computePools[0]}</Badge>
                                    <span style={{ opacity: 0.65 }}>→</span>
                                </>
                            ) : null}
                            {group.nodeGpus?.length > 0 ? (
                                group.nodeGpus.map((entry, idx) => (
                                    <React.Fragment key={`${entry.node}-${idx}`}>
                                        <Badge tone="info">
                                            Node: {entry.node}
                                            {group.isCrossPool && entry.poolName ? ` [${entry.poolName}]` : ''}
                                        </Badge>
                                        <Badge tone="success">GPU: {entry.gpu}</Badge>
                                    </React.Fragment>
                                ))
                            ) : (
                                <>
                                    {group.nodes.map((node) => (
                                        <Badge key={node} tone="info">
                                            Node: {node}
                                        </Badge>
                                    ))}
                                    {group.gpus.map((gpu) => (
                                        <Badge key={gpu} tone="success">
                                            GPU: {gpu}
                                        </Badge>
                                    ))}
                                </>
                            )}
                        </div>
                        <span className="xg-help" style={{ margin: 0 }}>
                            {group.runs.length} test{group.runs.length === 1 ? '' : 's'}
                        </span>
                    </div>

                    <div className="table-scroll">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th scope="col">Test Run</th>
                                    <th scope="col">Status</th>
                                    <th scope="col">Results</th>
                                    <th scope="col">Configuration</th>
                                    <th scope="col" aria-label="Actions" />
                                </tr>
                            </thead>
                            <tbody>
                                {group.runs.map((item) => (
                                    <tr key={item.id}>
                                        <td>
                                            <div>
                                                <strong>{item.name}</strong>
                                            </div>
                                            {item.job_id && (
                                                <button type="button" className="link-button" onClick={() => openView('jobs', item.job_id)}>
                                                    Job {shortId(item.job_id)}
                                                </button>
                                            )}
                                        </td>
                                        <td>
                                            <Badge tone={RUN_TONES[item.status] || 'neutral'}>{item.status}</Badge>
                                        </td>
                                        <td>
                                            <PrettyMetricsChips metrics={item.summary_metrics} />
                                        </td>
                                        <td>
                                            <PrettyParamsChips params={item.params} />
                                        </td>
                                        <td className="cell-actions">
                                            <button type="button" className="update-button" onClick={() => openModal('metrics', item)}>
                                                Metrics
                                            </button>
                                            <button type="button" className="update-button" onClick={() => openModal('manifest', item)}>
                                                Manifest
                                            </button>
                                            <button type="button" className="update-button" onClick={() => onClone(item)}>
                                                Clone
                                            </button>
                                            <button type="button" className="update-button" onClick={() => openModal('register', item)}>
                                                Register
                                            </button>
                                            <button type="button" className="delete-button" onClick={() => onDelete(item)}>
                                                Delete
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            ))}
        </div>
    );
}

function ExperimentDetails({ experiment, projectName, onChanged }) {
    const { open: openView } = useDashboard();
    const { modal, open, close } = useModal();
    const { notice: localNotice, run: runLocal, clear: clearNotice } = useActionRunner();
    const [tag, setTag] = useState('');
    const [chartTick, setChartTick] = useState(0);
    const [viewMode, setViewMode] = useState('auto'); // 'auto' | 'grouped' | 'table'
    const [registeredLink, setRegisteredLink] = useState(null);

    const runs = useAsync(
        () => experiments.compare(experiment.id, tag ? { tag } : {}).then((answer) => answer.runs),
        [experiment.id, tag],
    );
    const runList = runs.data || [];
    const allTags = [...new Set(runList.flatMap((item) => item.tags || []))];
    const hasRunning = runList.some((r) => r.status === 'RUNNING');
    const hasStructuredResults = runList.some(
        (r) => Object.keys(r.summary_metrics || {}).length > 0 || Boolean(r.params?.executor_nodes) || Boolean(r.params?.sharding_strategy),
    );
    const effectiveMode = viewMode === 'auto' ? (hasStructuredResults ? 'grouped' : 'table') : viewMode;

    useEffect(() => {
        if (!hasRunning) return undefined;
        const timer = window.setInterval(() => {
            runs.reload();
            setChartTick((t) => t + 1);
        }, 2500);
        return () => window.clearInterval(timer);
    }, [hasRunning, runs.reload]);

    const clone = runLocal(async (item) => {
        if (!confirmed(`Clone run ${item.name}?`)) return null;
        if (item.has_manifest !== false) {
            try {
                const answer = await experiments.clone(item.id);
                runs.reload();
                onChanged();
                return `Cloned ${item.name} with immutable manifest as run ${shortId(answer.run_id)}`;
            } catch (err) {
                if (err?.response?.status !== 422) throw err;
            }
        }
        const cloned = await experiments.addRun(experiment.id, {
            name: `${item.name}-clone`,
            tags: item.tags || [],
            params: item.params || {},
        });
        runs.reload();
        onChanged();
        return `Cloned config of ${item.name} as run ${shortId(cloned.id)}`;
    });

    const removeRun = runLocal(async (item) => {
        if (!confirmed(`Delete run ${item.name} and its recorded metrics?`)) return null;
        await experiments.removeRun(item.id);
        runs.reload();
        setChartTick((t) => t + 1);
        onChanged();
        return `Deleted run ${item.name}`;
    });

    return (
        <>
            <h3>{experiment.name}</h3>
            <DetailRows
                rows={[
                    [
                        'ID',
                        <span className="inline-copy">
                            {experiment.id} <CopyButton text={experiment.id} />
                        </span>,
                    ],
                    ['Project', projectName(experiment.project_id)],
                    ['Description', experiment.description || undefined],
                    ['Tags', experiment.tags ? tagList(experiment.tags) : undefined],
                    ['Test Runs', experiment.run_count ?? runList.length],
                    ['Created', experiment.created_at ? formatDate(experiment.created_at) : undefined],
                ]}
            />

            <ExperimentCompareChart experimentId={experiment.id} reloadKey={chartTick} />

            {localNotice && <Message kind={localNotice.kind} onClose={clearNotice}>{localNotice.text}</Message>}
            {registeredLink && (
                <Message kind="success" onClose={() => setRegisteredLink(null)}>
                    Registered <strong>{registeredLink.familyName}</strong> v{registeredLink.version.version}.{' '}
                    <button
                        type="button"
                        className="link-button"
                        onClick={() => openView('model-registry', registeredLink.familyId)}
                    >
                        Open in Model Registry →
                    </button>
                </Message>
            )}

            <div className="details-toolbar">
                <h4>Test Runs</h4>
                {runList.length > 0 && (
                    <div style={{ display: 'inline-flex', gap: 4 }}>
                        <button
                            type="button"
                            className={`xg-btn xg-btn--sm ${effectiveMode === 'grouped' ? 'xg-btn--primary' : 'xg-btn--secondary'}`}
                            onClick={() => setViewMode('grouped')}
                        >
                            By Node &amp; GPU
                        </button>
                        <button
                            type="button"
                            className={`xg-btn xg-btn--sm ${effectiveMode === 'table' ? 'xg-btn--primary' : 'xg-btn--secondary'}`}
                            onClick={() => setViewMode('table')}
                        >
                            Compact Table
                        </button>
                    </div>
                )}
                {allTags.length > 0 && (
                    <select className="status-filter" aria-label="Filter runs by tag" value={tag} onChange={(event) => setTag(event.target.value)}>
                        <option value="">All tags</option>
                        {allTags.map((item) => (
                            <option key={item}>{item}</option>
                        ))}
                    </select>
                )}
                <button
                    type="button"
                    className="xg-btn xg-btn--secondary xg-btn--sm"
                    onClick={() => {
                        runs.reload();
                        setChartTick((t) => t + 1);
                    }}
                >
                    Refresh
                </button>
                <button type="button" className="xg-btn xg-btn--secondary xg-btn--sm" onClick={() => open('run')}>
                    <i className="fas fa-plus" aria-hidden="true" /> New run
                </button>
            </div>

            {effectiveMode === 'grouped' ? (
                <AsyncContent state={runs} onRetry={runs.reload}>
                    {(items) => (
                        <HardwareGroupedRuns
                            runs={items || []}
                            openModal={open}
                            openView={openView}
                            onClone={clone}
                            onDelete={removeRun}
                        />
                    )}
                </AsyncContent>
            ) : (
                <AsyncTable
                    state={runs}
                    columns={[
                        { label: 'Run', render: (item) => <strong>{item.name}</strong> },
                        { label: 'Status', render: (item) => <Badge tone={RUN_TONES[item.status] || 'neutral'}>{item.status}</Badge> },
                        { label: 'Params', render: (item) => <code>{rawPairs(item.params)}</code> },
                        { label: 'Results', render: (item) => <PrettyMetricsChips metrics={item.summary_metrics} /> },
                        { label: 'Tags', render: (item) => tagList(item.tags) },
                        {
                            label: 'Job',
                            render: (item) =>
                                item.job_id ? (
                                    <button type="button" className="link-button" onClick={() => openView('jobs', item.job_id)}>
                                        {shortId(item.job_id)}
                                    </button>
                                ) : (
                                    '-'
                                ),
                        },
                    ]}
                    actions={(item) => [
                        { label: 'Metrics', onClick: () => open('metrics', item) },
                        { label: 'Manifest', onClick: () => open('manifest', item) },
                        { label: 'Clone', onClick: clone },
                        { label: 'Register', onClick: () => open('register', item) },
                        { label: 'Delete', className: 'delete-button', onClick: removeRun },
                    ]}
                    empty={{
                        icon: 'fa-flask',
                        title: tag ? `No runs tagged ${tag}.` : 'No runs yet.',
                        text: 'Run an Endpoint Stress Test, a training job, or add a run manually.',
                    }}
                />
            )}

            {modal && (
                <Modal onClose={close}>
                    {modal.type === 'run' && (
                        <RunForm
                            experimentId={experiment.id}
                            onCreated={() => {
                                close();
                                runs.reload();
                                setChartTick((t) => t + 1);
                                onChanged();
                            }}
                        />
                    )}
                    {modal.type === 'metrics' && <MetricViewer experimentId={experiment.id} run={modal.item} />}
                    {modal.type === 'manifest' && <ManifestViewer run={modal.item} />}
                    {modal.type === 'register' && (
                        <RegisterFromRunForm
                            run={modal.item}
                            projectId={experiment.project_id}
                            onRegistered={(info) => {
                                close();
                                setRegisteredLink(info);
                            }}
                        />
                    )}
                </Modal>
            )}
        </>
    );
}

const ExperimentsDashboard = () => {
    const [selectedId, select] = useSelection();
    const projectName = useProjectNames();
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();

    const fetcher = useCallback(
        (filters) =>
            experiments
                .list(filters?.project_id ? { project_id: Number(filters.project_id) } : {})
                .then((res) => res.experiments || []),
        [],
    );
    const resource = useClientResource(fetcher, { selectedId, initialLimit: 10 });

    const projectIds = useMemo(
        () => [...new Set((resource.allItems || []).map((e) => e.project_id).filter((v) => v != null))],
        [resource.allItems],
    );

    const removeExperiment = run(async (item) => {
        if (!confirmed(`Delete experiment "${item.name}" and all ${item.run_count || 0} run(s)?`)) return null;
        await experiments.remove(item.id);
        resource.removed(item.id);
        if (String(selectedId) === String(item.id)) select(null);
        return `Deleted experiment ${item.name}`;
    });

    const columns = useMemo(
        () => [
            { label: 'Experiment', value: (item) => item.name, render: (item) => <strong>{item.name}</strong> },
            { label: 'Project', value: (item) => projectName(item.project_id) },
            {
                label: 'Runs',
                value: (item) => item.run_count || 0,
                render: (item) => <Badge tone={item.run_count ? 'info' : 'neutral'}>{item.run_count || 0}</Badge>,
            },
            { label: 'Tags', value: (item) => (item.tags || []).join(' '), render: (item) => tagList(item.tags) },
            { label: 'Latest run', value: (item) => (item.latest_run_at ? formatAgo(item.latest_run_at) : '-') },
            { label: 'Created', value: (item) => formatDate(item.created_at) },
        ],
        [projectName],
    );

    const toolbar = (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
                type="button"
                className="xg-btn xg-btn--secondary xg-btn--sm"
                onClick={() => open('arena')}
                data-testid="launch-eval-arena-btn"
            >
                <i className="fas fa-trophy" aria-hidden="true" /> Eval Arena
            </button>
            {projectIds.length > 1 && (
                <select
                    className="status-filter"
                    aria-label="Filter experiments by project"
                    value={resource.query.filters.project_id || ''}
                    onChange={(e) => resource.fetchPage({ page: 1, filters: { project_id: e.target.value } })}
                >
                    <option value="">All projects</option>
                    {projectIds.map((pid) => (
                        <option key={pid} value={pid}>
                            {projectName(pid)}
                        </option>
                    ))}
                </select>
            )}
        </div>
    );

    return (
        <>
            <ResourceList
                title="Experiments"
                resource={resource}
                notice={notice}
                columns={columns}
                actions={(item) => [{ label: 'Delete', className: 'delete-button', onClick: removeExperiment }]}
                selectedId={selectedId}
                onSelect={select}
                toolbar={toolbar}
                onCreate={() => open('create')}
                createLabel="New experiment"
                emptyText="No experiments yet."
                emptyIcon="fa-flask"
                emptyHint="Create an experiment, run a training job, or launch an Inference Stress Test from Serving."
                renderDetails={(experiment) => (
                    <ExperimentDetails
                        key={experiment.id}
                        experiment={experiment}
                        projectName={projectName}
                        onChanged={resource.refresh}
                    />
                )}
            />
            {modal && (
                <Modal onClose={close} label={modal.type === 'arena' ? 'Eval Arena' : 'New experiment'}>
                    {modal.type === 'arena' ? (
                        <EvalArenaModal
                            onExperimentLogged={(expId) => {
                                close();
                                resource.refresh();
                                select(expId);
                            }}
                        />
                    ) : (
                        <ExperimentForm
                            onCreated={(experiment) => {
                                resource.upserted({ ...experiment, run_count: 0, latest_run_at: null });
                                close();
                                select(experiment.id);
                                resource.refresh();
                            }}
                        />
                    )}
                </Modal>
            )}
        </>
    );
};

export default ExperimentsDashboard;
