import React, { useEffect, useState } from 'react';
import { API_PREFIX, SERVER_TYPES, WORKER_TYPES, pools, servers } from '../../../services';
import { useResource } from '../../../hooks/useResource';
import { resources } from '../../../redux/resources';
import { formatAgo, formatDate, formatGpu, formatPercent, formatReputation, shortId } from '../../../utils/format';
import { rules, validator } from '../../../utils/validation';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { ResourceList } from '../../ResourceList';
import { ShareWithGroup } from '../../ShareWithGroup';
import { Badge, CopyButton, DetailRows, Modal, SecretReveal, StatusText, confirmed } from '../../ui';
import { useDashboard, useSelection } from '../DashboardContext';
import { deleteAction, optionsOf, useActionRunner, useModal, useCanManage } from '../common';
import { GpuLivePanel, summarizeServerMetrics } from './GpuLivePanel';
import { HostTelemetryModal } from './HostTelemetryModal';
import { CreatePoolFromFabricModal, MergeFabricNodesModal, MergePoolsModal } from './CreatePoolFromFabricModal';
import { ServerCapabilitiesChecklist, ServerCapabilitiesModal } from './ServerCapabilitiesEditor';
import { ServerInterfacesTable, ServerNetworksPanel } from './ServerNetworksPanel';

const STATUS_POLL_MS = 10000;
const ACTIVE_PROVISION_STATUSES = new Set(['PENDING', 'RUNNING']);
const PROVISION_KINDS = [
    { value: 'python_runtime', label: 'Python AI runtime (uv + torch + packages)' },
    { value: 'install_tools', label: 'Install host tools (llama.cpp / Blender / FFmpeg / COLMAP)' },
    { value: 'agent_upgrade', label: 'Upgrade xgpu-agent binary (SHA-256 verified self-update)' },
    { value: 'desktop_upgrade', label: 'Upgrade XGPU Desktop app (SHA-256 verified silent update)' },
    { value: 'docker_image', label: 'Pre-pull Docker workload image' },
    { value: 'verify_tools', label: 'Verify native tools (llama-server / blender / ffmpeg / colmap / python)' },
];

const INSTALLABLE_TOOLS = [
    { value: 'llama-cpp', label: 'llama.cpp (llama-server CUDA)', hint: 'High-speed GGUF LLM runtime: 150–250+ tok/s, FlashAttention & continuous batching (Windows & Linux)' },
    { value: 'blender', label: 'Blender 4.2 LTS', hint: 'Enables blender-render & blender-synthetic (Windows & Linux)' },
    { value: 'ffmpeg', label: 'FFmpeg (GPL + NVENC)', hint: 'Enables video-encode (Windows & Linux)' },
    { value: 'colmap', label: 'COLMAP 4.2 (CUDA)', hint: 'Enables 3D photogrammetry reconstruction from photos (Windows & Linux)' },
];

function splitCsv(raw) {
    return raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
}

