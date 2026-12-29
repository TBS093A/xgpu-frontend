import client, { data } from './client';

export const WEBHOOK_KINDS = [
    { value: 'discord', label: 'Discord (Embed)' },
    { value: 'slack', label: 'Slack (Blocks)' },
    { value: 'generic', label: 'Generic HTTP (JSON + HMAC-SHA256)' },
];

export const webhooks = {
    /** List outbound alert webhooks owned by the current user (optional project filter). */
    list: (projectId = null) =>
        client.get('/webhooks', { params: projectId != null ? { project_id: projectId } : {} }).then(data),

    /** List supported event types and descriptions. */
    events: () => client.get('/webhooks/events').then(data),

    /** Create a new webhook. Returns signing_secret once if generated/supplied. */
    create: (payload) => client.post('/webhooks', payload).then(data),

    /** Update name, url, kind, events, or is_active. */
    update: (id, payload) => client.patch(`/webhooks/${encodeURIComponent(id)}`, payload).then(data),

    /** Delete a webhook. */
    remove: (id) => client.delete(`/webhooks/${encodeURIComponent(id)}`).then(data),

    /** Send a live test ping to verify endpoint connectivity and formatting. */
    test: (id) => client.post(`/webhooks/${encodeURIComponent(id)}/test`).then(data),
};
