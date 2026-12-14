import React, { useEffect, useState } from 'react';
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
    const [existing, setExisting] = useState([]);
    const [target, setTarget] = useState(null);
    const [selected, setSelected] = useState('');
    const lookup = spec.lookup;
    const profile = existing.find(row => row[lookup?.key] === selected);
    useEffect(() => {
        if (!lookup || !ops.projectId || ops.operation(lookup.operation)?.mutating !== false) return;
        let active = true;
        ops.read(lookup.operation, {}).then(data => {
            if (active) {setTarget(data);setExisting((data.items || []).filter(row => row[lookup.revision] > 0));}
        }).catch(() => { if (active) setExisting([]); });
        return () => {active = false;};
    }, [lookup, ops.read, ops.projectId]);
    const messages = spec.messages || {};
    if (!ops.operation(spec.challenge)) return <Message type="warning">Encryption operation unavailable.</Message>;
    if (!ops.projectId) return <Message>{messages.project || 'Choose a project.'}</Message>;
    const secure = typeof window !== 'undefined' && window.isSecureContext && Boolean(window.crypto?.subtle);
    const blocked = !secure || (lookup && !target) || target?.can_manage === false;

    async function submit(event) {
        event.preventDefault();
        if (busy || blocked) return;
        const form = event.currentTarget;
        setBusy(true);
        setMessage(null);
        try {
            const values = Object.fromEntries(new FormData(form));
            if (lookup) {
                values[lookup.field] = profile?.[lookup.revision] || 0;
                values[spec.selector] = variant;
                if (target?.scope_id != null) values.scope_id = target.scope_id;
            }
            const challenge = await ops.submit(spec.challenge, { project_id: Number(ops.projectId) });
            const envelope = await seal(values, challenge.output_payload);
            const result = await ops.submit(operation, { project_id: Number(ops.projectId), ...envelope });
            if (result.status !== 'SUCCEEDED') throw new Error();
            form.reset();
            setSelected("");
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
            {target?.scope_label && <p><strong>{target.scope_label}</strong></p>}
            {target?.can_manage === false && <Message type="warning">{target.reason || 'Insufficient permissions.'}</Message>}
            {!secure && <Message type="warning">Open XGPU over HTTPS or localhost to enter credentials.</Message>}
            <fieldset disabled={busy || blocked} style={{ border: 0, padding: 0, display: 'grid', gap: '0.8rem' }}>
                {lookup && existing.length > 0 && <label className="xg-label">Connection
                    <select className="status-filter" value={selected} onChange={e=>{
                        setSelected(e.target.value);
                        const row = existing.find(item=>item[lookup.key]===e.target.value);
                        if(row) setVariant(row[spec.selector]);
                    }}><option value="">New connection</option>{existing.map(row=><option key={row[lookup.key]} value={row[lookup.key]}>Replace keys · {row[lookup.key]}</option>)}</select>
                </label>}
                <label className="xg-label">{spec.label}
                    <select className="status-filter" disabled={Boolean(profile)} name={spec.selector} value={variant}
                        onChange={(e) => { setVariant(e.target.value); setMessage(null); }}>
                        {Object.keys(spec.variants).map((v) => <option value={v} key={v}>{v.toUpperCase()}</option>)}
                    </select>
                </label>
                {[...spec.fields, ...spec.variants[variant]].map((field) => (
                    <label className="xg-label" key={selected + variant + field.name}>{field.label}
                        <input className="xg-input" name={field.name} required={!field.optional}
                            type={field.secret ? 'password' : field.type || 'text'} autoComplete={field.secret ? 'new-password' : 'off'}
                            data-secret={field.secret || undefined} readOnly={Boolean(profile && field.name === lookup?.identity)}
                            defaultValue={field.secret ? '' : profile?.[field.name === lookup?.identity ? lookup.key : field.name] ?? field.default} min={0} maxLength={8192} />
                    </label>
                ))}
                <div className="xg-btn-row"><button type="submit" className="xg-btn">{busy ? 'Verifying…' : spec.submit}</button></div>
            </fieldset>
            {message}
        </form>
    );
}