function ProvisionServerForm({ server, onProvisioned }) {
    const defaultKind = server.update_available
        ? 'agent_upgrade'
        : server.desktop_update_available
          ? 'desktop_upgrade'
          : server.agent_runner === 'docker'
            ? 'docker_image'
            : 'python_runtime';
    const form = useForm({
        kind: defaultKind,
        preset: 'ai-default',
        python_version: '',
        extra_packages: '',
        image: '',
        version: server.latest_agent_version || 'latest',
        desktop_version: server.latest_desktop_version || 'latest',
        tools: 'blender, ffmpeg, colmap, python',
    });
    const { values } = form;
    const [installTools, setInstallTools] = useState(['llama-cpp']);

    const toggleInstallTool = (tool) => {
        setInstallTools((prev) => (prev.includes(tool) ? prev.filter((item) => item !== tool) : [...prev, tool]));
    };

    const submit = async () => {
        const payload = { kind: values.kind };
        if (values.kind === 'python_runtime') {
            if (values.preset) payload.preset = values.preset;
            if (values.python_version.trim()) payload.python_version = values.python_version.trim();
            const extra = splitCsv(values.extra_packages);
            if (extra.length) payload.packages = extra;
        } else if (values.kind === 'install_tools') {
            payload.tools = installTools;
        } else if (values.kind === 'agent_upgrade') {
            payload.version = values.version.trim() || 'latest';
        } else if (values.kind === 'desktop_upgrade') {
            payload.version = values.desktop_version.trim() || 'latest';
        } else if (values.kind === 'docker_image') {
            payload.image = values.image.trim();
        } else if (values.kind === 'verify_tools') {
            payload.tools = splitCsv(values.tools);
        }
        onProvisioned(await servers.provision(server.id, payload));
    };

    const disabled =
        (values.kind === 'install_tools' && installTools.length === 0) ||
        (values.kind === 'docker_image' && !values.image.trim()) ||
        (values.kind === 'verify_tools' && splitCsv(values.tools).length === 0);

    return (
        <Form title={`PROVISION NODE: ${server.name}`} onSubmit={submit} submitLabel="DISPATCH PROVISION" disabled={disabled}>
            <Field {...form.field('kind')} label="PROVISIONING ACTION" type="select" options={PROVISION_KINDS} />
            {values.kind === 'python_runtime' && (
                <>
                    <Field
                        {...form.field('preset')}
                        label="RUNTIME PRESET"
                        type="select"
                        options={[
                            { value: 'ai-default', label: 'AI default (torch + transformers + peft + datasets + trl + diffusers)' },
                            { value: 'custom', label: 'Custom packages only' },
                        ]}
                    />
                    <Field
                        {...form.field('python_version')}
                        label="PYTHON VERSION (OPTIONAL)"
                        placeholder="Defaults to server default (e.g. 3.11)"
                    />
                    <Field
                        {...form.field('extra_packages')}
                        label="EXTRA PACKAGES (OPTIONAL)"
                        placeholder="scipy==1.14.1, einops==0.8.0"
                        help="Comma-separated pip requirement specifiers installed into the managed uv venv."
                    />
                </>
            )}
            {values.kind === 'install_tools' && (
                <div className="form-group">
                    <label>TOOLS TO INSTALL</label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.35rem' }}>
                        {INSTALLABLE_TOOLS.map((tool) => (
                            <label
                                key={tool.value}
                                style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', cursor: 'pointer', fontWeight: 'normal' }}
                            >
                                <input
                                    type="checkbox"
                                    checked={installTools.includes(tool.value)}
                                    onChange={() => toggleInstallTool(tool.value)}
                                />
                                <span>
                                    <strong>{tool.label}</strong>
                                    <br />
                                    <small style={{ opacity: 0.75 }}>{tool.hint}</small>
                                </span>
                            </label>
                        ))}
                    </div>
                    <small className="field-help">
                        Downloads official SHA-256-verified builds into the agent work directory (no admin/root needed) on native
                        Windows &amp; Linux nodes, or pulls the matching images on Docker nodes. Automatically enables unlocked
                        capabilities when complete.
                    </small>
                </div>
            )}
            {values.kind === 'agent_upgrade' && (
                <Field
                    {...form.field('version')}
                    label="TARGET AGENT RELEASE"
                    placeholder="latest (or e.g. v0.20.0)"
                    help="Downloads the official GitHub Release binary, verifies its SHA-256 digest, swaps atomically, and restarts the agent automatically."
                />
            )}
            {values.kind === 'desktop_upgrade' && (
                <Field
                    {...form.field('desktop_version')}
                    label="TARGET XGPU DESKTOP RELEASE"
                    placeholder="latest (or e.g. v0.9.0)"
                    help="Downloads the official XGPU Desktop installer, verifies its SHA-256 digest, installs silently (/S on Windows), and relaunches XGPU Desktop with the agent running."
                />
            )}
            {values.kind === 'docker_image' && (
                <Field
                    {...form.field('image')}
                    label="DOCKER IMAGE"
                    placeholder="ghcr.io/tbs093a/xgpu-inference:4"
                    help="The agent pulls this image ahead of jobs."
                />
            )}
            {values.kind === 'verify_tools' && (
                <Field
                    {...form.field('tools')}
                    label="TOOLS TO VERIFY"
                    placeholder="blender, ffmpeg, python"
                    help="Comma-separated tool names resolved on the host."
                />
            )}
        </Form>
    );
}

