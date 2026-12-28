import React, { useMemo, useState } from 'react';
import { POOL_ACCESS_POLICIES, POOL_WORKLOADS, pools } from '../../../services';
import { rules, validator } from '../../../utils/validation';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { optionsOf } from '../common';
import { formatInterfaceKind, formatLinkSpeed } from './ServerNetworksPanel';

function slugifyPoolName(fabric) {
    const prefix = fabric.site && fabric.site !== 'default' ? fabric.site : 'fabric';
    const subnetBase = String(fabric.subnet || 'lan').split('/')[0];
    const raw = `${prefix}-${subnetBase}`
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^[^a-z0-9]+/, '')
        .replace(/-+/g, '-')
        .slice(0, 64);
    return raw || 'fabric-pool';
}

function defaultFabricLabels(fabric) {
    const pairs = [];
    if (fabric.subnet) pairs.push(`fabric.subnet=${fabric.subnet}`);
    if (fabric.location_key) pairs.push(`fabric.location=${fabric.location_key}`);
    if (fabric.kind) pairs.push(`fabric.kind=${fabric.kind}`);
    if (fabric.nat_public_ip) pairs.push(`fabric.nat=${fabric.nat_public_ip}`);
    return pairs.join(', ');
}

function parseLabels(text) {
    return Object.fromEntries(
        String(text || '')
            .split(',')
            .map((pair) => pair.split('=').map((part) => part.trim()))
            .filter(([key]) => key),
    );
}

const validatePool = validator({
    name: [rules.required, rules.slug],
    region: [rules.required],
});

function FabricNodesChecklist({ members, serversById, canManageServer, selectedIds, onToggle, targetPoolName }) {
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.35rem' }}>
            {members.map((member) => {
                const srv = serversById.get(member.server_id);
                const editable = srv ? canManageServer(srv) : false;
                const existingPool = srv?.pool_name || member.pool_name;
                const alreadyInTarget = Boolean(targetPoolName && existingPool === targetPoolName);
                const checked = selectedIds.includes(member.server_id);
                return (
                    <label
                        key={member.server_id}
                        style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '0.5rem',
                            cursor: editable && !alreadyInTarget ? 'pointer' : 'not-allowed',
                            opacity: editable && !alreadyInTarget ? 1 : 0.55,
                            fontWeight: 'normal',
                        }}
                    >
                        <input
                            type="checkbox"
                            disabled={!editable || alreadyInTarget}
                            checked={checked}
                            onChange={() => onToggle(member.server_id)}
                        />
                        <span>
                            <strong>{member.server_name}</strong>{' '}
                            <code>{member.ip}</code> ({member.interface}, {formatLinkSpeed(member.speed_mbps)})
                            {alreadyInTarget && (
                                <>
                                    <br />
                                    <small style={{ opacity: 0.8 }}>
                                        Already in pool <code>{targetPoolName}</code>
                                    </small>
                                </>
                            )}
                            {existingPool && !alreadyInTarget && (
                                <>
                                    <br />
                                    <small style={{ opacity: 0.8 }}>
                                        Currently in pool <code>{existingPool}</code> (will be moved)
                                    </small>
                                </>
                            )}
                            {!editable && (
                                <>
                                    <br />
                                    <small style={{ opacity: 0.75 }}>Read-only node (cannot reassign)</small>
                                </>
                            )}
                        </span>
                    </label>
                );
            })}
        </div>
    );
}

