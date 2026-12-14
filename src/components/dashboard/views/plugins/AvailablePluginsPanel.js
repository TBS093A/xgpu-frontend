import React, { useCallback, useEffect, useState } from 'react';
import { apiErrorMessage, plugins } from '../../../../services';
import { Badge, EmptyState, Message, Skeleton } from '../../../ui';
import { accentStyle } from '../../plugins/accent';

/**
 * Plugins offered from GitHub (xgpu-plugin-* repositories with plugin.manifest.json): install a
 * release, or upgrade an installed plugin to it. Installing registers the plugin's contract; its
 * service has to run at the given base URL for health checks and operations.
 */
export function AvailablePluginsPanel({ onInstalled, onNotice }) {
    const [items, setItems] = useState([]);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busyRepo, setBusyRepo] = useState(null);
    const [baseUrls, setBaseUrls] = useState({});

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
            const baseUrl = (baseUrls[item.repo] || '').trim();
            const row = await plugins.install({ repo: item.repo, ref: item.ref, base_url: baseUrl || undefined });
            onNotice({ kind: 'ok', text: `Installed ${row.plugin_id}@${row.version} from ${item.repo}` });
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
                const current = installed && !item.update_available;
                const label = !installed ? 'Install' : item.update_available ? `Upgrade to ${item.version}` : 'Installed';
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
                            {installed && <Badge tone={item.update_available ? 'warning' : 'success'}>installed {item.installed_version}</Badge>}
                        </header>
                        {item.description && <p className="plugin-tile__description">{item.description}</p>}
                        <p className="xg-help">
                            <a href={item.url} target="_blank" rel="noreferrer">
                                {item.repo}
                            </a>{' '}
                            @ <code>{item.ref}</code>
                            {!item.is_release && ' (no release yet: default branch)'} · {item.kind}
                        </p>
                        <footer className="plugin-tile__install">
                            <input
                                type="url"
                                className="xg-input"
                                placeholder="Service URL, e.g. http://plugin-service:8000"
                                aria-label={`Service URL of ${item.plugin_id}`}
                                value={baseUrls[item.repo] || ''}
                                onChange={(e) => setBaseUrls({ ...baseUrls, [item.repo]: e.target.value })}
                                disabled={current}
                            />
                            <button type="button" className="xg-btn" disabled={busyRepo === item.repo || current} onClick={() => install(item)}>
                                {label}
                            </button>
                        </footer>
                    </article>
                );
            })}
        </div>
    );
}
