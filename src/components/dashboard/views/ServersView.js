import React, { useEffect, useState } from 'react';
import { API_PREFIX, SERVER_TYPES, WORKER_TYPES, servers } from '../../../services';
import { useResource } from '../../../hooks/useResource';
import { resources } from '../../../redux/resources';
import { formatAgo, formatDate, formatGpu, formatPercent, formatReputation, shortId } from '../../../utils/format';
import { rules, validator } from '../../../utils/validation';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { ResourceList } from '../../ResourceList';
import { ShareWithGroup } from '../../ShareWithGroup';
import { CopyButton, DetailRows, Modal, SecretReveal, StatusText, confirmed } from '../../ui';
import { useDashboard, useSelection } from '../DashboardContext';
import { deleteAction, optionsOf, useActionRunner, useModal, useCanManage } from '../common';
import { GpuLivePanel, summarizeServerMetrics } from './GpuLivePanel';
import { HostTelemetryModal } from './HostTelemetryModal';

const STATUS_POLL_MS = 10000;


const validateServer = validator({
    name: [rules.required],
    tasks_limit: [rules.required, (value) => (Number(value) >= 1 ? null : 'At least 1')],
});

/** Create (no `server`) or edit one node. */
function ServerForm({ server, onSaved }) {
    const form = useForm(
        {
            name: server?.name || '',
            type: server?.type || 'RENDER',
            worker_type: server?.worker_type || 'MASTER',
            description: server?.description || '',
            is_shared: server?.is_shared || false,
            tasks_limit: String(server?.tasks_limit ?? 1),
        },
        validateServer,
    );
    const { values } = form;

    const save = async () => {
        const body = {
            name: values.name.trim(),
            description: values.description,
            is_shared: values.is_shared,
            tasks_limit: Number(values.tasks_limit),
        };
        if (server) return onSaved(await servers.update(server.id, body));
        return onSaved(
            await servers.create({ ...body, type: values.type, worker_type: values.type === 'AI' ? values.worker_type : null }),
        );
    };

    return (
        <Form title={server ? 'EDIT NODE' : 'REGISTER GPU NODE'} onSubmit={save} submitLabel={server ? 'SAVE' : 'REGISTER'} disabled={!form.isValid}>
            <Field {...form.field('name')} label="NAME" placeholder="rtx-01" />
            {!server && <Field {...form.field('type')} label="TYPE" type="select" options={optionsOf(SERVER_TYPES)} />}
            {!server && values.type === 'AI' && (
                <Field {...form.field('worker_type')} label="WORKER TYPE" type="select" options={optionsOf(WORKER_TYPES)} />
            )}
            <Field {...form.field('description')} label="DESCRIPTION" />
            <Field {...form.field('tasks_limit')} label="PARALLEL TASKS" type="number" min={1} step={1} help="Keep equal to XGPU_TASKS_LIMIT of the agent." />
            <Field {...form.field('is_shared')} type="checkbox" label="Shared (other users' jobs may run on it)" />
        </Form>
    );
}

/** The agent token is in this answer only: say so, offer copy, show how to start the agent. */
function TokenReveal({ server }) {
    const backendUrl = `${window.location.origin}${API_PREFIX}`;
    const env = [
        `XGPU_BACKEND_URL=${backendUrl}`,
        `XGPU_SERVER_TOKEN=${server.token}`,
        `XGPU_TASKS_LIMIT=${server.tasks_limit}`,
    ].join('\n');
    const install = `sudo deploy/install.sh --backend ${backendUrl} --token ${server.token}`;

    return (
        <SecretReveal title={`AGENT TOKEN: ${server.name}`} value={server.token}>
            <p>If it gets lost, rotate the token - the old one stops working immediately.</p>

            <h3>Start the agent on the GPU machine</h3>
            <p>From a checkout of the xgpu node agent (xgpu-agent), install it as a service:</p>
            <pre className="code-block">{install}</pre>
            <CopyButton text={install} label="Copy command" />
            <p>Or put these settings into /etc/xgpu-agent/agent.env (or the environment) and run xgpu-agent:</p>
            <pre className="code-block">{env}</pre>
            <CopyButton text={env} label="Copy settings" />
            <p>The node turns ONLINE with its first heartbeat.</p>
        </SecretReveal>
    );
}

const columns = [
    { label: 'Name', value: (server) => server.name },
    { label: 'Type', value: (server) => server.type },
    { label: 'Status', value: (server) => server.status, render: (server) => <StatusText status={server.status} /> },
    { label: 'GPU', value: (server) => formatGpu(server.gpu) },
    { label: 'Live Metrics', value: (server) => summarizeServerMetrics(server) },
    {
        label: 'Active',
        value: (server) => (server.active_workloads || []).length,
        render: (server) => {
            const count = (server.active_workloads || []).length;
            return count > 0 ? (
                <span className="gpu-live-badge is-busy">
                    {count}/{server.tasks_limit} running
                </span>
            ) : (
                <span className="gpu-live-badge is-idle">idle</span>
            );
        },
    },
    { label: 'Reputation', value: (server) => formatPercent(server.reputation ?? 0.5) },
    { label: 'Agent', value: (server) => formatAgent(server) },
    { label: 'Last heartbeat', value: (server) => formatAgo(server.last_heartbeat_at) },
];

/** The agent build a node registered with: a release (0.5.0) or a commit (shortened), and its runner. */
function formatAgent(server) {
    const version = server.agent_version;
    if (!version) return 'unknown (older agent)';
    const shown = /^[0-9a-f]{40}$/i.test(version) ? version.slice(0, 7) : version;
    return server.agent_runner ? `${shown} (${server.agent_runner})` : shown;
}

