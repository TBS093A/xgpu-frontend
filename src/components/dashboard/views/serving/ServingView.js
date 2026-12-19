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
import { ReplicaLoadingPanel } from './ReplicaLoadingPanel';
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
    ];
    return (
        <>
            <h3>Endpoint {endpoint.name}</h3>
            <ReplicaLoadingPanel endpoint={endpoint} onOpenJob={(jobId) => openTab('jobs', jobId)} />
            <Tabs tabs={tabs} active={tab} onChange={setTab} label="Endpoint sections" />
            {tab === 'overview' && (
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
            )}
            {tab === 'revisions' && <Revisions endpoint={endpoint} canManage={canManage} onChanged={onChanged} run={run} />}
            {tab === 'try' && <TryItPanel endpoint={endpoint} />}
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
