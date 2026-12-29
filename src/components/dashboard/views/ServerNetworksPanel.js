import React from 'react';
import { formatGpu } from '../../../utils/format';
import { StatusText } from '../../ui';

const KIND_LABELS = {
    infiniband: 'InfiniBand / RDMA',
    ethernet: 'Ethernet',
    wifi: 'Wi-Fi',
    overlay: 'Overlay / VPN',
    virtual: 'Virtual',
};

export function formatLinkSpeed(mbps) {
    if (!mbps || mbps <= 0) return 'speed n/a';
    if (mbps >= 1000) {
        const gbps = mbps / 1000;
        return `${Number.isInteger(gbps) ? gbps : gbps.toFixed(1)} Gbps`;
    }
    return `${mbps} Mbps`;
}

export function formatInterfaceKind(kind) {
    return KIND_LABELS[kind] || kind || 'Ethernet';
}

function FabricSelectorBar({ location, busy, canManage, onSelectSubnet }) {
    const label = location.nat_public_ip
        ? `${location.site !== 'default' ? `${location.site} · ` : ''}NAT ${location.nat_public_ip}`
        : location.site;
    return (
        <div
            className="xg-card"
            style={{
                padding: '0.75rem 1rem',
                marginBottom: '0.75rem',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
            }}
            data-testid="network-fabric-selector"
        >
            <div>
                <strong>Multiple shared networks detected</strong>{' '}
                <span className="xg-help">({label})</span>
                <div className="xg-help" style={{ marginTop: '0.2rem' }}>
                    Choose which interconnect distributed workloads (PP/TP serving, PyTorch DDP, DiLoCo) should use.
                </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <label className="xg-help" htmlFor={`fabric-select-${location.location_key}`}>
                    Distributed fabric:
                </label>
                <select
                    id={`fabric-select-${location.location_key}`}
                    className="xg-input"
                    style={{ width: 'auto', minWidth: '16rem' }}
                    value={location.preference_mode === 'manual' ? location.active_subnet || '' : ''}
                    disabled={busy || !canManage}
                    onChange={(e) => onSelectSubnet(location.server_ids, e.target.value || null)}
                >
                    <option value="">
                        Auto — max bandwidth ({location.fastest_subnet || 'best'})
                    </option>
                    {location.shared_subnets.map((item) => (
                        <option key={item.subnet} value={item.subnet}>
                            {item.subnet} · {formatInterfaceKind(item.kind)} · {formatLinkSpeed(item.min_speed_mbps)} ({item.online_count} online)
                        </option>
                    ))}
                </select>
            </div>
        </div>
    );
}

function FabricMemberRow({ member, full, active, onSelect, canRemove, onRemove, busy }) {
    return (
        <div
            style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.45rem',
                padding: '0.42rem 0.6rem',
                borderRadius: '6px',
                border: active ? '1px solid var(--accent, #4f8cff)' : '1px solid rgba(128,128,128,0.22)',
                background: active ? 'rgba(79,140,255,0.12)' : 'transparent',
            }}
        >
            <button
                type="button"
                onClick={() => onSelect(member.server_id)}
                style={{
                    flex: 1,
                    minWidth: 0,
                    textAlign: 'left',
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    color: 'inherit',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <strong>{member.server_name}</strong>
                    <StatusText status={full?.status || member.status} />
                </div>
                <div className="xg-help" style={{ fontSize: '0.8rem' }}>
                    <code>{member.ip}</code> ({member.interface}, {formatLinkSpeed(member.speed_mbps)})
                    {full?.gpu ? ` · ${formatGpu(full.gpu)}` : ''}
                </div>
            </button>
            {canRemove && onRemove && (
                <button
                    type="button"
                    className="xg-btn xg-btn--ghost"
                    style={{ fontSize: '0.72rem', padding: '0.18rem 0.45rem', flexShrink: 0 }}
                    disabled={busy}
                    title={`Remove ${member.server_name} from pool`}
                    onClick={(e) => {
                        e.stopPropagation();
                        onRemove();
                    }}
                >
                    Remove
                </button>
            )}
        </div>
    );
}

