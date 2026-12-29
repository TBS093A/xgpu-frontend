import client, { data } from './client';

export const storageStats = {
    /** Per-section catalog usage (3D models, renders, AI models, datasets) + storage disk capacity. */
    get: (params = {}) => client.get('/storage/stats', { params }).then(data),
};
