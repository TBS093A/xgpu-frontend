// Experiments: server-backed list of Experiments, multi-run overlay charts, side-by-side Run comparison,
// RunManifest inspection, and reproducible cloning.
import React, { useEffect, useMemo, useState } from 'react';
import { experiments } from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { formatAgo, formatDate, shortId } from '../../../../utils/format';
import { AsyncTable } from '../../../DataTable';
import { Field } from '../../../forms/Field';
import { Form, useForm } from '../../../forms/Form';
import { AsyncContent, Badge, CopyButton, DetailRows, Modal, confirmed } from '../../../ui';
import { useDashboard, useSelection } from '../../DashboardContext';
import { useActionRunner, useModal } from '../../common';
import { useProjectNames } from '../../projectOptions';
import { ExperimentForm, RunForm } from './ExperimentForms';
import { MetricChart } from './MetricChart';
import { tagList } from './RecentWorkspace';

const RUN_TONES = { RUNNING: 'info', SUCCEEDED: 'success', COMPLETED: 'success', FAILED: 'danger', CREATED: 'neutral', CANCELLED: 'warning' };

/** { a: 1, b: 'x' } -> "a=1 · b=x" */
const pairs = (object) =>
    Object.entries(object || {})
        .map(([key, value]) => `${key}=${typeof value === 'number' ? Number(value.toPrecision(4)) : JSON.stringify(value)}`)
        .join(' · ') || '-';

function MetricViewer({ run }) {
    const names = Object.keys(run.summary_metrics || {});
    const form = useForm({ name: names[0] || 'tokens_per_second' });
    const [series, setSeries] = useState(null);
    const load = async () => setSeries(await experiments.metric(run.id, form.values.name.trim()));
    return (
        <>
            <h2>Metrics of {run.name}</h2>
            <Form onSubmit={load} submitLabel="SHOW" className="inline-form" disabled={!form.values.name.trim()}>
                <Field {...form.field('name')} label="METRIC" list="metric-names" help={names.length ? `Logged: ${names.join(', ')}` : undefined} />
                <datalist id="metric-names">
                    {names.map((name) => (
                        <option key={name} value={name} />
                    ))}
                </datalist>
            </Form>
            {series && <MetricChart series={series} />}
        </>
    );
}

function ManifestViewer({ run }) {
    const state = useAsync(() => experiments.manifest(run.id), [run.id]);
    return (
        <>
            <h2>Manifest of {run.name}</h2>
            <AsyncContent state={state}>{(answer) => <pre className="code-block">{JSON.stringify(answer.manifest, null, 2)}</pre>}</AsyncContent>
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
                No time-series metrics logged in this experiment yet. Run a Serving Stress Test or a training job emitting <code>Metrics:&#123;...&#125;</code> / <code>XGPU_METRIC:&#123;...&#125;</code> to compare curves here.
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                <strong style={{ fontSize: '0.92rem' }}>Multi-Run Metric Overlay ({activeMetric})</strong>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {available.map((name) => (
                        <button
                            key={name}
                            type="button"
                            className={`xg-btn xg-btn--sm ${name === activeMetric ? 'xg-btn--primary' : 'xg-btn--secondary'}`}
                            onClick={() => setSelectedMetric(name)}
                        >
                            {name}
                        </button>
                    ))}
                </div>
            </div>
            <MetricChart runs={data?.runs || []} metricName={activeMetric} />
        </div>
    );
}

function ExperimentDetails({ experiment, projectName, run, onChanged }) {
    const { open: openView } = useDashboard();
    const { modal, open, close } = useModal();
    const [tag, setTag] = useState('');
    const [chartTick, setChartTick] = useState(0);
    const runs = useAsync(() => experiments.compare(experiment.id, tag ? { tag } : {}).then((answer) => answer.runs), [experiment.id, tag]);
    const allTags = [...new Set((runs.data || []).flatMap((item) => item.tags || []))];
    const hasRunning = (runs.data || []).some((r) => r.status === 'RUNNING');

    useEffect(() => {
        if (!hasRunning) return undefined;
        const timer = window.setInterval(() => {
            runs.reload();
            setChartTick((t) => t + 1);
        }, 2500);
        return () => window.clearInterval(timer);
    }, [hasRunning, runs.reload]);

    const clone = run(async (item) => {
        if (!confirmed(`Clone run ${item.name} with the same manifest?`)) return null;
        const answer = await experiments.clone(item.id);
        runs.reload();
        onChanged();
        return `Cloned ${item.name} as run ${shortId(answer.run_id)}`;
    });

    const removeRun = run(async (item) => {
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
                    ['ID', <span className="inline-copy">{experiment.id} <CopyButton text={experiment.id} /></span>],
                    ['Project', projectName(experiment.project_id)],
                    ['Description', experiment.description || undefined],
                    ['Tags', experiment.tags ? tagList(experiment.tags) : undefined],
                    ['Runs', experiment.run_count ?? (runs.data || []).length],
                    ['Created', experiment.created_at ? formatDate(experiment.created_at) : undefined],
                ]}
            />

            <ExperimentCompareChart experimentId={experiment.id} reloadKey={chartTick} />

            <div className="details-toolbar">
                <h4>Runs</h4>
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
            <AsyncTable
                state={runs}
                columns={[
                    { label: 'Run', render: (item) => <strong>{item.name}</strong> },
                    { label: 'Status', render: (item) => <Badge tone={RUN_TONES[item.status] || 'neutral'}>{item.status}</Badge> },
                    { label: 'Params', render: (item) => <code>{pairs(item.params)}</code> },
                    { label: 'Summary metrics', render: (item) => <code>{pairs(item.summary_metrics)}</code> },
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
                    { label: 'Delete', className: 'delete-button', onClick: removeRun },
                ]}
                empty={{
                    icon: 'fa-flask',
                    title: tag ? `No runs tagged ${tag}.` : 'No runs yet.',
                    text: 'Run an Endpoint Stress Test, a training job, or add a run manually.',
                }}
            />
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
                    {modal.type === 'metrics' && <MetricViewer run={modal.item} />}
                    {modal.type === 'manifest' && <ManifestViewer run={modal.item} />}
                </Modal>
            )}
        </>
    );
}

