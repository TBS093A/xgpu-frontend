import React, { useEffect, useRef, useState } from 'react';
import { plugins } from '../../../../services';
import { acceptsInput, sameGrant, writable } from './framePolicy';
import { Message, Modal, Skeleton } from '../../../ui';
import { submitOperation, usePageOperations } from '../PageOperations';

// Only this constant bootstrap runs before the frame receives its private MessagePort.
// The plugin source is sent as data, never interpolated into host HTML or evaluated here.
const bootstrap = `
addEventListener('message', function init(event) {
    if (event.source !== parent || !event.ports[0]) return;
    removeEventListener('message', init);
    const port = event.ports[0];
    const pending = new Map();
    let sequence = 0;
    port.onmessage = ({ data }) => {
        const waiter = pending.get(data.id);
        if (!waiter) return;
        pending.delete(data.id);
        if (data.ok) waiter.resolve(data.output);
        else waiter.reject(new Error('Operation unavailable'));
    };
    function request(kind, name, input) {
        return new Promise((resolve, reject) => {
            const id = ++sequence;
            pending.set(id, { resolve, reject });
            port.postMessage({ id, kind, name, input });
        });
    }
    window.xgpu = Object.freeze({
        context: event.data.context,
        openLink: url => request('external', '', url),
        readScope: () => request('scope', event.data.context?.scopeOperation, {}),
        read: (name, input = {}) => request('read', name, input),
        requestWrite: (name, input = {}) => request('write', name, input)
    });
    const script = document.createElement('script');
    script.textContent = event.data.source;
    addEventListener('securitypolicyviolation', (e) => {
        if (e.blockedURI === 'inline' && e.effectiveDirective.startsWith('script')) port.postMessage({ failed: true });
    });
    addEventListener('error', () => port.postMessage({ failed: true }), { once: true });
    document.body.append(script);
    port.postMessage({ ready: true });
});
`;

function frameDocument(hash) {
    const nonce = btoa(String.fromCharCode(...window.crypto.getRandomValues(new Uint8Array(24))));
    const policy = "default-src 'none'; script-src 'nonce-" + nonce + "' 'sha256-" + hash +
        "'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'";
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"></head><body><script nonce="${nonce}">${bootstrap}</script></body></html>`;
}

function canRead(ops, name) {
    const op = ops.operation(name);
    return op?.mode === 'sync' && op.mutating === false;
}

