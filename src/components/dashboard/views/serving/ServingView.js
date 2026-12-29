// Serving: inference endpoints with their revisions, traffic split, rollback and a test request.
import React, { useEffect, useState } from 'react';
import { endpoints } from '../../../../services';
import { useResource } from '../../../../hooks/useResource';
import { resources } from '../../../../redux/resources';
import { formatAgo, formatDate, formatPercent, shortId } from '../../../../utils/format';
import { ResourceList } from '../../../ResourceList';
import { Badge, DetailRows, Modal, Tabs, confirmed } from '../../../ui';
import { useDashboard, useSelection } from '../../DashboardContext';
import { deleteAction, useActionRunner, useCanManage, useModal } from '../../common';
import { OpenAiApiKeysPanel } from './OpenAiApiKeysPanel';
import { ReplicaLoadingPanel } from './ReplicaLoadingPanel';
import { BenchmarkPanel } from './BenchmarkPanel';
import { EndpointForm, RevisionForm, TrafficForm } from './ServingForms';
import { TryItPanel } from './TryItPanel';

const LIST_POLL_MS = 15000;
const LOADING_POLL_MS = 2500;

const REVISION_TONES = { ACTIVE: 'success', READY: 'info', WARMING_UP: 'queued', DRAINING: 'warning', RETIRED: 'neutral' };
const revisionTone = (state) => REVISION_TONES[state] || 'neutral';

const replicasText = (endpoint) => `${endpoint.replicas.length} (${endpoint.min_replicas}–${endpoint.max_replicas})`;

const columns = [
    { label: 'Name', value: (endpoint) => endpoint.name },
    { label: 'Task', value: (endpoint) => endpoint.params?.task },
    { label: 'Model', value: (endpoint) => (endpoint.params?.ai_model_id != null ? `#${endpoint.params.ai_model_id}` : '-') },
    {
        label: 'Replicas',
        value: replicasText,
        render: (endpoint) => (
            <Badge tone={endpoint.is_loading ? 'warning' : endpoint.replicas.length ? 'success' : 'neutral'}>
                {endpoint.is_loading
                    ? `${replicasText(endpoint)} · loading ${formatPercent(endpoint.loading_progress)}`
                    : replicasText(endpoint)}
            </Badge>
        ),
    },
    { label: 'Queue', value: (endpoint) => endpoint.open_requests },
    {
        label: 'Throughput',
        value: (endpoint) => endpoint.metrics?.avg_tokens_per_second ?? -1,
        render: (endpoint) => {
            const avg = endpoint.metrics?.avg_decode_tokens_per_second ?? endpoint.metrics?.avg_tokens_per_second;
            return avg ? <Badge tone="info">{Number(avg).toFixed(1)} tok/s</Badge> : '-';
        },
    },
    { label: 'Last request', value: (endpoint) => formatAgo(endpoint.last_request_at) },
];

