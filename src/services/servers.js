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

    /** Command a node agent to install/pre-warm a Python runtime, Docker image, or verify tools. */
    provision: (id, payload) => client.post(`${resource.itemPath(id)}/provisions`, payload).then(data),

    /** List recent provisioning directives executed on a node. */
    provisions: (id) => client.get(`${resource.itemPath(id)}/provisions`).then(data),

    /** Poll one provisioning directive by UUID. */
    getProvision: (provisionId) => client.get(`/servers/provisions/${encodeURIComponent(provisionId)}`).then(data),

    /** Auto-discovered network fabrics (subnets, NAT locality, speeds) across visible GPU nodes. */
    networks: () => client.get('/servers/networks').then(data),

    /** Set or clear (null = auto fastest) the preferred shared subnet for distributed workloads. */
    setNetworkPreference: (serverIds, preferredSubnet) =>
        client
            .patch('/servers/networks/preference', {
                server_ids: serverIds,
                preferred_subnet: preferredSubnet || null,
            })
            .then(data),

    /** List all registered workload capabilities grouped by AI, RENDER, and GENERAL. */
    capabilityCatalog: () => client.get('/servers/capabilities/catalog').then(data),

    /** Replace, add/remove, or reset a compute node's workload capabilities. */
    updateCapabilities: (id, payload) =>
        client.patch(`${resource.itemPath(id)}/capabilities`, payload).then(data),

    /** Count ONLINE schedulable workers available to the caller, overall and per workload capability. */
    availability: () => client.get('/servers/availability').then(data),
};