function ServerProvisionsPanel({ serverId, refreshKey }) {
    const [items, setItems] = useState([]);

    useEffect(() => {
        let cancelled = false;
        let timerId = null;

        const poll = async () => {
            try {
                const rows = await servers.provisions(serverId);
                if (cancelled) return;
                const list = Array.isArray(rows) ? rows : [];
                setItems(list);
                if (list.some((row) => ACTIVE_PROVISION_STATUSES.has(row.status))) {
                    timerId = window.setTimeout(poll, 3000);
                }
            } catch {
                // Non-fatal: server details still render cleanly.
            }
        };

        poll();
        return () => {
            cancelled = true;
            if (timerId !== null) window.clearTimeout(timerId);
        };
    }, [serverId, refreshKey]);

    if (items.length === 0) return null;

    return (
        <div className="settings-section" data-testid="server-provisions">
            <h4>Runtime Provisioning</h4>
            <ul className="verification-rejections-list">
                {items.slice(0, 5).map((item) => (
                    <li key={item.id}>
                        <StatusText status={item.status} /> <strong>{item.kind}</strong>{' '}
                        <small>({formatAgo(item.created_at)})</small>
                        {item.error && <div className="error-message">{item.error}</div>}
                        {item.log_tail && <pre className="code-block">{item.log_tail}</pre>}
                    </li>
                ))}
            </ul>
        </div>
    );
}


const validateServer = validator({
    name: [rules.required],
    tasks_limit: [rules.required, (value) => (Number(value) >= 1 ? null : 'At least 1')],
});

