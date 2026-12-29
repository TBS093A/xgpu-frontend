import React, { useCallback, useEffect, useState } from 'react';
import { endpoints } from '../../../../services';
import { formatAgo, formatDate } from '../../../../utils/format';
import { Badge, Message, SecretReveal, confirmed, errorText } from '../../../ui';

function CopyButton({ value, label = 'Copy' }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            // clipboard unavailable
        }
    };
    return (
        <button type="button" className="update-button" onClick={copy} style={{ fontSize: '0.8rem', padding: '0.2rem 0.55rem' }}>
            <i className={`fas ${copied ? 'fa-check' : 'fa-copy'}`} aria-hidden="true" /> {copied ? 'Copied' : label}
        </button>
    );
}

/**
 * OpenAI-compatible connection guide (Base URL, Model ID, curl / Python / Cursor / OpenWebUI snippets)
 * plus per-endpoint scoped API key management (create, rotate, revoke).
 */
export function OpenAiApiKeysPanel({ endpoint, canManage }) {
    const [keys, setKeys] = useState([]);
    const [loading, setLoading] = useState(canManage);
    const [error, setError] = useState(null);
    const [freshSecret, setFreshSecret] = useState(null);
    const [name, setName] = useState('');
    const [rpmLimit, setRpmLimit] = useState('');
    const [creating, setCreating] = useState(false);
    const [snippetTab, setSnippetTab] = useState('curl');

    const baseUrl =
        typeof window !== 'undefined' && window.location?.origin
            ? `${window.location.origin}/api/v1`
            : 'https://xgpu.00x097.com/api/v1';
    const modelName = endpoint.name;
    const displayKey = freshSecret || 'xgpu_ep_<YOUR_ENDPOINT_KEY>';

    const loadKeys = useCallback(async () => {
        if (!canManage) return;
        setLoading(true);
        setError(null);
        try {
            setKeys(await endpoints.keys.list(endpoint.id));
        } catch (err) {
            setError(errorText(err));
        } finally {
            setLoading(false);
        }
    }, [endpoint.id, canManage]);

    useEffect(() => {
        loadKeys();
    }, [loadKeys]);

    const handleCreate = async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setCreating(true);
        setError(null);
        try {
            const payload = { name: name.trim() };
            if (rpmLimit && Number(rpmLimit) > 0) payload.rpm_limit = Number(rpmLimit);
            const created = await endpoints.keys.create(endpoint.id, payload);
            setFreshSecret(created.api_key);
            setName('');
            setRpmLimit('');
            await loadKeys();
        } catch (err) {
            setError(errorText(err));
        } finally {
            setCreating(false);
        }
    };

    const handleRotate = async (keyRow) => {
        if (!confirmed(`Rotate API key "${keyRow.name}"? The old secret stops working immediately.`)) return;
        setError(null);
        try {
            const rotated = await endpoints.keys.rotate(endpoint.id, keyRow.id);
            setFreshSecret(rotated.api_key);
            await loadKeys();
        } catch (err) {
            setError(errorText(err));
        }
    };

    const handleRevoke = async (keyRow) => {
        if (!confirmed(`Revoke API key "${keyRow.name}"? Any client using it will receive HTTP 401.`)) return;
        setError(null);
        try {
            await endpoints.keys.revoke(endpoint.id, keyRow.id);
            await loadKeys();
        } catch (err) {
            setError(errorText(err));
        }
    };

    const snippets = {
        curl: `curl ${baseUrl}/chat/completions \\
  -H "Authorization: Bearer ${displayKey}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${modelName}",
    "messages": [{"role": "user", "content": "Hello from OpenAI client!"}],
    "stream": true
  }'`,
        python: `from openai import OpenAI

client = OpenAI(
    base_url="${baseUrl}",
    api_key="${displayKey}",
)

resp = client.chat.completions.create(
    model="${modelName}",
    messages=[{"role": "user", "content": "Explain speculative decoding in 2 sentences."}],
)
print(resp.choices[0].message.content)`,
        clients: `# Cursor / Continue / OpenWebUI / LangChain settings:
Base URL: ${baseUrl}
API Key:  ${displayKey}
Model:    ${modelName}

# Auto-discovery endpoint (supported by OpenWebUI, Continue, Cursor):
GET ${baseUrl}/models`,
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <section className="xg-card" style={{ padding: '0.85rem 1rem' }}>
                <h4 style={{ marginTop: 0 }}>OpenAI-compatible endpoint</h4>
                <p className="xg-help" style={{ marginTop: 0 }}>
                    Connect Cursor, Continue, OpenWebUI, LangChain, or the official OpenAI SDK directly using{' '}
                    <code>/v1/models</code>, <code>/v1/chat/completions</code>, <code>/v1/completions</code>, or{' '}
                    <code>/v1/embeddings</code>.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span className="xg-help" style={{ minWidth: 80 }}>Base URL:</span>
                        <code>{baseUrl}</code>
                        <CopyButton value={baseUrl} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span className="xg-help" style={{ minWidth: 80 }}>Model ID:</span>
                        <code>{modelName}</code>
                        <CopyButton value={modelName} />
                    </div>
                </div>

                <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.45rem', flexWrap: 'wrap' }}>
                    {[
                        ['curl', 'cURL (SSE)'],
                        ['python', 'Python (openai SDK)'],
                        ['clients', 'Cursor / OpenWebUI / Continue'],
                    ].map(([id, label]) => (
                        <button
                            key={id}
                            type="button"
                            className={snippetTab === id ? 'primary-button' : 'update-button'}
                            onClick={() => setSnippetTab(id)}
                            style={{ fontSize: '0.82rem', padding: '0.25rem 0.65rem' }}
                        >
                            {label}
                        </button>
                    ))}
                    <div style={{ marginLeft: 'auto' }}>
                        <CopyButton value={snippets[snippetTab]} label="Copy snippet" />
                    </div>
                </div>
                <pre className="code-block" style={{ margin: 0, overflowX: 'auto' }}>
                    {snippets[snippetTab]}
                </pre>
            </section>

            <section className="xg-card" style={{ padding: '0.85rem 1rem' }}>
                <h4 style={{ marginTop: 0 }}>Scoped Endpoint API Keys</h4>
                <p className="xg-help" style={{ marginTop: 0 }}>
                    Keys issued here (<code>xgpu_ep_...</code>) are strictly scoped to <code>inference:invoke</code> on{' '}
                    <strong>{endpoint.name}</strong> only — they cannot access datasets, jobs, or other endpoints.
                </p>

                {error && <Message type="error">{error}</Message>}
                {freshSecret && (
                    <div style={{ marginBottom: '0.75rem' }}>
                        <SecretReveal
                            label="New Endpoint API Key (shown once — copy it now)"
                            value={freshSecret}
                            onDismiss={() => setFreshSecret(null)}
                        />
                    </div>
                )}

                {canManage ? (
                    <>
                        <form
                            onSubmit={handleCreate}
                            style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}
                        >
                            <input
                                type="text"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="Key label (e.g. cursor-laptop, openwebui)"
                                required
                                maxLength={128}
                                style={{ flex: '1 1 220px' }}
                            />
                            <input
                                type="number"
                                value={rpmLimit}
                                onChange={(e) => setRpmLimit(e.target.value)}
                                placeholder="RPM limit (optional)"
                                min={1}
                                max={100000}
                                style={{ width: 160 }}
                            />
                            <button type="submit" className="primary-button" disabled={creating || !name.trim()}>
                                <i className="fas fa-key" aria-hidden="true" /> {creating ? 'Generating…' : 'Generate API Key'}
                            </button>
                        </form>

                        {loading ? (
                            <p className="xg-help">Loading endpoint keys…</p>
                        ) : keys.length === 0 ? (
                            <p className="xg-help">No endpoint API keys yet. Generate one above to connect external OpenAI clients.</p>
                        ) : (
                            <div className="table-scroll">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>Name</th>
                                            <th>Prefix</th>
                                            <th>Status</th>
                                            <th>Requests</th>
                                            <th>Last used</th>
                                            <th>Created</th>
                                            <th aria-label="Actions" />
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {keys.map((k) => {
                                            const revoked = Boolean(k.revoked_at);
                                            return (
                                                <tr key={k.id}>
                                                    <td>
                                                        <strong>{k.name}</strong>
                                                        {k.rpm_limit ? (
                                                            <div className="xg-help" style={{ fontSize: '0.76rem' }}>
                                                                {k.rpm_limit} RPM
                                                            </div>
                                                        ) : null}
                                                    </td>
                                                    <td>
                                                        <code>{k.key_prefix}…</code>
                                                    </td>
                                                    <td>
                                                        <Badge tone={revoked ? 'neutral' : 'success'}>
                                                            {revoked ? 'Revoked' : 'Active'}
                                                        </Badge>
                                                    </td>
                                                    <td>{k.request_count ?? 0}</td>
                                                    <td>{k.last_used_at ? formatAgo(k.last_used_at) : 'never'}</td>
                                                    <td>{formatDate(k.created_at)}</td>
                                                    <td className="cell-actions">
                                                        {!revoked && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    className="update-button"
                                                                    onClick={() => handleRotate(k)}
                                                                >
                                                                    Rotate
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="delete-button"
                                                                    onClick={() => handleRevoke(k)}
                                                                >
                                                                    Revoke
                                                                </button>
                                                            </>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </>
                ) : (
                    <p className="xg-help">Endpoint management permissions are required to issue or revoke API keys.</p>
                )}
            </section>
        </div>
    );
}

export default OpenAiApiKeysPanel;