/** Displays recent rejected verification attempts and their exact reasons for a GPU node. */
function VerificationRejectionsPanel({ server, onOpenJob }) {
    const [records, setRecords] = useState(null);
    const [error, setError] = useState(null);
    const failedCount = server.checks_failed || 0;

    useEffect(() => {
        if (!failedCount) {
            setRecords([]);
            return undefined;
        }
        let cancelled = false;
        servers
            .verifications(server.id, { rejectedOnly: true, limit: 10 })
            .then((rows) => {
                if (!cancelled) {
                    setRecords(Array.isArray(rows) ? rows : []);
                    setError(null);
                }
            })
            .catch((err) => {
                if (!cancelled) setError(err?.message || 'Could not load rejection reasons.');
            });
        return () => {
            cancelled = true;
        };
    }, [server.id, failedCount]);

    if (!failedCount) return null;
    return (
        <div className="settings-section" data-testid="server-verifications">
            <h4>Rejected Verifications ({failedCount})</h4>
            {error && <p className="error-message">{error}</p>}
            {!error && records === null && <p>Loading rejection reasons...</p>}
            {!error && records && records.length === 0 && <p>No rejected attempts recorded.</p>}
            {!error && records && records.length > 0 && (
                <ul className="verification-rejections-list">
                    {records.map((rec) => (
                        <li key={rec.attempt_id}>
                            <button type="button" className="xg-btn xg-btn--ghost" onClick={() => onOpenJob(rec.job_id)}>
                                {shortId(rec.job_id)}
                            </button>{' '}
                            <span>({rec.workload_type})</span> — <span>{rec.error || 'Rejected by checker'}</span>{' '}
                            {rec.finished_at && <small>({formatAgo(rec.finished_at)})</small>}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

const ServersDashboard = () => {
    const [selectedId, select] = useSelection();
    const { open: openTab } = useDashboard();
    const list = useResource(resources.servers, { selectedId, pollMs: STATUS_POLL_MS });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const owns = useCanManage();

    const rotate = run(async (server) => {
        if (!confirmed(`Issue a new token for "${server.name}"? The running agent stops working until it gets the new one.`)) return;
        open('token', await servers.rotateToken(server.id));
    });

    const actions = (server) => [
        { label: 'Telemetry', onClick: () => open('telemetry', server) },
        ...(owns(server)
            ? [
                  { label: 'Edit', onClick: () => open('edit', server) },
                  { label: 'Rotate token', onClick: rotate },
                  { label: 'Share', onClick: () => open('share', server) },
                  {
                      label: 'Delete',
                      className: 'delete-button',
                      onClick: run(deleteAction(list, { label: 'Node', selectedId, select })),
                  },
              ]
            : []),
    ];

    const renderDetails = (server) => {
        const polled = list.items.find((item) => item.id === server.id);
        const liveServer = polled
            ? {
                  ...server,
                  status: polled.status,
                  lifecycle_state: polled.lifecycle_state,
                  last_heartbeat_at: polled.last_heartbeat_at,
                  gpu: polled.gpu,
                  last_metrics: polled.last_metrics,
                  active_workloads: polled.active_workloads,
                  capabilities: polled.capabilities,
                  agent_version: polled.agent_version,
                  agent_runner: polled.agent_runner,
              }
            : server;
        return (
            <>
                <h3>GPU Node Details</h3>
                <DetailRows
                    rows={[
                        ['ID', liveServer.id],
                        ['Name', liveServer.name],
                        ['Description', liveServer.description],
                        ['Type', liveServer.worker_type ? `${liveServer.type} (${liveServer.worker_type})` : liveServer.type],
                        ['Status', <StatusText status={liveServer.status} />],
                        ['Lifecycle', liveServer.lifecycle_state || 'SCHEDULABLE'],
                        ['Last heartbeat', `${formatAgo(liveServer.last_heartbeat_at)} (${formatDate(liveServer.last_heartbeat_at)})`],
                        ['GPU', formatGpu(liveServer.gpu)],
                        ['RAM', liveServer.ram],
                        ['Agent', formatAgent(liveServer)],
                        ['Capabilities', (liveServer.capabilities || []).join(', ') || '-'],
                        ['Site', liveServer.site],
                        ['Labels', liveServer.labels ? JSON.stringify(liveServer.labels) : '-'],
                        ['Parallel tasks', liveServer.tasks_limit],
                        ['Shared', liveServer.is_shared ? 'yes' : 'no'],
                        ['Reputation', formatReputation(liveServer)],
                    ]}
                />
                <GpuLivePanel server={liveServer} onOpenJob={(jobId) => openTab('jobs', jobId)} />
                <VerificationRejectionsPanel server={liveServer} onOpenJob={(jobId) => openTab('jobs', jobId)} />
            </>
        );
    };

    return (
        <>
            <ResourceList
                title="GPU Nodes"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                renderDetails={renderDetails}
                onCreate={() => open('create')}
                createLabel="Register Node"
                emptyText="No GPU nodes yet. Register one and start the agent on it."
            />
            {modal && (
                <Modal onClose={close}>
                    {modal.type === 'create' && (
                        <ServerForm
                            onSaved={(server) => {
                                list.refresh();
                                open('token', server);
                            }}
                        />
                    )}
                    {modal.type === 'edit' && (
                        <ServerForm
                            server={modal.item}
                            onSaved={(server) => {
                                list.upserted(server);
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'token' && <TokenReveal server={modal.item} />}
                    {modal.type === 'share' && <ShareWithGroup kind="servers" objectId={modal.item.id} objectName={modal.item.name} />}
                    {modal.type === 'telemetry' && <HostTelemetryModal server={modal.item} />}
                </Modal>
            )}
        </>
    );
};

export default ServersDashboard;
