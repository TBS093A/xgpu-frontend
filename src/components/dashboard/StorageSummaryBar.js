import React, { useEffect, useState } from 'react';
import { storageStats } from '../../services';
import { formatBytes } from '../../utils/format';

/**
 * Compact storage usage & disk capacity strip shared by all storage-backed dashboards
 * (3D Models, Renders, AI Models, Datasets, and Overview).
 */
export function StorageSummaryBar({ section = null, reloadKey = 0 }) {
    const [stats, setStats] = useState(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        storageStats
            .get()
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
    }, [reloadKey]);

    if (failed || !stats) return null;

    const sectionInfo = section ? stats.sections?.[section] : null;
    const cap = stats.capacity;
    const pct = cap ? Math.min(100, Math.max(0, cap.used_percent || 0)) : null;
    const meterTone = pct == null ? '' : pct >= 90 ? 'is-danger' : pct >= 75 ? 'is-warning' : 'is-ok';

    return (
        <section className="storage-summary-bar" aria-label="Storage usage">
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
            </div>
        </section>
    );
}

export default StorageSummaryBar;
