// Compute pools: create / edit / delete, member nodes & detected network fabrics, pool merging, and access grants.
import React, { useState } from 'react';
import { POOL_ACCESS_POLICIES, POOL_WORKLOADS, pools, servers } from '../../../services';
import { useAsync } from '../../../hooks/useAsync';
import { useResource } from '../../../hooks/useResource';
import { resources } from '../../../redux/resources';
import { formatDate, formatGpu } from '../../../utils/format';
import { rules, validator } from '../../../utils/validation';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { FilterSelect, ResourceList } from '../../ResourceList';
import { Badge, DetailRows, Modal, StatusText, confirmed } from '../../ui';
import { AsyncTable } from '../../DataTable';
import { useDashboard, useSelection } from '../DashboardContext';
import { deleteAction, optionsOf, useActionRunner, useCanManage, useModal } from '../common';
import { AddNodesToPoolModal, MergePoolsModal } from './CreatePoolFromFabricModal';
import { formatInterfaceKind, formatLinkSpeed } from './ServerNetworksPanel';

const FABRIC_LABEL_KEYS = new Set(['fabric.subnet', 'fabric.location', 'fabric.auto_merge', 'fabric.pin_subnet']);

/** "gpu=a100, zone=eu" <-> { gpu: 'a100', zone: 'eu' } (excluding managed fabric.* keys shown as dedicated controls). */
const customLabelsToText = (labels) =>
    Object.entries(labels || {})
        .filter(([key]) => !FABRIC_LABEL_KEYS.has(key))
        .map(([key, value]) => `${key}=${value}`)
        .join(', ');

const allLabelsToText = (labels) =>
    Object.entries(labels || {})
        .map(([key, value]) => `${key}=${value}`)
        .join(', ');

const textToLabels = (text) =>
    Object.fromEntries(
        String(text || '')
            .split(',')
            .map((pair) => pair.split('=').map((part) => part.trim()))
            .filter(([key]) => key),
    );

const accessTone = (policy) => (policy === 'OPEN' ? 'success' : 'warning');
const isAutoMergeEnabled = (pool) => String(pool?.labels?.['fabric.auto_merge'] || '').toLowerCase() === 'true';

function summarizePoolNetwork(pool) {
    const fabrics = pool.fabrics || [];
    if (fabrics.length > 0) {
        return fabrics.map((f) => `${f.subnet} (${formatInterfaceKind(f.kind)})`).join(', ');
    }
    if (pool.labels?.['fabric.subnet']) {
        return pool.labels['fabric.subnet'];
    }
    return '-';
}

