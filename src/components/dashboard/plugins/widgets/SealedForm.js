import React, { useState } from 'react';
import { Message } from '../../../ui';
import { usePageOperations } from '../PageOperations';

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const encode = (text) => new TextEncoder().encode(text);

// Operation history must only ever receive the envelope, including on failure.
export async function seal(values, challenge) {
    const subtle = window.crypto.subtle;
    const publicKey = await subtle.importKey('spki', Uint8Array.from(atob(challenge.spki), (c) => c.charCodeAt(0)),
        { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
    const key = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const data = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encode(challenge.id) },
        key, encode(JSON.stringify(values)));
    const wrapped = await subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, await subtle.exportKey('raw', key));
    return { challenge: challenge.id, wrapped: b64(wrapped), nonce: b64(iv), ciphertext: b64(data) };
}

export default function SealedForm({ spec, operation }) {
    const ops = usePageOperations();
    const [variant, setVariant] = useState(Object.keys(spec.variants)[0]);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(null);
    const messages = spec.messages || {};
    if (!ops.operation(spec.challenge)) return <Message type="warning">Encryption operation unavailable.</Message>;
    if (!ops.projectId) return <Message>{messages.project || 'Choose a project.'}</Message>;
    if (typeof window === 'undefined' || !window.isSecureContext || !window.crypto?.subtle) {
        return <Message type="warning">Open XGPU over HTTPS or localhost to use encrypted forms.</Message>;
    }

    async function submit(event) {
        event.preventDefault();
        if (busy) return;
        const form = event.currentTarget;
        setBusy(true);
        setMessage(null);
        try {
            const values = Object.fromEntries(new FormData(form));
            const challenge = await ops.submit(spec.challenge, { project_id: Number(ops.projectId) });
            const envelope = await seal(values, challenge.output_payload);
            const result = await ops.submit(operation, { project_id: Number(ops.projectId), ...envelope });
            if (result.status !== 'SUCCEEDED') throw new Error();
            form.reset();
            setMessage(<Message type="success">{messages.success || 'Submission completed.'}</Message>);
            ops.refresh();
        } catch {
            setMessage(<Message type="warning">{messages.error || 'Submission failed. Check the values and try again.'}</Message>);
        } finally {
            form.querySelectorAll('[data-secret]').forEach((input) => { input.value = ''; });
            setBusy(false);
        }
    }

    return (
        <form className="form operation-form" autoComplete="off" onSubmit={submit}>
            <fieldset disabled={busy} style={{ border: 0, padding: 0, display: 'grid', gap: '0.8rem' }}>
                <label className="xg-label">{spec.label}
                    <select className="status-filter" name={spec.selector} value={variant}
                        onChange={(e) => { setVariant(e.target.value); setMessage(null); }}>
                        {Object.keys(spec.variants).map((v) => <option value={v} key={v}>{v.toUpperCase()}</option>)}
                    </select>
                </label>
                {[...spec.fields, ...spec.variants[variant]].map((field) => (
                    <label className="xg-label" key={variant + field.name}>{field.label}
                        <input className="xg-input" name={field.name} required={!field.optional}
                            type={field.secret ? 'password' : field.type || 'text'} autoComplete={field.secret ? 'new-password' : 'off'}
                            data-secret={field.secret || undefined} defaultValue={field.default} min={0} maxLength={8192} />
                    </label>
                ))}
                <div className="xg-btn-row"><button type="submit" className="xg-btn">{busy ? 'Verifying…' : spec.submit}</button></div>
            </fieldset>
            {message}
        </form>
    );
}