/** Displays detected network fabrics (subnet + NAT/site locality) with members grouped by Compute Pool vs standalone. */
export function ServerNetworksPanel({
    networksData,
    serversById,
    selectedId,
    onSelect,
    onSelectSubnet,
    onCreatePoolFromFabric,
    onMergeIntoPool,
    onMergePools,
    onRemoveNodeFromPool,
    onOpenPool,
    busy,
    canManageAll,
    canManageAny,
}) {
    if (!networksData) return null;
    const fabrics = networksData.fabrics || [];
    const locations = networksData.locations || [];
    const unassignedGlobalIds = networksData.unassigned_server_ids || [];

    if (fabrics.length === 0) return null;

    const multiLocations = locations.filter((loc) => loc.has_multiple_shared_networks);
    const locationMap = new Map(locations.map((loc) => [loc.location_key, loc]));

    return (
        <section style={{ marginBottom: '1.25rem' }} data-testid="server-networks-panel">
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '0.6rem',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                }}
            >
                <h3 style={{ margin: 0 }}>Detected Networks &amp; Distributed Fabrics ({fabrics.length})</h3>
                <span className="xg-help">
                    Nodes sharing a subnet &amp; NAT/site are grouped into Compute Pools and standalone nodes automatically.
                </span>
            </div>

            {multiLocations.map((loc) => (
                <FabricSelectorBar
                    key={loc.location_key}
                    location={loc}
                    busy={busy}
                    canManage={canManageAll(loc.server_ids)}
                    onSelectSubnet={onSelectSubnet}
                />
            ))}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '0.75rem' }}>
                {fabrics.map((fabric) => {
                    const loc = locationMap.get(fabric.location_key);
                    const canSwitch =
                        Boolean(loc?.has_multiple_shared_networks) &&
                        fabric.distributed_ready &&
                        !fabric.is_active_for_distributed &&
                        canManageAll(loc.server_ids);

                    // Group members cleanly by live Compute Pool membership vs standalone (unassigned)
                    const poolsById = new Map();
                    const standaloneMembers = [];
                    for (const fp of fabric.pools || []) {
                        poolsById.set(fp.id, { ...fp, members: [] });
                    }
                    for (const member of fabric.members || []) {
                        const full = serversById.get(member.server_id);
                        const pid = full?.pool_id ?? member.pool_id ?? null;
                        const pname = full?.pool_name ?? member.pool_name ?? null;
                        if (pid != null && pname) {
                            if (!poolsById.has(pid)) {
                                poolsById.set(pid, {
                                    id: pid,
                                    name: pname,
                                    member_count: 0,
                                    auto_merge: Boolean(member.pool_auto_merge),
                                    members: [],
                                });
                            }
                            poolsById.get(pid).members.push(member);
                        } else {
                            standaloneMembers.push(member);
                        }
                    }
                    const poolGroups = Array.from(poolsById.values()).filter((g) => g.members.length > 0);
                    const standaloneIds = standaloneMembers.map((m) => m.server_id);
                    const hasStandalone = standaloneIds.length > 0;
                    const canManageStandalone =
                        hasStandalone && (canManageAny ? canManageAny(standaloneIds) : canManageAll(standaloneIds));
                    const canCreatePool = Boolean(onCreatePoolFromFabric) && canManageStandalone;
                    const canMergeStandalone =
                        Boolean(onMergeIntoPool) && poolGroups.length > 0 && canManageStandalone;
                    const canMergePools =
                        Boolean(onMergePools) &&
                        poolGroups.length >= 2 &&
                        (canManageAny ? canManageAny(fabric.server_ids) : canManageAll(fabric.server_ids));

                    return (
                        <article key={fabric.id} className="xg-card" style={{ padding: '0.9rem 1rem' }}>
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    justifyContent: 'space-between',
                                    gap: '0.5rem',
                                    marginBottom: '0.65rem',
                                }}
                            >
                                <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                        <strong>{fabric.subnet}</strong>
                                        <span className="xg-badge xg-badge--plain">
                                            {formatInterfaceKind(fabric.kind)} · {formatLinkSpeed(fabric.min_speed_mbps)}
                                        </span>
                                        {!hasStandalone && poolGroups.length === 1 && (
                                            <span className="gpu-live-badge is-idle" style={{ fontSize: '0.72rem' }}>
                                                Pool: {poolGroups[0].name}
                                            </span>
                                        )}
                                    </div>
                                    <div className="xg-help" style={{ marginTop: '0.2rem' }}>
                                        Site: <code>{fabric.site}</code>
                                        {fabric.nat_public_ip && (
                                            <>
                                                {' '}
                                                · NAT: <code>{fabric.nat_public_ip}</code>
                                            </>
                                        )}
                                    </div>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.35rem' }}>
                                    {fabric.is_active_for_distributed ? (
                                        <span className="gpu-live-badge is-idle">
                                            Active fabric ({fabric.preference_mode})
                                        </span>
                                    ) : fabric.distributed_ready ? (
                                        <span className="xg-badge xg-badge--plain">
                                            Distributed ready ({fabric.online_count}/{fabric.total_count})
                                        </span>
                                    ) : (
                                        <span className="xg-help">
                                            {fabric.online_count}/{fabric.total_count} online
                                        </span>
                                    )}
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                        {canSwitch && (
                                            <button
                                                type="button"
                                                className="xg-btn xg-btn--ghost"
                                                style={{ fontSize: '0.78rem', padding: '0.2rem 0.5rem' }}
                                                disabled={busy}
                                                onClick={() => onSelectSubnet(loc.server_ids, fabric.subnet)}
                                            >
                                                Use for distributed
                                            </button>
                                        )}
                                        {canMergeStandalone && (
                                            <button
                                                type="button"
                                                className="xg-btn xg-btn--primary"
                                                style={{ fontSize: '0.78rem', padding: '0.2rem 0.55rem' }}
                                                disabled={busy}
                                                onClick={() => onMergeIntoPool(fabric)}
                                                data-testid={`merge-pool-fabric-${fabric.subnet}`}
                                            >
                                                Merge {standaloneIds.length} standalone into{' '}
                                                {poolGroups.length === 1 ? poolGroups[0].name : 'pool'}
                                            </button>
                                        )}
                                        {canMergePools && (
                                            <button
                                                type="button"
                                                className="xg-btn xg-btn--ghost"
                                                style={{ fontSize: '0.78rem', padding: '0.2rem 0.5rem' }}
                                                disabled={busy}
                                                onClick={() => onMergePools(fabric, poolGroups)}
                                                data-testid={`merge-pools-${fabric.subnet}`}
                                            >
                                                Merge pools ({poolGroups.length})
                                            </button>
                                        )}
                                        {canCreatePool && (
                                            <button
                                                type="button"
                                                className="xg-btn xg-btn--ghost"
                                                style={{ fontSize: '0.78rem', padding: '0.2rem 0.5rem' }}
                                                disabled={busy}
                                                onClick={() => onCreatePoolFromFabric(fabric)}
                                                data-testid={`create-pool-fabric-${fabric.subnet}`}
                                            >
                                                + Create Compute Pool
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                                {poolGroups.map((pg) => (
                                    <div
                                        key={`pool-group-${pg.id}`}
                                        style={{
                                            border: '1px solid rgba(79,140,255,0.28)',
                                            borderRadius: '8px',
                                            padding: '0.55rem 0.65rem',
                                            background: 'rgba(79,140,255,0.04)',
                                        }}
                                        data-testid={`fabric-pool-group-${pg.name}`}
                                    >
                                        <div
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                gap: '0.4rem',
                                                marginBottom: '0.45rem',
                                                flexWrap: 'wrap',
                                            }}
                                        >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                                                    Compute Pool: <code>{pg.name}</code>
                                                </span>
                                                <span className="xg-badge xg-badge--plain" style={{ fontSize: '0.7rem' }}>
                                                    {pg.members.length} node{pg.members.length === 1 ? '' : 's'}
                                                </span>
                                                {pg.auto_merge && (
                                                    <span className="gpu-live-badge is-idle" style={{ fontSize: '0.68rem' }}>
                                                        auto-merge
                                                    </span>
                                                )}
                                            </div>
                                            {onOpenPool && (
                                                <button
                                                    type="button"
                                                    className="xg-btn xg-btn--ghost"
                                                    style={{ fontSize: '0.74rem', padding: '0.15rem 0.45rem' }}
                                                    onClick={() => onOpenPool(pg.id)}
                                                >
                                                    Manage pool
                                                </button>
                                            )}
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                            {pg.members.map((member) => {
                                                const full = serversById.get(member.server_id);
                                                const canEditNode = canManageAll([member.server_id]);
                                                return (
                                                    <FabricMemberRow
                                                        key={`${fabric.id}-${member.server_id}`}
                                                        member={member}
                                                        full={full}
                                                        active={selectedId === member.server_id}
                                                        onSelect={onSelect}
                                                        canRemove={Boolean(onRemoveNodeFromPool) && canEditNode}
                                                        onRemove={() =>
                                                            onRemoveNodeFromPool(pg.id, member.server_id, pg.name, member.server_name)
                                                        }
                                                        busy={busy}
                                                    />
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}

                                {standaloneMembers.length > 0 && (
                                    <div
                                        style={{
                                            border: poolGroups.length > 0 ? '1px dashed rgba(128,128,128,0.38)' : 'none',
                                            borderRadius: poolGroups.length > 0 ? '8px' : 0,
                                            padding: poolGroups.length > 0 ? '0.55rem 0.65rem' : 0,
                                        }}
                                        data-testid={`fabric-standalone-${fabric.subnet}`}
                                    >
                                        <div
                                            className="xg-help"
                                            style={{
                                                fontSize: '0.78rem',
                                                fontWeight: 600,
                                                marginBottom: '0.4rem',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                            }}
                                        >
                                            <span>
                                                Standalone nodes — no pool ({standaloneMembers.length})
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                            {standaloneMembers.map((member) => (
                                                <FabricMemberRow
                                                    key={`${fabric.id}-${member.server_id}`}
                                                    member={member}
                                                    full={serversById.get(member.server_id)}
                                                    active={selectedId === member.server_id}
                                                    onSelect={onSelect}
                                                    canRemove={false}
                                                    busy={busy}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </article>
                    );
                })}

                {unassignedGlobalIds.length > 0 && (
                    <article className="xg-card" style={{ padding: '0.85rem 1rem', opacity: 0.85 }}>
                        <div style={{ marginBottom: '0.5rem' }}>
                            <strong>Other / Legacy Nodes ({unassignedGlobalIds.length})</strong>
                            <div className="xg-help">No NIC inventory reported yet (offline or older agent version).</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            {unassignedGlobalIds.map((sid) => {
                                const srv = serversById.get(sid);
                                if (!srv) return null;
                                return (
                                    <button
                                        key={`unassigned-${sid}`}
                                        type="button"
                                        onClick={() => onSelect(sid)}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            padding: '0.4rem 0.6rem',
                                            borderRadius: '6px',
                                            border: '1px solid rgba(128,128,128,0.2)',
                                            background: 'transparent',
                                            cursor: 'pointer',
                                            color: 'inherit',
                                        }}
                                    >
                                        <span>{srv.name}</span>
                                        <StatusText status={srv.status} />
                                    </button>
                                );
                            })}
                        </div>
                    </article>
                )}
            </div>
        </section>
    );
}

export function ServerInterfacesTable({ interfaces }) {
    if (!Array.isArray(interfaces) || interfaces.length === 0) return null;
    return (
        <div className="settings-section" data-testid="server-network-interfaces">
            <h4>Detected Network Interfaces ({interfaces.length})</h4>
            <table className="xg-table" style={{ width: '100%', fontSize: '0.85rem' }}>
                <thead>
                    <tr>
                        <th>Interface</th>
                        <th>IP / CIDR</th>
                        <th>Subnet</th>
                        <th>Medium</th>
                        <th>Speed</th>
                    </tr>
                </thead>
                <tbody>
                    {interfaces.map((nic) => (
                        <tr key={`${nic.name}-${nic.ip}`}>
                            <td>{nic.name}</td>
                            <td>
                                <code>{nic.cidr || nic.ip}</code>
                            </td>
                            <td>
                                <code>{nic.subnet}</code>
                            </td>
                            <td>{formatInterfaceKind(nic.kind)}</td>
                            <td>{formatLinkSpeed(nic.speed_mbps)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
