import React, { useState } from 'react';
import { WEBHOOK_KINDS, webhooks } from '../../../services';
import { useAsync } from '../../../hooks/useAsync';
import { formatAgo } from '../../../utils/format';
import { rules, validator } from '../../../utils/validation';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { AsyncTable } from '../../DataTable';
import { Badge, Message, Modal, SecretReveal, confirmed } from '../../ui';
import { useActionRunner, useModal } from '../common';

const FALLBACK_EVENTS = [
    { event: 'job.succeeded', label: 'Job Succeeded', description: 'Dispatched when a GPU job completes successfully.' },
    { event: 'job.failed', label: 'Job Failed', description: 'Dispatched when a GPU job fails after retries.' },
    { event: 'storage.alert', label: 'Storage Alert', description: 'Dispatched when MinIO capacity crosses threshold or auto-cleanup runs.' },
    { event: 'node.offline', label: 'Node Offline', description: 'Dispatched when a GPU worker misses heartbeats.' },
    { event: 'endpoint.unhealthy', label: 'Endpoint Unhealthy', description: 'Dispatched when an inference endpoint loses healthy replicas.' },
];

const KIND_TONE = {
    discord: 'info',
    slack: 'success',
    generic: 'neutral',
};

const validateWebhook = validator({
    name: [rules.required],
    url: [
        rules.required,
        (value) => (/^https?:\/\/.+/i.test(String(value || '').trim()) ? null : 'Must start with http:// or https://'),
    ],
});

function CreateWebhookForm({ catalog, onCreated }) {
    const form = useForm(
        {
            name: '',
            kind: 'discord',
            url: '',
            signing_secret: '',
        },
        validateWebhook,
    );
    const [selectedEvents, setSelectedEvents] = useState(['job.failed', 'storage.alert']);

    const toggleEvent = (ev) => {
        setSelectedEvents((prev) => (prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev]));
    };

    const submit = async () => {
        const payload = {
            name: form.values.name.trim(),
            kind: form.values.kind,
            url: form.values.url.trim(),
            events: selectedEvents,
        };
        if (form.values.kind === 'generic' && form.values.signing_secret.trim()) {
            payload.signing_secret = form.values.signing_secret.trim();
        }
        onCreated(await webhooks.create(payload));
    };

    const placeholderUrl =
        form.values.kind === 'discord'
            ? 'https://discord.com/api/webhooks/...'
            : form.values.kind === 'slack'
              ? 'https://hooks.slack.com/services/...'
              : 'https://example.com/webhooks/xgpu';

    return (
        <Form
            title="NEW ALERT WEBHOOK"
            onSubmit={submit}
            submitLabel="CREATE WEBHOOK"
            disabled={!form.isValid || selectedEvents.length === 0}
        >
            <Field {...form.field('name')} label="NAME" placeholder="Ops Discord Alerts" />
            <Field {...form.field('kind')} label="CHANNEL FORMAT" type="select" options={WEBHOOK_KINDS} />
            <Field {...form.field('url')} label="WEBHOOK URL" type="url" placeholder={placeholderUrl} />
            {form.values.kind === 'generic' && (
                <Field
                    {...form.field('signing_secret')}
                    label="HMAC-SHA256 SIGNING SECRET (OPTIONAL)"
                    type="password"
                    placeholder="Leave blank to auto-generate a secure secret"
                    help="Sent as X-XGPU-Signature: sha256=<hex> on every delivery."
                />
            )}
            <div className="form-group">
                <label>SUBSCRIBED EVENTS</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.35rem' }}>
                    {catalog.map((item) => (
                        <label
                            key={item.event}
                            style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', cursor: 'pointer', fontWeight: 'normal' }}
                        >
                            <input
                                type="checkbox"
                                checked={selectedEvents.includes(item.event)}
                                onChange={() => toggleEvent(item.event)}
                            />
                            <span>
                                <strong>{item.label}</strong> <code>{item.event}</code>
                                {item.description && (
                                    <>
                                        <br />
                                        <small style={{ opacity: 0.75 }}>{item.description}</small>
                                    </>
                                )}
                            </span>
                        </label>
                    ))}
                </div>
            </div>
        </Form>
    );
}

