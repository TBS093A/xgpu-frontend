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

/** Displays detected network fabrics (subnet + NAT/site locality) with workers grouped per network. */
export function ServerNetworksPanel({
    networksData,
    serversById,
    selectedId,
    onSelect,
    onSelectSubnet,
    onCreatePoolFromFabric,
    onMergeIntoPool,
    busy,
    canManageAll,
    canManageAny,
}) {
    if (!networksData) return null;
    const fabrics = networksData.fabrics || [];
    const locations = networksData.locations || [];
    const unassignedIds = networksData.unassigned_server_ids || [];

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
                    Nodes sharing a subnet &amp; NAT/site are grouped automatically; fastest shared link is selected by default.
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

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '0.75rem' }}>
                {fabrics.map((fabric) => {
                    const loc = locationMap.get(fabric.location_key);
                    const canSwitch =
                        Boolean(loc?.has_multiple_shared_networks) &&
                        fabric.distributed_ready &&
                        !fabric.is_active_for_distributed &&
                        canManageAll(loc.server_ids);
                    const canCreatePool =
                        Boolean(onCreatePoolFromFabric) &&
                        (canManageAny ? canManageAny(fabric.server_ids) : canManageAll(fabric.server_ids));
                    const poolNames = fabric.pool_names || [];
                    const fabricPools = fabric.pools || [];
                    const unassignedIds = fabric.unassigned_server_ids || [];
                    const canMergeNewNodes =
                        Boolean(onMergeIntoPool) &&
                        fabricPools.length > 0 &&
                        unassignedIds.length > 0 &&
                        (canManageAny ? canManageAny(unassignedIds) : canManageAll(unassignedIds));
                    return (
                        <article key={fabric.id} className="xg-card" style={{ padding: '0.85rem 1rem' }}>
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    justifyContent: 'space-between',
                                    gap: '0.5rem',
                                    marginBottom: '0.6rem',
                                }}
                            >
                                <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                        <strong>{fabric.subnet}</strong>
                                        <span className="xg-badge xg-badge--plain">
                                            {formatInterfaceKind(fabric.kind)} · {formatLinkSpeed(fabric.min_speed_mbps)}
                                        </span>
                                        {poolNames.map((pname) => (
                                            <span key={pname} className="xg-badge xg-badge--plain" title="Assigned Compute Pool">
                                                pool: {pname}
                                            </span>
                                        ))}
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
                                        {canMergeNewNodes && (
                                            <button
                                                type="button"
                                                className="xg-btn xg-btn--primary"
                                                style={{ fontSize: '0.78rem', padding: '0.2rem 0.55rem' }}
                                                disabled={busy}
                                                onClick={() => onMergeIntoPool(fabric)}
                                                data-testid={`merge-pool-fabric-${fabric.subnet}`}
                                            >
                                                Merge {unassignedIds.length} new node{unassignedIds.length === 1 ? '' : 's'} into{' '}
                                                {fabricPools.length === 1 ? fabricPools[0].name : 'pool'}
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

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                {fabric.members.map((member) => {
                                    const full = serversById.get(member.server_id);
                                    const active = selectedId === member.server_id;
                                    return (
                                        <button
                                            key={`${fabric.id}-${member.server_id}`}
                                            type="button"
                                            onClick={() => onSelect(member.server_id)}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                gap: '0.5rem',
                                                width: '100%',
                                                textAlign: 'left',
                                                padding: '0.45rem 0.6rem',
                                                borderRadius: '6px',
                                                border: active ? '1px solid var(--accent, #4f8cff)' : '1px solid rgba(128,128,128,0.22)',
                                                background: active ? 'rgba(79,140,255,0.12)' : 'transparent',
                                                cursor: 'pointer',
                                                color: 'inherit',
                                            }}
                                        >
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                                    <strong>{member.server_name}</strong>
                                                    <StatusText status={full?.status || member.status} />
                                                    {(full?.pool_name || member.pool_name) && (
                                                        <span className="xg-badge xg-badge--plain" style={{ fontSize: '0.7rem' }}>
                                                            {full?.pool_name || member.pool_name}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="xg-help" style={{ fontSize: '0.8rem' }}>
                                                    <code>{member.ip}</code> ({member.interface}, {formatLinkSpeed(member.speed_mbps)})
                                                    {full?.gpu ? ` · ${formatGpu(full.gpu)}` : ''}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </article>
                    );
                })}

                {unassignedIds.length > 0 && (
                    <article className="xg-card" style={{ padding: '0.85rem 1rem', opacity: 0.85 }}>
                        <div style={{ marginBottom: '0.5rem' }}>
                            <strong>Other / Legacy Nodes ({unassignedIds.length})</strong>
                            <div className="xg-help">No NIC inventory reported yet (offline or older agent version).</div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            {unassignedIds.map((sid) => {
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
