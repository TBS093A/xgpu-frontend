// Compute pools: named groups of nodes by workload and region, with an access policy.
import client, { data } from './client';
import { createListResource } from './resource';

export const POOL_WORKLOADS = ['general', 'training', 'inference', 'render'];
export const POOL_ACCESS_POLICIES = ['OPEN', 'RESTRICTED'];

const resource = createListResource('/pools', {
    filter: (pool, { workload_kind: kind }) => !kind || pool.workload_kind === kind,
});
const accessPath = (poolId) => `${resource.itemPath(poolId)}/access`;

export const pools = {
    ...resource,

    assignNodes: (poolId, body) => client.post(`${resource.itemPath(poolId)}/nodes`, body).then(data),
    removeNode: (poolId, serverId) =>
        client.delete(`${resource.itemPath(poolId)}/nodes/${encodeURIComponent(serverId)}`).then(data),
    merge: (targetPoolId, body) => client.post(`${resource.itemPath(targetPoolId)}/merge`, body).then(data),
    access: (poolId) => client.get(accessPath(poolId)).then(data),
    grant: (poolId, body) => client.post(accessPath(poolId), body).then(data),
    revoke: (poolId, accessId) => client.delete(`${accessPath(poolId)}/${encodeURIComponent(accessId)}`).then(data),
};
