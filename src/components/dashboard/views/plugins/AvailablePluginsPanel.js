import React, { useCallback, useEffect, useState } from 'react';
import { apiErrorMessage, plugins } from '../../../../services';
import { Badge, EmptyState, Message, Skeleton } from '../../../ui';
import { accentStyle } from '../../plugins/accent';

/**
 * Plugins offered from GitHub (xgpu-plugin-* repositories with plugin.manifest.json): 1-click
 * install or upgrade. Core automatically discovers running internal plugin services via `/health`,
 * with an optional custom Service URL override when deploying externally.
 */
export function AvailablePluginsPanel({ onInstalled, onNotice }) {
    const [items, setItems] = useState([]);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busyRepo, setBusyRepo] = useState(null);
    const [baseUrls, setBaseUrls] = useState({});
    const [showCustomUrl, setShowCustomUrl] = useState({});

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await plugins.available();
            setItems(res?.items || []);
            setError(null);
        } catch (err) {
            setError(apiErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const install = async (item) => {
        setBusyRepo(item.repo);
        try {
            const customUrl = (baseUrls[item.repo] || '').trim();
            const baseUrl = customUrl || item.detected_base_url || undefined;
            const row = await plugins.install({ repo: item.repo, ref: item.ref, base_url: baseUrl });
            let noticeText = `Installed ${row.plugin_id}@${row.version}${row.base_url ? ` (${row.base_url})` : ''}`;
            // 1-click convenience: auto-enable newly installed healthy plugins when dependencies are already met
            if (row.state === 'INSTALLED' && row.base_url && (!row.unmet_dependencies || row.unmet_dependencies.length === 0)) {
                try {
                    await plugins.enable(row.plugin_id);
                    noticeText = `Installed & enabled ${row.plugin_id}@${row.version} (${row.base_url})`;
                } catch {
                    // leave installed if enable fails (e.g. unmet dependency or collision)
                }
            }
            onNotice({ kind: 'ok', text: noticeText });
            await Promise.all([load(), onInstalled()]);
        } catch (err) {
            onNotice({ kind: 'error', text: apiErrorMessage(err) });
        } finally {
            setBusyRepo(null);
        }
    };

    if (loading) return <Skeleton lines={4} />;
    if (error) return <Message action={{ label: 'Retry', onClick: load }}>Cannot list GitHub plugins: {error}</Message>;
    if (!items.length) {
        return <EmptyState icon="fa-code-branch" title="No plugins found on GitHub." text="Plugins are xgpu-plugin-* repositories with a plugin.manifest.json." />;
    }

    return (
        <div className="plugin-tiles">
            {items.map((item) => {
                const installed = Boolean(item.installed_version);
                const needsServiceConnect = installed && !item.installed_base_url && Boolean(item.detected_base_url);
                const current = installed && !item.update_available && !needsServiceConnect;
                const label = !installed
                    ? 'Install'
                    : item.update_available && needsServiceConnect
                      ? `Upgrade & Connect (${item.version})`
                      : item.update_available
                        ? `Upgrade to ${item.version}`
                        : needsServiceConnect
                          ? 'Connect service'
                          : 'Installed';
                const hasDetected = Boolean(item.detected_base_url);
                const customOpen = Boolean(showCustomUrl[item.repo]) || !hasDetected;
                return (
                    <article key={item.repo} className="xg-card plugin-tile" style={accentStyle(item.accent)}>
                        <header className="plugin-tile__header">
                            <span className="plugin-tile__icon" aria-hidden="true">
                                <i className="fas fa-plug" />
                            </span>
                            <div className="plugin-tile__title">
                                <h2>{item.name}</h2>
                                <code>
                                    {item.plugin_id}@{item.version}
                                </code>
                            </div>
                            {installed && (
                                <Badge tone={item.update_available || needsServiceConnect ? 'warning' : 'success'}>
                                    installed {item.installed_version}
                                </Badge>
                            )}
                        </header>
                        {item.description && <p className="plugin-tile__description">{item.description}</p>}
                        <p className="xg-help">
                            <a href={item.url} target="_blank" rel="noreferrer">
                                {item.repo}
                            </a>{' '}
                            @ <code>{item.ref}</code>
                            {!item.is_release && ' (no release yet: default branch)'} · {item.kind}
                        </p>
                        {hasDetected && (
                            <div className="xg-btn-row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
                                <Badge tone="success">
                                    <i className="fas fa-circle-check" aria-hidden="true" /> Service detected: {item.detected_base_url}
                                </Badge>
                                {!current && (
                                    <button
                                        type="button"
                                        className="xg-btn xg-btn--ghost xg-btn--sm"
                                        onClick={() => setShowCustomUrl((prev) => ({ ...prev, [item.repo]: !prev[item.repo] }))}
                                    >
                                        {customOpen ? 'Use auto URL' : 'Custom URL'}
                                    </button>
                                )}
                            </div>
                        )}
                        <footer className="plugin-tile__install">
                            {customOpen && (
                                <input
                                    type="url"
                                    className="xg-input"
                                    placeholder={item.detected_base_url || 'Service URL (optional — auto-detected if running)'}
                                    aria-label={`Service URL of ${item.plugin_id}`}
                                    value={baseUrls[item.repo] || ''}
                                    onChange={(e) => setBaseUrls({ ...baseUrls, [item.repo]: e.target.value })}
                                    disabled={current}
                                />
                            )}
                            <button type="button" className="xg-btn" disabled={busyRepo === item.repo || current} onClick={() => install(item)}>
                                {busyRepo === item.repo ? 'Installing…' : label}
                            </button>
                        </footer>
                    </article>
                );
            })}
        </div>
    );
}