function PoolForm({ pool, onSaved }) {
    const existingLabels = pool?.labels || {};
    const inferredSubnet = existingLabels['fabric.subnet'] || pool?.fabrics?.[0]?.subnet || '';
    const inferredLocation = existingLabels['fabric.location'] || pool?.fabrics?.[0]?.location_key || '';

    const form = useForm(
        {
            name: pool?.name || '',
            description: pool?.description || '',
            workload_kind: pool?.workload_kind || 'general',
            region: pool?.region || 'default',
            access_policy: pool?.access_policy || 'OPEN',
            labels: customLabelsToText(existingLabels),
            fabric_subnet: inferredSubnet,
            fabric_location: inferredLocation,
            auto_merge: isAutoMergeEnabled(pool),
            pin_subnet: String(existingLabels['fabric.pin_subnet'] || '').toLowerCase() === 'true',
        },
        validator({ name: [rules.required, rules.slug], region: [rules.required] }),
    );

    const save = async () => {
        const { name, labels, fabric_subnet, fabric_location, auto_merge, pin_subnet, ...rest } = form.values;
        const mergedLabels = textToLabels(labels);
        const subnet = fabric_subnet.trim();
        const location = fabric_location.trim();
        if (subnet) mergedLabels['fabric.subnet'] = subnet;
        if (location) mergedLabels['fabric.location'] = location;
        if (auto_merge) {
            mergedLabels['fabric.auto_merge'] = 'true';
            if (pin_subnet) mergedLabels['fabric.pin_subnet'] = 'true';
        }
        const body = { ...rest, labels: mergedLabels };
        onSaved(pool ? await pools.update(pool.id, body) : await pools.create({ ...body, name: name.trim() }));
    };

    return (
        <Form title={pool ? `EDIT POOL: ${pool.name}` : 'NEW COMPUTE POOL'} onSubmit={save} submitLabel={pool ? 'SAVE' : 'CREATE'} disabled={!form.isValid}>
            {!pool && <Field {...form.field('name')} label="NAME" placeholder="eu-render" help="Lower-case slug, fixed once created." />}
            <Field {...form.field('description')} label="DESCRIPTION" />
            <Field {...form.field('workload_kind')} label="WORKLOAD" type="select" options={optionsOf(POOL_WORKLOADS)} />
            <Field {...form.field('region')} label="REGION / SITE" />
            <Field
                {...form.field('access_policy')}
                label="ACCESS POLICY"
                type="select"
                options={optionsOf(POOL_ACCESS_POLICIES)}
                help="OPEN: every user may target it. RESTRICTED: only the users and roles granted below."
            />
            <Field {...form.field('labels')} label="CUSTOM LABELS" placeholder="gpu=a100, zone=eu-1" help="key=value pairs, comma separated." />

            <div
                style={{
                    border: '1px solid rgba(128,128,128,0.25)',
                    borderRadius: '8px',
                    padding: '0.75rem',
                    marginTop: '0.6rem',
                    marginBottom: '0.75rem',
                }}
            >
                <div style={{ fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.45rem' }}>
                    Network Fabric &amp; Auto-Merge
                </div>
                <Field
                    {...form.field('fabric_subnet')}
                    label="FABRIC SUBNET (CIDR, OPTIONAL)"
                    placeholder="192.168.18.0/24"
                    help="Subnet matched for automatic node merging and distributed fabric pinning."
                />
                <Field
                    {...form.field('fabric_location')}
                    label="FABRIC LOCATION / NAT KEY (OPTIONAL)"
                    placeholder="nat:31.130.98.38 or site:lab-1"
                    help="Prevents identical private LAN subnets (e.g. 192.168.18.0/24) at different sites from colliding."
                />
                <Field
                    {...form.field('auto_merge')}
                    type="checkbox"
                    label="Auto-merge future unassigned nodes joining this network fabric"
                />
                {form.values.auto_merge && (
                    <Field
                        {...form.field('pin_subnet')}
                        type="checkbox"
                        label="Pin fabric subnet as preferred distributed interconnect on auto-merged nodes"
                    />
                )}
            </div>
        </Form>
    );
}

function GrantForm({ pool, onGranted }) {
    const form = useForm(
        { user_id: '', allow_submit: true },
        validator({ user_id: [rules.required, rules.integer] }),
    );
    const grant = async () => {
        onGranted(await pools.grant(pool.id, { user_id: Number(form.values.user_id), allow_submit: form.values.allow_submit }));
        form.reset();
        return 'Access granted';
    };
    return (
        <Form onSubmit={grant} submitLabel="GRANT" disabled={!form.isValid} className="inline-form">
            <Field {...form.field('user_id')} label="USER ID" type="number" min={1} />
            <Field {...form.field('allow_submit')} type="checkbox" label="May submit jobs to the pool" />
        </Form>
    );
}

const ACCESS_COLUMNS = [
    { label: 'Who', render: (entry) => (entry.user_id != null ? `user #${entry.user_id}` : `role ${entry.role}`) },
    { label: 'Submit', render: (entry) => (entry.allow_submit ? 'yes' : 'no') },
    { label: 'Since', render: (entry) => formatDate(entry.created_at) },
];

function PoolAccess({ pool, canManage }) {
    const access = useAsync(() => pools.access(pool.id), [pool.id]);
    const revoke = async (entry) => {
        if (!confirmed('Revoke this access?')) return;
        await pools.revoke(pool.id, entry.id);
        access.setData((list) => list.filter((item) => item.id !== entry.id));
    };
    return (
        <div className="settings-section">
            <h4>Access Control ({access.data?.length ?? '…'})</h4>
            <AsyncTable
                state={access}
                columns={ACCESS_COLUMNS}
                actions={canManage ? () => [{ label: 'Revoke', className: 'delete-button', onClick: revoke }] : undefined}
                empty={{
                    icon: 'fa-user-lock',
                    title: 'No explicit grants.',
                    text: pool.access_policy === 'OPEN' ? 'The pool is open to everyone.' : 'Only the owner and admins can use it.',
                }}
            />
            {canManage && <GrantForm pool={pool} onGranted={(entry) => access.setData((list) => [...(list || []), entry])} />}
        </div>
    );
}

function PoolNetworkPanel({ pool, canManage, onPinSubnet, busy }) {
    const fabrics = pool.fabrics || [];
    const configuredSubnet = pool.labels?.['fabric.subnet'];
    const configuredLoc = pool.labels?.['fabric.location'];
    const autoMerge = isAutoMergeEnabled(pool);

    return (
        <div className="settings-section" data-testid="pool-network-panel">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h4 style={{ margin: '0 0 0.5rem 0' }}>Network &amp; Distributed Fabrics ({fabrics.length})</h4>
                {autoMerge && (
                    <span className="gpu-live-badge is-idle" style={{ fontSize: '0.72rem' }}>
                        Auto-merge active ({configuredSubnet || 'subnet not set'})
                    </span>
                )}
            </div>
            {fabrics.length === 0 ? (
                <p className="xg-help" style={{ margin: 0 }}>
                    {configuredSubnet
                        ? `Configured for fabric ${configuredSubnet}${configuredLoc ? ` (${configuredLoc})` : ''}, but no member nodes have reported NICs yet.`
                        : 'No detected network fabrics yet. Add online nodes to inspect their shared subnets and link speeds.'}
                </p>
            ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.65rem' }}>
                    {fabrics.map((fab) => (
                        <div key={fab.id} className="xg-card" style={{ padding: '0.7rem 0.85rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                                <strong>{fab.subnet}</strong>
                                <span className="xg-badge xg-badge--plain" style={{ fontSize: '0.75rem' }}>
                                    {formatInterfaceKind(fab.kind)} · {formatLinkSpeed(fab.min_speed_mbps)}
                                </span>
                            </div>
                            <div className="xg-help" style={{ marginTop: '0.25rem', fontSize: '0.82rem' }}>
                                Site: <code>{fab.site}</code>
                                {fab.nat_public_ip ? (
                                    <>
                                        {' '}
                                        · NAT: <code>{fab.nat_public_ip}</code>
                                    </>
                                ) : null}{' '}
                                · {fab.online_count}/{fab.total_count} online
                            </div>
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '0.4rem',
                                    marginTop: '0.45rem',
                                    flexWrap: 'wrap',
                                }}
                            >
                                {fab.distributed_ready ? (
                                    <span className="gpu-live-badge is-idle" style={{ fontSize: '0.72rem' }}>
                                        Distributed ready ({fab.preference_mode})
                                    </span>
                                ) : (
                                    <span className="xg-help" style={{ fontSize: '0.75rem' }}>
                                        Needs ≥2 online nodes for distributed jobs
                                    </span>
                                )}
                                {canManage && fab.server_ids?.length > 0 && (
                                    <button
                                        type="button"
                                        className="xg-btn xg-btn--ghost"
                                        style={{ fontSize: '0.74rem', padding: '0.16rem 0.45rem' }}
                                        disabled={busy}
                                        onClick={() => onPinSubnet(fab.server_ids, fab.subnet)}
                                    >
                                        Pin subnet
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function PoolMembersPanel({ pool, canManage, onOpenServer, onAddNodes, onRemoveNode, busy }) {
    const nodes = pool.nodes || [];
    return (
        <div className="settings-section" data-testid="pool-members-panel">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                <h4 style={{ margin: 0 }}>Member GPU Nodes ({nodes.length})</h4>
                {canManage && (
                    <button type="button" className="xg-btn xg-btn--ghost" style={{ fontSize: '0.8rem' }} onClick={onAddNodes}>
                        + Add nodes
                    </button>
                )}
            </div>
            {nodes.length === 0 ? (
                <p className="xg-help" style={{ margin: 0 }}>
                    No GPU nodes assigned yet. Click <strong>+ Add nodes</strong> or assign from the GPU Nodes network view.
                </p>
            ) : (
                <table className="xg-table" style={{ width: '100%', fontSize: '0.86rem' }}>
                    <thead>
                        <tr>
                            <th>Node</th>
                            <th>Status</th>
                            <th>GPU</th>
                            <th>Network / IP</th>
                            <th>Preferred Subnet</th>
                            {canManage && <th style={{ textAlign: 'right' }}>Action</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {nodes.map((node) => {
                            const primaryNic = (node.network_interfaces || []).find((n) => n.kind !== 'virtual');
                            return (
                                <tr key={node.id}>
                                    <td>
                                        <button
                                            type="button"
                                            className="xg-btn xg-btn--ghost"
                                            style={{ padding: '0.1rem 0.35rem', fontWeight: 600 }}
                                            onClick={() => onOpenServer(node.id)}
                                        >
                                            {node.name}
                                        </button>
                                    </td>
                                    <td>
                                        <StatusText status={node.status} />
                                    </td>
                                    <td>{formatGpu(node.gpu)}</td>
                                    <td>
                                        {primaryNic ? (
                                            <>
                                                <code>{primaryNic.ip}</code>{' '}
                                                <small className="xg-help">
                                                    ({primaryNic.subnet}, {formatLinkSpeed(primaryNic.speed_mbps)})
                                                </small>
                                            </>
                                        ) : (
                                            <code>{node.address || '-'}</code>
                                        )}
                                    </td>
                                    <td>{node.preferred_subnet ? <code>{node.preferred_subnet}</code> : 'Auto'}</td>
                                    {canManage && (
                                        <td style={{ textAlign: 'right' }}>
                                            <button
                                                type="button"
                                                className="xg-btn xg-btn--ghost"
                                                style={{ fontSize: '0.76rem', padding: '0.15rem 0.45rem' }}
                                                disabled={busy}
                                                onClick={() => onRemoveNode(node)}
                                            >
                                                Remove
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            )}
        </div>
    );
}

const columns = [
    { label: 'Name', value: (pool) => pool.name },
    { label: 'Workload', value: (pool) => pool.workload_kind },
    { label: 'Region', value: (pool) => pool.region },
    { label: 'Nodes', value: (pool) => (pool.server_ids || []).length },
    { label: 'Network', value: (pool) => summarizePoolNetwork(pool) },
    {
        label: 'Auto-merge',
        value: (pool) => (isAutoMergeEnabled(pool) ? 'on' : 'off'),
        render: (pool) =>
            isAutoMergeEnabled(pool) ? (
                <span className="gpu-live-badge is-idle" style={{ fontSize: '0.72rem' }}>
                    on
                </span>
            ) : (
                <span className="xg-help">off</span>
            ),
    },
    {
        label: 'Access',
        value: (pool) => pool.access_policy,
        render: (pool) => <Badge tone={accessTone(pool.access_policy)}>{pool.access_policy}</Badge>,
    },
];

const PoolsDashboard = () => {
    const [selectedId, select] = useSelection();
    const { open: openTab } = useDashboard();
    const list = useResource(resources.pools, { selectedId });
    const serversResource = useResource(resources.servers);
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const [busy, setBusy] = useState(false);
    const owns = useCanManage('owner_id');
    const ownsServer = useCanManage();

    const manageablePools = list.items.filter((p) => owns(p));

    const handleRemoveNode = run(async (pool, node) => {
        if (!confirmed(`Remove "${node.name}" from pool "${pool.name}"? The node will become standalone.`)) return;
        setBusy(true);
        try {
            const updated = await pools.removeNode(pool.id, node.id);
            list.upserted(updated);
            serversResource.refresh();
        } finally {
            setBusy(false);
        }
    });

    const handlePinSubnet = run(async (serverIds, subnet) => {
        setBusy(true);
        try {
            await servers.setNetworkPreference(serverIds, subnet);
            list.refresh();
            serversResource.refresh();
        } finally {
            setBusy(false);
        }
    });

    const actions = (pool) =>
        owns(pool)
            ? [
                  { label: 'Add nodes', onClick: () => open('add_nodes', pool) },
                  ...(manageablePools.length >= 2 ? [{ label: 'Merge', onClick: () => open('merge', pool) }] : []),
                  { label: 'Edit', onClick: () => open('edit', pool) },
                  { label: 'Delete', className: 'delete-button', onClick: run(deleteAction(list, { label: 'Pool', selectedId, select })) },
              ]
            : [];

    const renderDetails = (pool) => {
        const canManage = owns(pool);
        return (
            <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        Pool {pool.name} <Badge tone={accessTone(pool.access_policy)}>{pool.access_policy}</Badge>
                        {isAutoMergeEnabled(pool) && (
                            <span className="gpu-live-badge is-idle" style={{ fontSize: '0.72rem' }}>
                                auto-merge
                            </span>
                        )}
                    </h3>
                    {canManage && (
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <button type="button" className="xg-btn xg-btn--ghost" onClick={() => open('add_nodes', pool)}>
                                + Add nodes
                            </button>
                            {manageablePools.length >= 2 && (
                                <button type="button" className="xg-btn xg-btn--ghost" onClick={() => open('merge', pool)}>
                                    Merge pools
                                </button>
                            )}
                            <button type="button" className="xg-btn xg-btn--ghost" onClick={() => open('edit', pool)}>
                                Edit pool
                            </button>
                        </div>
                    )}
                </div>
                <DetailRows
                    rows={[
                        ['ID', pool.id],
                        ['Description', pool.description || '-'],
                        ['Workload', pool.workload_kind],
                        ['Region / Site', pool.region],
                        ['Assigned nodes', (pool.server_ids || []).length],
                        ['Network fabric', summarizePoolNetwork(pool)],
                        ['Auto-merge', isAutoMergeEnabled(pool) ? `Enabled (${pool.labels?.['fabric.subnet'] || 'auto'})` : 'Disabled'],
                        ['Labels', allLabelsToText(pool.labels) || '-'],
                        ['Taints', pool.taints?.length ? JSON.stringify(pool.taints) : '-'],
                        ['Owner', pool.owner_id != null ? `user #${pool.owner_id}` : 'platform'],
                        ['Created', formatDate(pool.created_at)],
                    ]}
                />
                <PoolNetworkPanel pool={pool} canManage={canManage} onPinSubnet={handlePinSubnet} busy={busy} />
                <PoolMembersPanel
                    pool={pool}
                    canManage={canManage}
                    onOpenServer={(serverId) => openTab('servers', serverId)}
                    onAddNodes={() => open('add_nodes', pool)}
                    onRemoveNode={(node) => handleRemoveNode(pool, node)}
                    busy={busy}
                />
                <PoolAccess key={pool.id} pool={pool} canManage={canManage} />
            </>
        );
    };

    return (
        <>
            <ResourceList
                title="Compute Pools"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                toolbar={<FilterSelect resource={list} name="workload_kind" options={POOL_WORKLOADS} allLabel="All workloads" label="Filter by workload" />}
                renderDetails={renderDetails}
                onCreate={() => open('create')}
                createLabel="New Pool"
                emptyText="No compute pools yet."
                emptyIcon="fa-layer-group"
                emptyHint="Group nodes by network fabric, workload and region, then target the pool from jobs."
            />
            {modal && (
                <Modal onClose={close} label="Compute pool">
                    {(modal.type === 'create' || modal.type === 'edit') && (
                        <PoolForm
                            pool={modal.item}
                            onSaved={(pool) => {
                                close();
                                if (modal.item) list.upserted(pool);
                                else {
                                    list.refresh();
                                    select(pool.id);
                                }
                            }}
                        />
                    )}
                    {modal.type === 'add_nodes' && (
                        <AddNodesToPoolModal
                            pool={modal.item}
                            allServers={serversResource.items}
                            canManageServer={ownsServer}
                            onAdded={(updated) => {
                                close();
                                list.upserted(updated);
                                serversResource.refresh();
                            }}
                        />
                    )}
                    {modal.type === 'merge' && (
                        <MergePoolsModal
                            poolOptions={manageablePools}
                            initialTargetId={modal.item.id}
                            onMerged={(updated) => {
                                close();
                                list.refresh();
                                serversResource.refresh();
                                select(updated.id);
                            }}
                        />
                    )}
                </Modal>
            )}
        </>
    );
};

export default PoolsDashboard;
