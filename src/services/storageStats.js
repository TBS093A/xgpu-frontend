import client, { data } from './client';

export const storageStats = {
    /** Per-section catalog usage, quotas, >85% disk-pressure alerts & reclaimable summary. */
    get: (params = {}) => client.get('/storage/stats', { params }).then(data),
    /** Dry-run preview of stale/unreferenced object storage keys eligible for cleanup. */
    previewCleanup: (params = {}) => client.get('/storage/cleanup/preview', { params }).then(data),
    /** Execute (or dry-run) stale/unreferenced artifact cleanup. */
    runCleanup: (body = {}) => client.post('/storage/cleanup', body).then(data),
};
