import React, { useCallback, useEffect, useState } from 'react';
import { storageStats } from '../../services';
import { formatBytes } from '../../utils/format';
import { Badge, Message, Modal, confirmed, errorText } from '../ui';

function StorageCleanupModal({ onClose, onCleaned }) {
    const [minAgeHours, setMinAgeHours] = useState(24);
    const [includeFailedJobs, setIncludeFailedJobs] = useState(true);
    const [selectedCats, setSelectedCats] = useState(null);
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(true);
    const [running, setRunning] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);

    const loadPreview = useCallback(async (age = minAgeHours, failedJobs = includeFailedJobs) => {
        setLoading(true);
        setError(null);
        try {
            const data = await storageStats.previewCleanup({
                min_age_hours: age,
                include_failed_jobs: failedJobs,
            });
            setPreview(data);
            setSelectedCats((prev) =>
                prev === null
                    ? (data.categories || []).filter((c) => c.count > 0).map((c) => c.category)
                    : prev
            );
        } catch (err) {
            setError(errorText(err));
        } finally {
            setLoading(false);
        }
    }, [minAgeHours, includeFailedJobs]);

    useEffect(() => {
        loadPreview(minAgeHours, includeFailedJobs);
    }, [loadPreview, minAgeHours, includeFailedJobs]);

    const toggleCat = (cat) => {
        setSelectedCats((prev) => {
            const list = prev || [];
            return list.includes(cat) ? list.filter((c) => c !== cat) : [...list, cat];
        });
    };

    const selectedSummary = (preview?.categories || []).reduce(
        (acc, c) => {
            if ((selectedCats || []).includes(c.category)) {
                acc.count += c.count;
                acc.bytes += c.size_bytes;
            }
            return acc;
        },
        { count: 0, bytes: 0 }
    );

    const runCleanup = async () => {
        if (!selectedSummary.count) return;
        if (
            !confirmed(
                `Permanently delete ${selectedSummary.count} stale/unreferenced object(s) (${formatBytes(selectedSummary.bytes)})? Active catalog items and running jobs are never touched.`
            )
        ) {
            return;
        }
        setRunning(true);
        setError(null);
        setResult(null);
        try {
            const res = await storageStats.runCleanup({
                min_age_hours: Number(minAgeHours),
                include_failed_jobs: includeFailedJobs,
                categories: selectedCats,
                dry_run: false,
            });
            setResult(res);
            await loadPreview(minAgeHours, includeFailedJobs);
            if (onCleaned) onCleaned(res);
        } catch (err) {
            setError(errorText(err));
        } finally {
            setRunning(false);
        }
    };

    return (
        <Modal onClose={onClose} label="Storage cleanup">
            <h3>Cleanup stale &amp; unreferenced artifacts</h3>
            <p className="xg-help">
                Scans object storage for orphaned files, failed/cancelled job outputs, and stale terminal logs that are
                not referenced by any active 3D model, render, AI model, dataset, or running job.
            </p>

            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.88rem' }}>
                    <span>Min age (hours):</span>
                    <select
                        value={minAgeHours}
                        onChange={(e) => {
                            const v = Number(e.target.value);
                            setMinAgeHours(v);
                            setSelectedCats(null);
                        }}
                    >
                        <option value={0}>0h (immediate)</option>
                        <option value={1}>1h</option>
                        <option value={6}>6h</option>
                        <option value={24}>24h (default)</option>
                        <option value={72}>72h (3 days)</option>
                        <option value={168}>168h (7 days)</option>
                    </select>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.88rem' }}>
                    <input
                        type="checkbox"
                        checked={includeFailedJobs}
                        onChange={(e) => {
                            setIncludeFailedJobs(e.target.checked);
                            setSelectedCats(null);
                        }}
                    />
                    Include failed / cancelled job artifacts
                </label>
                <button type="button" className="update-button" onClick={() => loadPreview()} disabled={loading}>
                    <i className="fas fa-rotate" aria-hidden="true" /> Rescan
                </button>
            </div>

            {error && <Message type="error">{error}</Message>}
            {result && (
                <Message type="success">
                    Deleted {result.deleted_count} stale object(s), reclaimed {formatBytes(result.reclaimed_bytes)}.
                </Message>
            )}

            {loading ? (
                <p className="xg-help">Scanning storage…</p>
            ) : preview ? (
                <>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', margin: '0.65rem 0' }}>
                        {(preview.categories || []).map((cat) => {
                            const checked = (selectedCats || []).includes(cat.category);
                            return (
                                <label
                                    key={cat.category}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: '0.5rem',
                                        padding: '0.45rem 0.65rem',
                                        borderRadius: 6,
                                        border: '1px solid var(--xg-border, rgba(128,128,128,0.22))',
                                        opacity: cat.count > 0 ? 1 : 0.55,
                                    }}
                                >
                                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            disabled={cat.count === 0}
                                            onChange={() => toggleCat(cat.category)}
                                        />
                                        <span>{cat.label}</span>
                                    </span>
                                    <span>
                                        <strong>{formatBytes(cat.size_bytes)}</strong>{' '}
                                        <small className="xg-help">({cat.count})</small>
                                    </span>
                                </label>
                            );
                        })}
                    </div>

                    {preview.samples?.length > 0 && (
                        <details style={{ marginBottom: '0.75rem' }}>
                            <summary className="xg-help" style={{ cursor: 'pointer' }}>
                                Preview sample objects ({preview.samples.length} of {preview.total_count})
                            </summary>
                            <div className="table-scroll" style={{ maxHeight: 190, marginTop: '0.4rem' }}>
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>Object key</th>
                                            <th>Category</th>
                                            <th>Size</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {preview.samples.map((s) => (
                                            <tr key={s.key}>
                                                <td>
                                                    <code style={{ fontSize: '0.78rem' }}>{s.key}</code>
                                                </td>
                                                <td>{s.category}</td>
                                                <td>{formatBytes(s.size_bytes)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </details>
                    )}

                    <div className="details-actions" style={{ justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                        <button type="button" onClick={onClose}>
                            Close
                        </button>
                        <button
                            type="button"
                            className="delete-button"
                            disabled={running || selectedSummary.count === 0}
                            onClick={runCleanup}
                        >
                            <i className="fas fa-broom" aria-hidden="true" />{' '}
                            {running
                                ? 'Cleaning…'
                                : selectedSummary.count > 0
                                  ? `Delete ${selectedSummary.count} object(s) (${formatBytes(selectedSummary.bytes)})`
                                  : 'Nothing to clean'}
                        </button>
                    </div>
                </>
            ) : null}
        </Modal>
    );
}

/**
 * Compact storage usage, disk-pressure alerts (>75% / >85%), quota status, and stale cleanup action
 * shared by all storage-backed dashboards (3D Models, Renders, AI Models, Datasets, Overview).
 */
export function StorageSummaryBar({ section = null, reloadKey = 0, projectId = null }) {
    const [stats, setStats] = useState(null);
    const [failed, setFailed] = useState(false);
    const [cleanupOpen, setCleanupOpen] = useState(false);
    const [localTick, setLocalTick] = useState(0);

    useEffect(() => {
        let active = true;
        const params = projectId != null ? { project_id: projectId } : {};
        storageStats
            .get(params)
            .then((data) => {
                if (active) {
                    setStats(data);
                    setFailed(false);
                }
            })
            .catch(() => {
                if (active) setFailed(true);
            });
        return () => {
            active = false;
        };
    }, [reloadKey, localTick, projectId]);

    if (failed || !stats) return null;

    const sectionInfo = section ? stats.sections?.[section] : null;
    const cap = stats.capacity;
    const pct = cap ? Math.min(100, Math.max(0, cap.used_percent || 0)) : null;
    const alert = stats.alert || { level: 'ok', reasons: [] };
    const quota = stats.quota;
    const critPct = alert.critical_threshold_percent ?? 85;
    const warnPct = alert.warning_threshold_percent ?? 75;
    const meterTone =
        pct == null ? '' : pct >= critPct ? 'is-danger' : pct >= warnPct ? 'is-warning' : 'is-ok';

    return (
        <>
            <section className="storage-summary-bar" aria-label="Storage usage">
                {alert.level !== 'ok' && alert.reasons?.length > 0 && (
                    <div
                        className={`storage-summary-bar__alert storage-summary-bar__alert--${alert.level}`}
                        role="alert"
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.6rem',
                            flexWrap: 'wrap',
                            padding: '0.5rem 0.75rem',
                            marginBottom: '0.6rem',
                            borderRadius: 6,
                            fontSize: '0.86rem',
                            background:
                                alert.level === 'critical'
                                    ? 'rgba(220, 38, 38, 0.14)'
                                    : 'rgba(217, 119, 6, 0.14)',
                            border:
                                alert.level === 'critical'
                                    ? '1px solid rgba(220, 38, 38, 0.45)'
                                    : '1px solid rgba(217, 119, 6, 0.45)',
                        }}
                    >
                        <span>
                            <i
                                className={`fas ${alert.level === 'critical' ? 'fa-triangle-exclamation' : 'fa-circle-exclamation'}`}
                                aria-hidden="true"
                            />{' '}
                            <strong>{alert.level === 'critical' ? 'Storage alert:' : 'Storage warning:'}</strong>{' '}
                            {alert.reasons.join(' ')}
                        </span>
                        <button
                            type="button"
                            className="update-button"
                            onClick={() => setCleanupOpen(true)}
                            style={{ whiteSpace: 'nowrap' }}
                        >
                            <i className="fas fa-broom" aria-hidden="true" /> Cleanup stale artifacts
                        </button>
                    </div>
                )}

                <div className="storage-summary-bar__metrics">
                    {sectionInfo && (
                        <div className="storage-summary-bar__item">
                            <span className="storage-summary-bar__label">
                                <i className="fas fa-folder-open" aria-hidden="true" /> {sectionInfo.label}
                            </span>
                            <strong className="storage-summary-bar__value">
                                {formatBytes(sectionInfo.size_bytes)}
                                <small> ({sectionInfo.count})</small>
                            </strong>
                        </div>
                    )}

                    <div className="storage-summary-bar__item">
                        <span className="storage-summary-bar__label">
                            <i className="fas fa-database" aria-hidden="true" /> All catalog sections
                        </span>
                        <strong className="storage-summary-bar__value">{formatBytes(stats.total_catalog_bytes)}</strong>
                    </div>

                    {quota && (quota.soft_limit_bytes != null || quota.hard_limit_bytes != null) && (
                        <div className="storage-summary-bar__item">
                            <span className="storage-summary-bar__label">
                                <i className="fas fa-gauge" aria-hidden="true" /> Quota ({quota.scope})
                            </span>
                            <strong className="storage-summary-bar__value">
                                {formatBytes(quota.used_bytes)}
                                {quota.hard_limit_bytes != null && <small> / {formatBytes(quota.hard_limit_bytes)} hard</small>}
                                {quota.soft_limit_bytes != null && <small> · {formatBytes(quota.soft_limit_bytes)} soft</small>}
                            </strong>
                        </div>
                    )}

                    {cap ? (
                        <div className="storage-summary-bar__item storage-summary-bar__capacity">
                            <div className="storage-summary-bar__cap-header">
                                <span className="storage-summary-bar__label">
                                    <i className="fas fa-hard-drive" aria-hidden="true" /> Storage capacity
                                </span>
                                <strong className="storage-summary-bar__value">
                                    {formatBytes(cap.used_bytes)} / {formatBytes(cap.total_bytes)}
                                    <small> · {formatBytes(cap.free_bytes)} free ({pct.toFixed(1)}%)</small>
                                </strong>
                            </div>
                            <div className="storage-summary-bar__meter" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                                <div className={`storage-summary-bar__fill ${meterTone}`} style={{ width: `${pct}%` }} />
                            </div>
                        </div>
                    ) : (
                        <div className="storage-summary-bar__item">
                            <span className="storage-summary-bar__label">
                                <i className="fas fa-hard-drive" aria-hidden="true" /> Bucket used
                            </span>
                            <strong className="storage-summary-bar__value">{formatBytes(stats.bucket_used_bytes)}</strong>
                        </div>
                    )}

                    <div className="storage-summary-bar__item" style={{ marginLeft: 'auto', alignItems: 'flex-end' }}>
                        <button
                            type="button"
                            className="update-button"
                            onClick={() => setCleanupOpen(true)}
                            title="Scan and remove stale or unreferenced MinIO artifacts"
                        >
                            <i className="fas fa-broom" aria-hidden="true" /> Cleanup stale artifacts
                            {stats.reclaimable_count > 0 && (
                                <>
                                    {' '}
                                    <Badge tone={stats.reclaimable_bytes > 50 * 1024 * 1024 ? 'warning' : 'info'}>
                                        {formatBytes(stats.reclaimable_bytes)}
                                    </Badge>
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </section>
            {cleanupOpen && (
                <StorageCleanupModal
                    onClose={() => setCleanupOpen(false)}
                    onCleaned={() => setLocalTick((n) => n + 1)}
                />
            )}
        </>
    );
}

export default StorageSummaryBar;