const ExperimentsDashboard = () => {
    const [selectedId, select] = useSelection();
    const [projectFilter, setProjectFilter] = useState('');
    const [createdCache, setCreatedCache] = useState(null);
    const projectName = useProjectNames();
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();

    const listState = useAsync(
        () => experiments.list(projectFilter ? { project_id: Number(projectFilter) } : {}).then((res) => res.experiments || []),
        [projectFilter],
    );

    const items = listState.data || [];
    const selected = useMemo(
        () => items.find((item) => item.id === selectedId) || (createdCache?.id === selectedId ? createdCache : null),
        [items, selectedId, createdCache],
    );
    const projectIds = useMemo(() => [...new Set(items.map((e) => e.project_id).filter((v) => v != null))], [items]);

    const removeExperiment = run(async (item) => {
        if (!confirmed(`Delete experiment "${item.name}" and all ${item.run_count || 0} run(s)?`)) return null;
        await experiments.remove(item.id);
        if (selectedId === item.id) select(null);
        listState.reload();
        return `Deleted experiment ${item.name}`;
    });

    return (
        <div className="resource-list">
            <div className="resource-header">
                <h2>Experiments</h2>
                <div className="resource-actions" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {projectIds.length > 1 && (
                        <select
                            className="status-filter"
                            aria-label="Filter experiments by project"
                            value={projectFilter}
                            onChange={(e) => setProjectFilter(e.target.value)}
                        >
                            <option value="">All projects</option>
                            {projectIds.map((pid) => (
                                <option key={pid} value={pid}>
                                    {projectName(pid)}
                                </option>
                            ))}
                        </select>
                    )}
                    <button type="button" className="xg-btn xg-btn--secondary" onClick={listState.reload}>
                        Refresh
                    </button>
                    <button type="button" className="create-button xg-btn xg-btn--primary" onClick={() => open('create')}>
                        <i className="fas fa-plus" aria-hidden="true" /> New experiment
                    </button>
                </div>
            </div>

            {notice && <p className={notice.tone === 'danger' ? 'xg-error' : 'xg-notice'}>{notice.text}</p>}

            <AsyncTable
                state={listState}
                selectedId={selectedId}
                onSelect={(item) => select(item.id)}
                columns={[
                    { label: 'Experiment', render: (item) => <strong>{item.name}</strong> },
                    { label: 'Project', render: (item) => projectName(item.project_id) },
                    { label: 'Runs', render: (item) => <Badge tone={item.run_count ? 'info' : 'neutral'}>{item.run_count || 0}</Badge> },
                    { label: 'Tags', render: (item) => tagList(item.tags) },
                    { label: 'Latest run', render: (item) => (item.latest_run_at ? formatAgo(item.latest_run_at) : '-') },
                    { label: 'Created', render: (item) => formatDate(item.created_at) },
                ]}
                actions={(item) => [
                    { label: 'Open', onClick: () => select(item.id) },
                    { label: 'Delete', className: 'delete-button', onClick: removeExperiment },
                ]}
                empty={{
                    icon: 'fa-flask',
                    title: 'No experiments yet.',
                    text: 'Create an experiment, run a training job, or launch an Inference Stress Test from Serving.',
                }}
            />

            {selected && (
                <div className="element-details" style={{ marginTop: 18 }}>
                    <ExperimentDetails
                        key={selected.id}
                        experiment={selected}
                        projectName={projectName}
                        run={run}
                        onChanged={listState.reload}
                    />
                </div>
            )}

            {modal && (
                <Modal onClose={close}>
                    <ExperimentForm
                        onCreated={(experiment) => {
                            setCreatedCache(experiment);
                            close();
                            select(experiment.id);
                            listState.reload();
                        }}
                    />
                </Modal>
            )}
        </div>
    );
};

export default ExperimentsDashboard;