/** Create (no `server`) or edit one node. */
function ServerForm({ server, catalog, onSaved }) {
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
    const [selectedCaps, setSelectedCaps] = useState(() => [...(server?.capabilities || [])]);
    const [capsTouched, setCapsTouched] = useState(false);
    const [resetToAgent, setResetToAgent] = useState(false);

    const handleCapsChange = (next) => {
        setSelectedCaps(next);
        setCapsTouched(true);
        setResetToAgent(false);
    };

    const handleResetCaps = () => {
        setSelectedCaps([...(server?.reported_capabilities || [])]);
        setCapsTouched(true);
        setResetToAgent(true);
    };

    const save = async () => {
        const body = {
            name: values.name.trim(),
            type: values.type,
            worker_type: values.type === 'AI' ? values.worker_type : null,
            description: values.description,
            is_shared: values.is_shared,
            tasks_limit: Number(values.tasks_limit),
        };
        if (server) {
            if (capsTouched) {
                body.capabilities = resetToAgent ? null : selectedCaps;
            }
            return onSaved(await servers.update(server.id, body));
        }
        if (capsTouched && selectedCaps.length > 0) {
            body.capabilities = selectedCaps;
        }
        return onSaved(await servers.create(body));
    };

    return (
        <Form title={server ? 'EDIT NODE' : 'REGISTER GPU NODE'} onSubmit={save} submitLabel={server ? 'SAVE' : 'REGISTER'} disabled={!form.isValid}>
            <Field {...form.field('name')} label="NAME" placeholder="rtx-01" />
            <Field {...form.field('type')} label="TYPE" type="select" options={optionsOf(SERVER_TYPES)} />
            {values.type === 'AI' && (
                <Field {...form.field('worker_type')} label="WORKER TYPE" type="select" options={optionsOf(WORKER_TYPES)} />
            )}
            <Field {...form.field('description')} label="DESCRIPTION" />
            <Field {...form.field('tasks_limit')} label="PARALLEL TASKS" type="number" min={1} step={1} help="Keep equal to XGPU_TASKS_LIMIT of the agent." />
            <Field {...form.field('is_shared')} type="checkbox" label="Shared (other users' jobs may run on it)" />
            <ServerCapabilitiesChecklist
                catalog={catalog}
                serverType={values.type}
                selected={selectedCaps}
                reported={server?.reported_capabilities}
                isOverride={server ? (capsTouched ? !resetToAgent : server.capabilities_override != null) : false}
                onChange={handleCapsChange}
                onResetToAgent={server ? handleResetCaps : null}
            />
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
    {
        label: 'Agent',
        value: (server) => formatAgent(server),
        render: (server) => (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                <span>{formatAgent(server)}</span>
                {server.update_available && server.latest_agent_version && (
                    <Badge tone="warning" title={`New xgpu-agent release ${server.latest_agent_version} available`}>
                        ↑ {server.latest_agent_version}
                    </Badge>
                )}
                {server.desktop_update_available && server.latest_desktop_version && (
                    <Badge tone="warning" title={`New XGPU Desktop release ${server.latest_desktop_version} available`}>
                        Desktop ↑ {server.latest_desktop_version}
                    </Badge>
                )}
            </span>
        ),
    },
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
    const [provisionTick, setProvisionTick] = useState(0);
    const [networksData, setNetworksData] = useState(null);
    const [networkBusy, setNetworkBusy] = useState(false);
    const [groupByNetwork, setGroupByNetwork] = useState(true);
    const [capabilityCatalog, setCapabilityCatalog] = useState([]);
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const owns = useCanManage();

    useEffect(() => {
        let cancelled = false;
        servers
            .capabilityCatalog()
            .then((rows) => {
                if (!cancelled && Array.isArray(rows)) setCapabilityCatalog(rows);
            })
            .catch(() => {
                // Falls back to built-in capability list in ServerCapabilitiesEditor.
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        let cancelled = false;
        const loadNetworks = async () => {
            try {
                const data = await servers.networks();
                if (!cancelled) setNetworksData(data);
            } catch {
                // Non-fatal: table view still works cleanly.
            }
        };
        loadNetworks();
        const timer = window.setInterval(loadNetworks, STATUS_POLL_MS);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, []);

    const serversById = new Map(list.items.map((item) => [item.id, item]));
    const canManageAll = (serverIds) =>
        Array.isArray(serverIds) &&
        serverIds.length > 0 &&
        serverIds.every((id) => {
            const srv = serversById.get(id);
            return srv ? owns(srv) : false;
        });
    const canManageAny = (serverIds) =>
        Array.isArray(serverIds) &&
        serverIds.some((id) => {
            const srv = serversById.get(id);
            return srv ? owns(srv) : false;
        });

    const reloadNetworks = async () => {
        try {
            setNetworksData(await servers.networks());
        } catch {
            // Non-fatal
        }
    };

    const handleSelectSubnet = run(async (serverIds, subnet) => {
        setNetworkBusy(true);
        try {
            const updated = await servers.setNetworkPreference(serverIds, subnet);
            setNetworksData(updated);
            list.refresh();
        } finally {
            setNetworkBusy(false);
        }
    });

    const handleRemoveNodeFromPool = run(async (poolId, serverId, poolName, serverName) => {
        if (!confirmed(`Remove "${serverName}" from Compute Pool "${poolName}"? It will become a standalone node.`)) return;
        setNetworkBusy(true);
        try {
            await pools.removeNode(poolId, serverId);
            await reloadNetworks();
            list.refresh();
        } finally {
            setNetworkBusy(false);
        }
    });

    const rotate = run(async (server) => {
        if (!confirmed(`Issue a new token for "${server.name}"? The running agent stops working until it gets the new one.`)) return;
        open('token', await servers.rotateToken(server.id));
    });

    const upgradeAgent = run(async (server) => {
        const target = server.latest_agent_version || 'latest';
        if (
            !confirmed(
                `Upgrade xgpu-agent on "${server.name}" to ${target}? The agent downloads the SHA-256-verified release and restarts automatically.`,
            )
        ) {
            return;
        }
        await servers.provision(server.id, { kind: 'agent_upgrade', version: target });
        setProvisionTick((n) => n + 1);
        select(server.id);
        return `Agent upgrade to ${target} dispatched to "${server.name}"`;
    });

    const upgradeDesktop = run(async (server) => {
        const target = server.latest_desktop_version || 'latest';
        if (
            !confirmed(
                `Upgrade XGPU Desktop on "${server.name}" to ${target}? The agent downloads the SHA-256-verified installer, installs silently, and relaunches XGPU Desktop automatically.`,
            )
        ) {
            return;
        }
        await servers.provision(server.id, { kind: 'desktop_upgrade', version: target });
        setProvisionTick((n) => n + 1);
        select(server.id);
        return `XGPU Desktop upgrade to ${target} dispatched to "${server.name}"`;
    });

    const actions = (server) => [
        { label: 'Telemetry', onClick: () => open('telemetry', server) },
        ...(owns(server)
            ? [
                  {
                      label: server.update_available
                          ? `Upgrade agent (${server.latest_agent_version || 'latest'})`
                          : `Upgrade / reinstall agent (${server.latest_agent_version || 'latest'})`,
                      icon: 'fa-arrow-up',
                      onClick: () => upgradeAgent(server),
                  },
                  ...(server.desktop_version || server.agent_runner === 'native'
                      ? [
                            {
                                label: server.desktop_update_available
                                    ? `Upgrade Desktop (${server.latest_desktop_version || 'latest'})`
                                    : `Upgrade XGPU Desktop (${server.latest_desktop_version || 'latest'})`,
                                icon: 'fa-desktop',
                                onClick: () => upgradeDesktop(server),
                            },
                        ]
                      : []),
                  { label: 'Capabilities', onClick: () => open('capabilities', server) },
                  { label: 'Provision', onClick: () => open('provision', server) },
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
                  reported_capabilities: polled.reported_capabilities,
                  capabilities_override: polled.capabilities_override,
                  agent_version: polled.agent_version,
                  agent_runner: polled.agent_runner,
                  latest_agent_version: polled.latest_agent_version,
                  update_available: polled.update_available,
                  desktop_version: polled.desktop_version,
                  latest_desktop_version: polled.latest_desktop_version,
                  desktop_update_available: polled.desktop_update_available,
                  address: polled.address,
                  public_ip: polled.public_ip,
                  network_interfaces: polled.network_interfaces,
                  preferred_subnet: polled.preferred_subnet,
                  pool_id: polled.pool_id,
                  pool_name: polled.pool_name,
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
                        [
                            'Agent',
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                <span>{formatAgent(liveServer)}</span>
                                {liveServer.update_available && liveServer.latest_agent_version && (
                                    <Badge tone="warning">Update available → {liveServer.latest_agent_version}</Badge>
                                )}
                                {owns(liveServer) && (
                                    <button
                                        type="button"
                                        className={liveServer.update_available ? 'xg-btn xg-btn--secondary' : 'xg-btn xg-btn--ghost'}
                                        style={{ padding: '0.12rem 0.5rem', fontSize: '0.75rem' }}
                                        onClick={() => upgradeAgent(liveServer)}
                                    >
                                        <i className="fas fa-arrow-up" aria-hidden="true" />{' '}
                                        {liveServer.update_available ? 'Upgrade agent' : 'Reinstall / upgrade'}
                                    </button>
                                )}
                            </span>,
                        ],
                        ...(liveServer.desktop_version || liveServer.agent_runner === 'native'
                            ? [
                                  [
                                      'XGPU Desktop',
                                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                          <span>
                                              {liveServer.desktop_version
                                                  ? liveServer.desktop_version.startsWith('v')
                                                      ? liveServer.desktop_version
                                                      : `v${liveServer.desktop_version}`
                                                  : 'unreported (<= v0.8.0)'}
                                          </span>
                                          {liveServer.desktop_update_available && liveServer.latest_desktop_version && (
                                              <Badge tone="warning">Update available → {liveServer.latest_desktop_version}</Badge>
                                          )}
                                          {owns(liveServer) && (
                                              <button
                                                  type="button"
                                                  className={
                                                      liveServer.desktop_update_available ? 'xg-btn xg-btn--secondary' : 'xg-btn xg-btn--ghost'
                                                  }
                                                  style={{ padding: '0.12rem 0.5rem', fontSize: '0.75rem' }}
                                                  onClick={() => upgradeDesktop(liveServer)}
                                              >
                                                  <i className="fas fa-desktop" aria-hidden="true" /> Upgrade Desktop
                                              </button>
                                          )}
                                      </span>,
                                  ],
                              ]
                            : []),
                        [
                            'Capabilities',
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                <span>{(liveServer.capabilities || []).join(', ') || '-'}</span>
                                <span className="gpu-live-badge is-idle" style={{ fontSize: '0.7rem' }}>
                                    {liveServer.capabilities_override != null ? 'override' : 'agent'}
                                </span>
                                {owns(liveServer) && (
                                    <button
                                        type="button"
                                        className="xg-btn xg-btn--ghost"
                                        style={{ padding: '0.1rem 0.45rem', fontSize: '0.75rem' }}
                                        onClick={() => open('capabilities', liveServer)}
                                    >
                                        Edit
                                    </button>
                                )}
                            </span>,
                        ],
                        [
                            'Compute pool',
                            liveServer.pool_name ? (
                                <button
                                    type="button"
                                    className="xg-btn xg-btn--ghost"
                                    style={{ padding: '0.1rem 0.45rem', fontSize: '0.8rem' }}
                                    onClick={() => openTab('pools', liveServer.pool_id)}
                                >
                                    {liveServer.pool_name}
                                </button>
                            ) : (
                                '-'
                            ),
                        ],
                        ['Site', liveServer.site],
                        ['Address', liveServer.address || '-'],
                        ['Public NAT IP', liveServer.public_ip || '-'],
                        ['Distributed subnet', liveServer.preferred_subnet || 'Auto (fastest shared)'],
                        ['Labels', liveServer.labels ? JSON.stringify(liveServer.labels) : '-'],
                        ['Parallel tasks', liveServer.tasks_limit],
                        ['Shared', liveServer.is_shared ? 'yes' : 'no'],
                        ['Reputation', formatReputation(liveServer)],
                    ]}
                />
                <ServerInterfacesTable interfaces={liveServer.network_interfaces} />
                <GpuLivePanel server={liveServer} onOpenJob={(jobId) => openTab('jobs', jobId)} />
                <ServerProvisionsPanel serverId={liveServer.id} refreshKey={provisionTick} />
                <VerificationRejectionsPanel server={liveServer} onOpenJob={(jobId) => openTab('jobs', jobId)} />
            </>
        );
    };

    return (
        <>
            {networksData?.fabrics?.length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.5rem' }}>
                    <button
                        type="button"
                        className="xg-btn xg-btn--ghost"
                        onClick={() => setGroupByNetwork((v) => !v)}
                    >
                        {groupByNetwork ? 'Hide Network Groups' : `Show Network Groups (${networksData.fabrics.length})`}
                    </button>
                </div>
            )}
            {groupByNetwork && (
                <ServerNetworksPanel
                    networksData={networksData}
                    serversById={serversById}
                    selectedId={selectedId}
                    onSelect={select}
                    onSelectSubnet={handleSelectSubnet}
                    onCreatePoolFromFabric={(fabric) => open('create_pool_fabric', fabric)}
                    onMergeIntoPool={(fabric) => open('merge_pool_fabric', fabric)}
                    onMergePools={(fabric, poolGroups) => open('merge_pools', { fabric, poolGroups })}
                    onRemoveNodeFromPool={handleRemoveNodeFromPool}
                    onOpenPool={(poolId) => openTab('pools', poolId)}
                    busy={networkBusy}
                    canManageAll={canManageAll}
                    canManageAny={canManageAny}
                />
            )}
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
                            catalog={capabilityCatalog}
                            onSaved={(server) => {
                                list.refresh();
                                open('token', server);
                            }}
                        />
                    )}
                    {modal.type === 'edit' && (
                        <ServerForm
                            server={modal.item}
                            catalog={capabilityCatalog}
                            onSaved={(server) => {
                                list.upserted(server);
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'capabilities' && (
                        <ServerCapabilitiesModal
                            server={modal.item}
                            catalog={capabilityCatalog}
                            onSaved={(server) => {
                                list.upserted(server);
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'token' && <TokenReveal server={modal.item} />}
                    {modal.type === 'share' && <ShareWithGroup kind="servers" objectId={modal.item.id} objectName={modal.item.name} />}
                    {modal.type === 'telemetry' && <HostTelemetryModal server={modal.item} />}
                    {modal.type === 'provision' && (
                        <ProvisionServerForm
                            server={modal.item}
                            onProvisioned={() => {
                                setProvisionTick((n) => n + 1);
                                select(modal.item.id);
                                close();
                            }}
                        />
                    )}
                    {modal.type === 'create_pool_fabric' && (
                        <CreatePoolFromFabricModal
                            fabric={modal.item}
                            serversById={serversById}
                            canManageServer={owns}
                            onCreated={(pool) => {
                                close();
                                list.refresh();
                                reloadNetworks();
                                openTab('pools', pool.id);
                            }}
                        />
                    )}
                    {modal.type === 'merge_pool_fabric' && (
                        <MergeFabricNodesModal
                            fabric={modal.item}
                            serversById={serversById}
                            canManageServer={owns}
                            onMerged={() => {
                                close();
                                list.refresh();
                                reloadNetworks();
                            }}
                        />
                    )}
                    {modal.type === 'merge_pools' && (
                        <MergePoolsModal
                            poolOptions={modal.item.poolGroups}
                            initialTargetId={modal.item.poolGroups[0]?.id}
                            initialSourceId={modal.item.poolGroups[1]?.id}
                            title={`MERGE COMPUTE POOLS IN ${modal.item.fabric.subnet}`}
                            onMerged={() => {
                                close();
                                list.refresh();
                                reloadNetworks();
                            }}
                        />
                    )}
                </Modal>
            )}
        </>
    );
};

export default ServersDashboard;
