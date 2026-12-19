import React, { useState } from 'react';
import { formatPercent, shortId } from '../../../../utils/format';
import { Badge, ProgressBar } from '../../../ui';

const NODE_TONES = {
    READY: 'success',
    RUNNING: 'info',
    ASSIGNED: 'queued',
    PENDING: 'neutral',
    FAILED: 'danger',
};

/**
 * Collapsible model-loading progress indicator for Serving endpoints.
 * Renders ONLY when at least one active replica is still loading (`endpoint.is_loading`),
 * showing overall progress in the header and per-node / per-rank breakdown on click.
 */
export function ReplicaLoadingPanel({ endpoint, onOpenJob }) {
    const [expanded, setExpanded] = useState(false);

    if (!endpoint?.is_loading) return null;

    const replicas = Array.isArray(endpoint.replica_statuses) ? endpoint.replica_statuses : [];
    const allNodes = replicas.flatMap((rep) => rep.nodes || []);
    const readyNodes = allNodes.filter((n) => n.ready).length;
    const totalNodes = allNodes.length;
    const overall = typeof endpoint.loading_progress === 'number' ? endpoint.loading_progress : 0;

    return (
        <section
            className="xg-card"
            style={{ padding: '0.75rem 0.95rem', marginBottom: '0.85rem' }}
            data-testid="replica-loading-panel"
        >
            <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                aria-expanded={expanded}
                style={{
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    color: 'inherit',
                    textAlign: 'left',
                }}
            >
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        flexWrap: 'wrap',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <strong>Loading model</strong>
                        <Badge tone="warning">{formatPercent(overall)}</Badge>
                        {totalNodes > 0 && (
                            <span className="xg-help">
                                {readyNodes}/{totalNodes} {totalNodes === 1 ? 'node' : 'nodes'} ready
                            </span>
                        )}
                    </div>
                    <span className="xg-help" style={{ fontSize: '0.82rem' }}>
                        {expanded ? 'Hide per-node details ▲' : 'Per-node progress ▼'}
                    </span>
                </div>
                <ProgressBar value={overall} />
            </button>

            {expanded && replicas.length > 0 && (
                <div
                    style={{
                        marginTop: '0.75rem',
                        paddingTop: '0.65rem',
                        borderTop: '1px solid rgba(128,128,128,0.2)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.75rem',
                    }}
                    data-testid="replica-loading-nodes"
                >
                    {replicas.map((rep) => (
                        <div key={rep.job_id} style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '0.5rem',
                                    flexWrap: 'wrap',
                                    fontSize: '0.85rem',
                                }}
                            >
                                <span>
                                    Replica <code>{shortId(rep.job_id)}</code>{' '}
                                    <Badge tone={rep.ready ? 'success' : 'info'}>{rep.status}</Badge>
                                </span>
                                {onOpenJob && (
                                    <button
                                        type="button"
                                        className="link-button"
                                        onClick={() => onOpenJob(rep.job_id)}
                                    >
                                        Open job logs →
                                    </button>
                                )}
                            </div>
                            {(rep.nodes || []).map((node) => (
                                <div
                                    key={`${rep.job_id}-${node.task_id}`}
                                    style={{
                                        display: 'grid',
                                        gridTemplateColumns: 'minmax(140px, 1fr) minmax(120px, 180px)',
                                        gap: '0.35rem 0.75rem',
                                        alignItems: 'center',
                                        padding: '0.4rem 0.55rem',
                                        borderRadius: '6px',
                                        border: '1px solid rgba(128,128,128,0.18)',
                                        fontSize: '0.83rem',
                                    }}
                                >
                                    <div style={{ minWidth: 0 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                            <strong>
                                                {rep.nodes.length > 1 ? `Rank ${node.rank} · ` : ''}
                                                {node.server_name || 'Pending GPU node'}
                                            </strong>
                                            <Badge tone={NODE_TONES[node.status] || 'neutral'}>{node.status}</Badge>
                                        </div>
                                        {node.stage && (
                                            <div
                                                className="xg-help"
                                                style={{
                                                    marginTop: '0.15rem',
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    whiteSpace: 'nowrap',
                                                }}
                                                title={node.stage}
                                            >
                                                {node.stage}
                                            </div>
                                        )}
                                    </div>
                                    <ProgressBar value={node.progress} />
                                </div>
                            ))}
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
