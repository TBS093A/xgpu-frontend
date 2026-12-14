import React, { useEffect, useRef, useState } from 'react';
import { Message, Skeleton } from '../../../ui';
import { usePageOperations } from '../PageOperations';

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
    window.xgpu = Object.freeze({
        read(name, input = {}) {
            return new Promise((resolve, reject) => {
                const id = ++sequence;
                pending.set(id, { resolve, reject });
                port.postMessage({ id, name, input });
            });
        }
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

export default function PluginFrame({ props, children }) {
    const ops = usePageOperations();
    const [failed, setFailed] = useState(false);
    const [doc, setDoc] = useState(null);
    const [ready, setReady] = useState(false);
    const link = useRef(null);
    const host = useRef(ops);
    host.current = ops;
    const { operation, frame } = props;
    const permissions = JSON.stringify(props.operations || []);

    useEffect(() => {
        if (failed) return undefined;
        let active = true;
        const timer = setTimeout(() => active && setFailed(true), 20000);
        const load = async () => {
            const operations = JSON.parse(permissions);
            if (frame.version !== 1 || !/^[a-zA-Z0-9+/]{43}=$/.test(frame.sha256) ||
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
                const { id, name, input } = data;
                const deny = () => channel.port1.postMessage({ id, ok: false });
                if (!Number.isSafeInteger(id) || busy || !allowed.has(name) || !canRead(host.current, name)) return deny();
                const now = Date.now();
                calls = calls.filter((t) => t > now - 60000);
                if (calls.length >= 30) return deny();
                busy = true;
                try {
                    const schema = host.current.operation(name).input_schema?.properties || {};
                    if (!input || typeof input !== 'object' || Array.isArray(input) ||
                        Object.keys(input).some((k) => k === 'project_id' || !Object.hasOwn(schema, k)) ||
                        JSON.stringify(input).length > 16384) return deny();
                    calls.push(now);
                    const result = await host.current.submit(name, input);
                    if (active) channel.port1.postMessage({ id, ok: true, output: result.output_payload ?? {} });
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
            clearTimeout(timer);
            link.current?.channel.port1.close();
            link.current = null;
        };
    }, [failed, frame.sha256, frame.version, operation, permissions]);

    if (failed) return <><Message type="warning">Custom view unavailable. Showing standard controls.</Message>{children}</>;
    return <>
        {!ready && <Skeleton lines={4} />}
        {doc && <iframe title={frame.title || 'Plugin view'} sandbox="allow-scripts" referrerPolicy="no-referrer"
            allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
            srcDoc={doc} style={{ width: '100%', border: 0, height: Math.min(1400, Math.max(300, Number(frame.height) || 750)) }}
            onLoad={(event) => {
                const current = link.current;
                if (!current || current.started) return setFailed(true);
                current.started = true;
                event.currentTarget.contentWindow.postMessage({ source: current.script }, '*', [current.channel.port2]);
            }} />}
    </>;
}