export function CreatePoolFromFabricModal({ fabric, serversById, canManageServer, onCreated }) {
    const manageableMembers = useMemo(
        () =>
            (fabric.members || []).filter((member) => {
                const srv = serversById.get(member.server_id);
                return srv ? canManageServer(srv) : false;
            }),
        [fabric, serversById, canManageServer],
    );

    const [selectedIds, setSelectedIds] = useState(() => manageableMembers.map((m) => m.server_id));
    const [pinSubnet, setPinSubnet] = useState(() => Boolean(fabric.distributed_ready));
    const [autoMerge, setAutoMerge] = useState(true);

    const defaultDesc = [
        `Fabric ${fabric.subnet} (${formatInterfaceKind(fabric.kind)}`,
        fabric.min_speed_mbps ? `, ${formatLinkSpeed(fabric.min_speed_mbps)}` : '',
        ')',
        fabric.nat_public_ip ? ` · NAT ${fabric.nat_public_ip}` : '',
    ].join('');

    const form = useForm(
        {
            name: slugifyPoolName(fabric),
            description: defaultDesc,
            workload_kind: fabric.distributed_ready ? 'training' : 'general',
            region: fabric.site || 'default',
            access_policy: 'OPEN',
            labels: defaultFabricLabels(fabric),
        },
        validatePool,
    );

    const toggleServer = (id) => {
        setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
    };

    const submit = async () => {
        const { name, labels, ...rest } = form.values;
        const parsedLabels = parseLabels(labels);
        if (autoMerge) {
            if (fabric.subnet) parsedLabels['fabric.subnet'] = fabric.subnet;
            if (fabric.location_key) parsedLabels['fabric.location'] = fabric.location_key;
            parsedLabels['fabric.auto_merge'] = 'true';
            if (pinSubnet) parsedLabels['fabric.pin_subnet'] = 'true';
        }
        const payload = {
            ...rest,
            name: name.trim(),
            labels: parsedLabels,
            server_ids: selectedIds,
        };
        if (pinSubnet && fabric.subnet) {
            payload.preferred_subnet = fabric.subnet;
        }
        onCreated(await pools.create(payload));
    };

    const disabled = !form.isValid || selectedIds.length === 0;

    return (
        <Form
            title={`CREATE COMPUTE POOL FROM ${fabric.subnet}`}
            onSubmit={submit}
            submitLabel="CREATE POOL & ASSIGN NODES"
            disabled={disabled}
        >
            <Field
                {...form.field('name')}
                label="POOL NAME"
                placeholder="home-lan-192-168-18"
                help="Lower-case slug used to target this cluster in jobs & serving endpoints."
            />
            <Field {...form.field('description')} label="DESCRIPTION" />
            <Field {...form.field('workload_kind')} label="WORKLOAD SPECIALIZATION" type="select" options={optionsOf(POOL_WORKLOADS)} />
            <Field {...form.field('region')} label="REGION / SITE" />
            <Field
                {...form.field('access_policy')}
                label="ACCESS POLICY"
                type="select"
                options={optionsOf(POOL_ACCESS_POLICIES)}
                help="OPEN: all users with node access may submit. RESTRICTED: only owner, admins, and explicit grants."
            />
            <Field {...form.field('labels')} label="LABELS" help="key=value pairs, comma separated (usable via node_selector)." />

            <div className="form-group">
                <label>NODES TO ASSIGN ({selectedIds.length}/{manageableMembers.length})</label>
                <FabricNodesChecklist
                    members={fabric.members || []}
                    serversById={serversById}
                    canManageServer={canManageServer}
                    selectedIds={selectedIds}
                    onToggle={toggleServer}
                />
            </div>

            <div className="form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 'normal' }}>
                    <input type="checkbox" checked={pinSubnet} onChange={(e) => setPinSubnet(e.target.checked)} />
                    <span>
                        Pin <code>{fabric.subnet}</code> as preferred distributed subnet on assigned nodes
                    </span>
                </label>
            </div>

            <div className="form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 'normal' }}>
                    <input type="checkbox" checked={autoMerge} onChange={(e) => setAutoMerge(e.target.checked)} />
                    <span>
                        Auto-merge future unassigned nodes joining this network fabric (same subnet &amp; NAT/site)
                    </span>
                </label>
            </div>
        </Form>
    );
}

export function MergeFabricNodesModal({ fabric, serversById, canManageServer, onMerged }) {
    const existingPools = fabric.pools || [];
    const [targetPoolId, setTargetPoolId] = useState(() => (existingPools[0] ? String(existingPools[0].id) : ''));
    const targetPool = existingPools.find((p) => String(p.id) === String(targetPoolId)) || existingPools[0];

    const defaultSelectableIds = useMemo(
        () =>
            (fabric.members || [])
                .filter((member) => {
                    const srv = serversById.get(member.server_id);
                    if (!srv || !canManageServer(srv)) return false;
                    const existingPool = srv.pool_name || member.pool_name;
                    return !existingPool;
                })
                .map((m) => m.server_id),
        [fabric, serversById, canManageServer],
    );

    const [selectedIds, setSelectedIds] = useState(defaultSelectableIds);
    const [pinSubnet, setPinSubnet] = useState(() => Boolean(fabric.distributed_ready));

    const toggleServer = (id) => {
        setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
    };

    const submit = async () => {
        if (!targetPool) return;
        const payload = { server_ids: selectedIds };
        if (pinSubnet && fabric.subnet) {
            payload.preferred_subnet = fabric.subnet;
        }
        onMerged(await pools.assignNodes(targetPool.id, payload));
    };

    return (
        <Form
            title={`MERGE NODES INTO EXISTING POOL (${fabric.subnet})`}
            onSubmit={submit}
            submitLabel={`MERGE ${selectedIds.length} NODE${selectedIds.length === 1 ? '' : 'S'}`}
            disabled={!targetPool || selectedIds.length === 0}
        >
            {existingPools.length > 1 ? (
                <div className="form-group">
                    <label htmlFor="merge-target-pool">TARGET COMPUTE POOL</label>
                    <select
                        id="merge-target-pool"
                        className="xg-input"
                        value={targetPoolId}
                        onChange={(e) => setTargetPoolId(e.target.value)}
                    >
                        {existingPools.map((p) => (
                            <option key={p.id} value={String(p.id)}>
                                {p.name} ({p.member_count} node{p.member_count === 1 ? '' : 's'})
                            </option>
                        ))}
                    </select>
                </div>
            ) : (
                <p className="xg-help" style={{ marginTop: 0 }}>
                    Target Compute Pool: <strong>{targetPool?.name}</strong> ({targetPool?.member_count || 0} existing member
                    {targetPool?.member_count === 1 ? '' : 's'}).
                </p>
            )}

            <div className="form-group">
                <label>NODES IN {fabric.subnet}</label>
                <FabricNodesChecklist
                    members={fabric.members || []}
                    serversById={serversById}
                    canManageServer={canManageServer}
                    selectedIds={selectedIds}
                    onToggle={toggleServer}
                    targetPoolName={targetPool?.name}
                />
            </div>

            <div className="form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 'normal' }}>
                    <input type="checkbox" checked={pinSubnet} onChange={(e) => setPinSubnet(e.target.checked)} />
                    <span>
                        Pin <code>{fabric.subnet}</code> as preferred distributed subnet on merged nodes
                    </span>
                </label>
            </div>
        </Form>
    );
}
