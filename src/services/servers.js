import client, { data } from './client';
import { createResource } from './resource';

const resource = createResource('/servers');

export const SERVER_TYPES = ['RENDER', 'AI'];
export const WORKER_TYPES = ['MASTER', 'SLAVE'];

export const servers = {
    ...resource,

    /** Issues a new agent token; the previous one stops working at once. Shown only in this answer. */
    rotateToken: (id) => client.post(`${resource.itemPath(id)}/token`).then(data),

    /** Recent verification verdicts for attempts run on this node, including rejection reasons. */
    verifications: (id, { rejectedOnly = true, limit = 20 } = {}) =>
        client.get(`${resource.itemPath(id)}/verifications`, { params: { rejected_only: rejectedOnly, limit } }).then(data),
};