function Revisions({ endpoint, canManage, onChanged, run }) {
    const { open } = useDashboard();
    const revisions = [...(endpoint.revisions || [])].sort((a, b) => b.revision_number - a.revision_number);

    const ready = run(async (revision) => {
        await endpoints.markReady(endpoint.id, revision.id);
        onChanged();
        return `Revision ${revision.revision_number} is ready`;
    });
    const rollback = run(async (revision) => {
        if (!confirmed(`Send all traffic back to revision ${revision.revision_number}?`)) return null;
        await endpoints.rollback(endpoint.id, revision.id);
        onChanged();
        return `Rolled back to revision ${revision.revision_number}`;
    });

    if (!revisions.length) return <p className="xg-help">No revisions yet: the first one starts with the first request.</p>;
    return (
        <>
            <div className="table-scroll">
                <table className="data-table">
                    <thead>
                        <tr>
                            <th scope="col">Revision</th>
                            <th scope="col">State</th>
                            <th scope="col">Runtime</th>
                            <th scope="col">Model</th>
                            <th scope="col">Traffic</th>
                            <th scope="col">Replicas</th>
                            <th scope="col">Created</th>
                            {canManage && <th scope="col" aria-label="Actions" />}
                        </tr>
                    </thead>
                    <tbody>
                        {revisions.map((revision) => (
                            <tr key={revision.id}>
                                <td>#{revision.revision_number}</td>
                                <td>
                                    <Badge tone={revisionTone(revision.state)}>{revision.state}</Badge>
                                </td>
                                <td>{revision.runtime_id}</td>
                                <td>#{revision.params?.ai_model_id}</td>
                                <td>
                                    <div className="traffic-cell">
                                        <div className="xg-meter" aria-hidden="true">
                                            <div className="xg-meter__fill" style={{ width: `${revision.traffic_weight}%` }} />
                                        </div>
                                        {revision.traffic_weight}%
                                    </div>
                                </td>
                                <td>
                                    {revision.replicas.length
                                        ? revision.replicas.map((jobId) => (
                                              <button key={jobId} type="button" className="link-button" onClick={() => open('jobs', jobId)}>
                                                  {shortId(jobId)}
                                              </button>
                                          ))
                                        : '-'}
                                </td>
                                <td>{formatDate(revision.created_at)}</td>
                                {canManage && (
                                    <td className="cell-actions">
                                        {revision.state === 'WARMING_UP' && (
                                            <button type="button" className="update-button" onClick={() => ready(revision)}>
                                                Mark ready
                                            </button>
                                        )}
                                        {revision.traffic_weight < 100 && revision.state !== 'WARMING_UP' && (
                                            <button type="button" className="update-button" onClick={() => rollback(revision)}>
                                                Roll back to
                                            </button>
                                        )}
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {canManage && revisions.length > 1 && (
                <>
                    <h4>Traffic split</h4>
                    <TrafficForm key={revisions.map((revision) => `${revision.id}:${revision.traffic_weight}`).join()} endpoint={endpoint} revisions={revisions} onSaved={onChanged} />
                </>
            )}
            {canManage && (
                <>
                    <h4>New revision</h4>
                    <RevisionForm endpoint={endpoint} onAdded={onChanged} />
                </>
            )}
        </>
    );
}

function formatMs(ms) {
    if (ms == null) return '-';
    return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;
}

function EndpointMetricsSummary({ metrics }) {
    if (!metrics || !metrics.sample_count) {
        return (
            <p className="xg-help" style={{ marginBottom: 12 }}>
                No completed inference requests yet — send a prompt in <strong>Try it</strong> or via <code>/api/v1/chat/completions</code> to measure tok/s, TTFT, ITL &amp; VRAM.
            </p>
        );
    }
    const cards = [
        {
            label: 'Decode throughput',
            value:
                metrics.avg_decode_tokens_per_second != null
                    ? `${Number(metrics.avg_decode_tokens_per_second).toFixed(1)} tok/s`
                    : metrics.avg_tokens_per_second != null
                      ? `${Number(metrics.avg_tokens_per_second).toFixed(1)} tok/s`
                      : '-',
            sub:
                metrics.peak_tokens_per_second != null
                    ? `avg ${Number(metrics.avg_tokens_per_second ?? 0).toFixed(1)} · peak ${Number(metrics.peak_tokens_per_second).toFixed(1)} tok/s`
                    : null,
        },
        {
            label: 'TTFT (p50 / p95)',
            value: `${formatMs(metrics.ttft_p50_ms)} / ${formatMs(metrics.ttft_p95_ms)}`,
            sub: metrics.avg_inter_token_latency_ms != null ? `ITL ${Number(metrics.avg_inter_token_latency_ms).toFixed(1)} ms/tok` : null,
        },
        {
            label: 'Latency (p50 / p95)',
            value: `${formatMs(metrics.latency_p50_ms)} / ${formatMs(metrics.latency_p95_ms)}`,
            sub: `${metrics.done_count}/${metrics.sample_count} OK · ${(metrics.error_rate * 100).toFixed(1)}% err`,
        },
        {
            label: 'Tokens (in / out)',
            value: `${metrics.total_prompt_tokens.toLocaleString()} / ${metrics.total_completion_tokens.toLocaleString()}`,
            sub: metrics.peak_vram_mb != null ? `Peak VRAM ${metrics.peak_vram_mb} MB` : 'Rolling window (200 reqs)',
        },
    ];
    return (
        <div
            style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: 10,
                margin: '12px 0 16px',
            }}
        >
            {cards.map((card) => (
                <div
                    key={card.label}
                    style={{
                        border: '1px solid var(--xg-border, rgba(255,255,255,0.12))',
                        borderRadius: 8,
                        padding: '10px 12px',
                        background: 'rgba(255,255,255,0.02)',
                    }}
                >
                    <div style={{ fontSize: '0.75rem', opacity: 0.72, marginBottom: 4 }}>{card.label}</div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 600 }}>{card.value}</div>
                    {card.sub && <div style={{ fontSize: '0.75rem', opacity: 0.7, marginTop: 2 }}>{card.sub}</div>}
                </div>
            ))}
        </div>
    );
}

function EndpointDetails({ endpoint, canManage, onChanged, run }) {
    const [tab, setTab] = useState('overview');
    const { open: openTab } = useDashboard();
    const isLoading = Boolean(endpoint.is_loading);

    useEffect(() => {
        if (!isLoading) return undefined;
        const timer = window.setInterval(onChanged, LOADING_POLL_MS);
        return () => window.clearInterval(timer);
    }, [isLoading, onChanged]);

    const tabs = [
        { id: 'overview', label: 'Overview' },
        { id: 'revisions', label: 'Revisions', count: endpoint.revisions?.length || 0 },
        { id: 'try', label: 'Try it' },
        { id: 'api', label: 'API & Keys' },
        { id: 'benchmark', label: 'Stress test' },
    ];
    return (
        <>
            <h3>Endpoint {endpoint.name}</h3>
            <ReplicaLoadingPanel endpoint={endpoint} onOpenJob={(jobId) => openTab('jobs', jobId)} />
            <Tabs tabs={tabs} active={tab} onChange={setTab} label="Endpoint sections" />
            {tab === 'overview' && (
                <>
                    <EndpointMetricsSummary metrics={endpoint.metrics} />
                    <DetailRows
                        rows={[
                            ['ID', <code>{endpoint.id}</code>],
                            ['Task', endpoint.params?.task],
                            ['Model', `#${endpoint.params?.ai_model_id}`],
                            ['Runtime', endpoint.params?.runtime || 'simple-transformers'],
                            ['Device', endpoint.params?.device || 'CUDA'],
                            [
                                'Sharding',
                                endpoint.params?.sharding_strategy && endpoint.params.sharding_strategy !== 'none'
                                    ? `${endpoint.params.sharding_strategy} · ${endpoint.params.nodes || 1} hosts (${
                                          Array.isArray(endpoint.params.shard_weights)
                                              ? endpoint.params.shard_weights.join('/')
                                              : 'auto capacity split'
                                      })`
                                    : 'Single host',
                            ],
                            ['Replicas', replicasText(endpoint)],
                            ['Scale up at', `${endpoint.target_backlog} open requests per replica`],
                            ['Scale down after', `${endpoint.idle_seconds} s idle`],
                            ['Open requests', endpoint.open_requests],
                            ['Last request', `${formatAgo(endpoint.last_request_at)}`],
                            ['Created', formatDate(endpoint.created_at)],
                            ['OpenAI-compatible', <code>POST /api/v1/chat/completions · model: {endpoint.name}</code>],
                        ]}
                    />
                </>
            )}
            {tab === 'revisions' && <Revisions endpoint={endpoint} canManage={canManage} onChanged={onChanged} run={run} />}
            {tab === 'try' && <TryItPanel endpoint={endpoint} />}
            {tab === 'api' && <OpenAiApiKeysPanel endpoint={endpoint} canManage={canManage} />}
            {tab === 'benchmark' && <BenchmarkPanel endpoint={endpoint} onDone={onChanged} />}
        </>
    );
}

const ServingDashboard = () => {
    const [selectedId, select] = useSelection();
    const list = useResource(resources.endpoints, { selectedId, pollMs: LIST_POLL_MS });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const owns = useCanManage();

    const actions = (endpoint) =>
        owns(endpoint)
            ? [{ label: 'Delete', className: 'delete-button', onClick: run(deleteAction(list, { label: 'Endpoint', selectedId, select })) }]
            : [];

    return (
        <>
            <ResourceList
                title="Endpoints"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                renderDetails={(endpoint) => (
                    <EndpointDetails
                        key={endpoint.id}
                        endpoint={endpoint}
                        canManage={owns(endpoint)}
                        onChanged={() => list.fetchDetail(endpoint.id)}
                        run={run}
                    />
                )}
                onCreate={() => open('create')}
                createLabel="New Endpoint"
                emptyText="No endpoints yet."
                emptyIcon="fa-bolt"
                emptyHint="Serve an AI model behind an HTTP endpoint that scales to zero when idle."
            />
            {modal && (
                <Modal onClose={close} label="New endpoint">
                    <EndpointForm
                        onCreated={(endpoint) => {
                            close();
                            list.refresh();
                            select(endpoint.id);
                        }}
                    />
                </Modal>
            )}
        </>
    );
};

export default ServingDashboard;