/** Outbound webhooks (Discord, Slack, Generic HTTP + HMAC-SHA256) in User Settings. */
export function WebhooksSection() {
    const list = useAsync(() => webhooks.list(), []);
    const catalogState = useAsync(() => webhooks.events(), []);
    const catalog = Array.isArray(catalogState.data) && catalogState.data.length > 0 ? catalogState.data : FALLBACK_EVENTS;
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();

    const toggleActive = run(async (wh) => {
        await webhooks.update(wh.id, { is_active: !wh.is_active });
        list.reload();
        return `Webhook "${wh.name}" ${wh.is_active ? 'paused' : 'enabled'}`;
    });

    const sendTest = run(async (wh) => {
        const res = await webhooks.test(wh.id);
        list.reload();
        if (!res.ok) {
            throw new Error(res.error || `Delivery failed (HTTP ${res.status_code ?? 'error'})`);
        }
        return `Test ping delivered to "${wh.name}" (HTTP ${res.status_code})`;
    });

    const removeWebhook = run(async (wh) => {
        if (!confirmed(`Delete webhook "${wh.name}"?`)) return;
        await webhooks.remove(wh.id);
        list.reload();
        return `Webhook "${wh.name}" deleted`;
    });

    return (
        <div className="settings-section settings-section--wide" data-testid="webhooks-section">
            <div className="xg-card__header">
                <h3>Webhooks &amp; Alerts</h3>
                <button type="button" className="xg-btn xg-btn--secondary xg-btn--sm" onClick={() => open('create')}>
                    <i className="fas fa-bell" aria-hidden="true" /> New webhook
                </button>
            </div>
            <p>
                Push real-time notifications to Discord, Slack, or your own HTTPS endpoint (signed with{' '}
                <code>X-XGPU-Signature</code>) when GPU jobs finish, fail, or MinIO storage fills up.
            </p>
            {notice && <Message tone={notice.tone}>{notice.text}</Message>}
            <AsyncTable
                state={list}
                columns={[
                    { label: 'Name', render: (wh) => wh.name },
                    {
                        label: 'Channel',
                        render: (wh) => <Badge tone={KIND_TONE[wh.kind] || 'neutral'}>{wh.kind}</Badge>,
                    },
                    {
                        label: 'Events',
                        render: (wh) => (wh.events || []).join(', '),
                    },
                    {
                        label: 'Last delivery',
                        render: (wh) => {
                            if (!wh.last_triggered_at) return 'never';
                            const code = wh.last_status_code != null ? `HTTP ${wh.last_status_code}` : 'error';
                            return (
                                <span title={wh.last_error || ''}>
                                    {code} ({formatAgo(wh.last_triggered_at)})
                                </span>
                            );
                        },
                    },
                    {
                        label: 'State',
                        render: (wh) => (wh.is_active ? <Badge tone="success">active</Badge> : <Badge>paused</Badge>),
                    },
                ]}
                actions={(wh) => [
                    { label: 'Send test', icon: 'fa-paper-plane', onClick: () => sendTest(wh) },
                    {
                        label: wh.is_active ? 'Pause' : 'Enable',
                        icon: wh.is_active ? 'fa-pause' : 'fa-play',
                        onClick: () => toggleActive(wh),
                    },
                    {
                        label: 'Delete',
                        icon: 'fa-trash',
                        className: 'delete-button',
                        onClick: () => removeWebhook(wh),
                    },
                ]}
                empty={{
                    icon: 'fa-bell',
                    title: 'No webhooks configured.',
                    text: 'Add a Discord, Slack, or generic HTTP webhook to receive job and storage alerts.',
                }}
            />
            {modal && (
                <Modal onClose={close} label="Webhook">
                    {modal.type === 'create' && (
                        <CreateWebhookForm
                            catalog={catalog}
                            onCreated={(created) => {
                                list.reload();
                                if (created.signing_secret) {
                                    open('reveal', created);
                                } else {
                                    close();
                                }
                            }}
                        />
                    )}
                    {modal.type === 'reveal' && (
                        <SecretReveal title={`WEBHOOK SIGNING SECRET: ${modal.item.name}`} value={modal.item.signing_secret}>
                            <p>Verify incoming deliveries using HMAC-SHA256 over the raw request body:</p>
                            <pre className="code-block">X-XGPU-Signature: sha256=&lt;hmac_sha256_hex&gt;</pre>
                        </SecretReveal>
                    )}
                </Modal>
            )}
        </div>
    );
}

export default WebhooksSection;