function githubLink(value) {
    if (typeof value !== 'string' || value.length > 1024 || value.split('/').some(v => v === '..' || v === '.')) return false;
    return /^https:\/\/github\.com\/[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+(?:\/(?:pull\/\d+|actions\/runs\/\d+|tree\/[a-zA-Z0-9_./-]+))?$/.test(value);
}

export default function PluginFrame({ props, children }) {
    const ops = usePageOperations();
    const [failed, setFailed] = useState(false);
    const [doc, setDoc] = useState(null);
    const [external, setExternal] = useState('');
    const [review, setReview] = useState(null);
    const [ready, setReady] = useState(false);
    const link = useRef(null);
    const host = useRef(ops);
    host.current = ops;
    const { operation, frame } = props;
    const needsProject = frame.version === 2 && !ops.projectId && !ops.aggregate;
    const grants = JSON.stringify(props.actions || []);
    const permissions = JSON.stringify(props.operations || []);

    useEffect(() => {
        if (failed || needsProject) return undefined;
        let active = true;
        let cancel;
        const confirm = (proposal) => new Promise(resolve => {
            const timeout = setTimeout(() => finish(false), 60000);
            function finish(accepted) {
                clearTimeout(timeout);
                cancel = null;
                if (active) setReview(null);
                resolve(accepted);
            }
            cancel = () => finish(false);
            setReview({ ...proposal, finish });
        });
        const timer = setTimeout(() => active && setFailed(true), 20000);
        const load = async () => {
            const operations = JSON.parse(permissions);
            const writes = frame.version === 2 ? JSON.parse(grants).map(a => a.operation) : [];
            if (![1, 2].includes(frame.version) || writes.some(name => !writable(host.current.operation(name))) || !/^[a-zA-Z0-9+/]{43}=$/.test(frame.sha256) ||
                !canRead(host.current, operation) || !Array.isArray(operations) ||
                !operations.every((name) => typeof name === 'string' && canRead(host.current, name))) {
                throw new Error('Unsupported plugin frame');
            }
            const { script } = await host.current.read(operation, {});
            if (typeof script !== 'string' || script.length > 262144) throw new Error('Invalid bundle');
            if (!active) return;
            const channel = new MessageChannel();
            const allowed = new Set(operations);
            let busy = false;
            let calls = [];
            link.current = { channel, script, started: false };
            channel.port1.onmessage = async ({ data }) => {
                if (!active || !data) return;
                if (data.failed) return setFailed(true);
                if (data.ready) {
                    clearTimeout(timer);
                    setReady(true);
                    return;
                }
                const { id, name, input, kind } = data;
                const write = kind === 'write';
                const snapshot = host.current;
                const op = snapshot.operation(name);
                const deny = () => channel.port1.postMessage({ id, ok: false });
                if (!Number.isSafeInteger(id) || busy) return deny();
                if (kind === 'external') {
                    if (frame.version !== 2 || !githubLink(input)) return deny();
                    setExternal(current => current || input);
                    return channel.port1.postMessage({id,ok:true,output:{}});
                }
                if (!acceptsInput(op, input)) return deny();
                if (write) {
                    if (!writes.includes(name) || !writable(op) || !snapshot.projectId) return deny();
                } else if (kind === 'scope') {
                    if (!snapshot.aggregate || name !== props.scopeOperation || !allowed.has(name) || !canRead(snapshot,name)) return deny();
                } else if (snapshot.aggregate || kind !== 'read' || !allowed.has(name) || !canRead(snapshot, name)) return deny();
                const now = Date.now();
                calls = calls.filter((t) => t > now - 60000);
                if (calls.length >= 30) return deny();
                busy = true;
                try {
                    calls.push(now);
                    if (kind === 'scope') {
                        const items = [];
                        for (const { id: pid, ...labels } of snapshot.scope) {
                            if (!active) return;
                            try {
                                const record = await submitOperation(name, {}, pid);
                                items.push({ ...labels, output: record.output_payload });
                            } catch { items.push({ ...labels, failed: true }); }
                        }
                        if (active) channel.port1.postMessage({id,ok:true,output:items});
                    } else if (write) {
                        const accepted = await confirm({ name, input, op, plugin: snapshot.plugin, project: snapshot.projectId });
                        if (!active) return;
                        if (!accepted) return deny();
                        const installed = await plugins.list();
                        if (!active) return;
                        if (host.current.projectId !== snapshot.projectId || !sameGrant(snapshot, installed, name)) return deny();
                        const key = Array.from(window.crypto.getRandomValues(new Uint8Array(16)),
                            b => b.toString(16).padStart(2, '0')).join('');
                        const result = await snapshot.submit(name, input, key);
                        if (!active) return;
                        if (result.status !== 'SUCCEEDED') return deny();
                        snapshot.refresh();
                        channel.port1.postMessage({ id, ok: true, output: { status: result.status } });
                    } else {
                        const result = await snapshot.submit(name, input);
                        if (active) channel.port1.postMessage({ id, ok: true, output: result.output_payload ?? {} });
                    }
                } catch {
                    if (active) deny();
                } finally {
                    busy = false;
                }
            };
            setDoc(frameDocument(frame.sha256));
        };
        load().catch(() => active && setFailed(true));
        return () => {
            active = false;
            cancel?.();
            clearTimeout(timer);
            link.current?.channel.port1.close();
            link.current = null;
        };
    }, [props.scopeOperation, failed, frame.sha256, frame.version, operation, permissions, grants, needsProject]);

    if (needsProject) return <Message>Choose a project to use these controls.</Message>;
    if (failed) return <><Message type="warning">Custom view unavailable. Showing standard controls.</Message>{children}</>;
    return <>
        {external && <Modal label="Open GitHub link" onClose={() => setExternal('')}>
            <h2>Open GitHub link</h2>
            <p style={{overflowWrap:'anywhere'}}><a href={external} target="_blank" rel="noopener noreferrer" onClick={()=>setExternal('')}>{external}</a></p>
            <button type="button" className="xg-btn xg-btn--secondary" onClick={()=>setExternal('')}>Cancel</button>
        </Modal>}
        {review && <Modal label="Review plugin request" onClose={() => review.finish(false)}>
            <h2>Review plugin request</h2>
            <p><strong>{review.plugin.plugin_id}</strong> · {review.plugin.version} · Project {ops.scope?.[0]?.project || '#' + review.project}</p>
            <p>{review.op.summary}</p>
            <dl style={{ display:'grid', gridTemplateColumns:'minmax(90px, 30%) 1fr', gap:8, maxHeight:'36vh', overflow:'auto' }}>
                {Object.entries(review.input).map(([field, value]) => <React.Fragment key={field}>
                    <dt>{review.op.input_schema?.properties?.[field]?.title || field.replaceAll('_',' ')}</dt>
                    <dd style={{ margin:0, overflowWrap:'anywhere', whiteSpace:'pre-wrap' }}>{String(value)}</dd>
                </React.Fragment>)}
            </dl>
            <small>{review.name}</small>
            <div className="xg-btn-row">
                <button className="xg-btn xg-btn--secondary" type="button" onClick={() => review.finish(false)}>Cancel</button>
                <button className="xg-btn" type="button" onClick={() => review.finish(true)}>Approve once</button>
            </div>
        </Modal>}
        {!ready && <Skeleton lines={4} />}
        {doc && <iframe title={frame.title || 'Plugin view'} sandbox="allow-scripts" referrerPolicy="no-referrer"
            allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
            srcDoc={doc} style={{ width: '100%', border: 0, height: Math.min(1400, Math.max(300, Number(frame.height) || 750)) }}
            onLoad={(event) => {
                const current = link.current;
                if (!current || current.started) return setFailed(true);
                current.started = true;
                event.currentTarget.contentWindow.postMessage({ source: current.script, context: props.hierarchy ? { view: props.view, aggregate: ops.aggregate, scopeOperation: props.scopeOperation, project: ops.scope?.[0]?.project, group: ops.scope?.[0]?.group, organization: ops.scope?.[0]?.organization, enabled: (props.integrations || []).filter(id => ops.enabled?.includes(id)) } : undefined }, '*', [current.channel.port2]);
            }} />}
    </>;
}
