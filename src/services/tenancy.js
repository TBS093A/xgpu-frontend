// Organizations, projects and what belongs to a project: members, service accounts, quotas,
// budget and secrets; personal access tokens of the signed-in user.
import client, { data } from './client';
import { createListResource } from './resource';

export const PROJECT_ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'];
export const SECRET_KINDS = ['GENERIC', 'ENV_VAR', 'REGISTRY_CREDENTIALS', 'CLOUD_IDENTITY'];
export const BUDGET_POLICIES = ['NOTIFY_ONLY', 'BLOCK_NEW_JOBS', 'CHECKPOINT_AND_STOP'];
export const LIMIT_REDUCTION_POLICIES = ['ALLOW_EXISTING_BLOCK_NEW', 'PREEMPT_EXCESS'];
/** Scopes a personal access token may carry (KNOWN_SCOPES of the backend, checked per endpoint). */
export const TOKEN_SCOPES = [
    'jobs:submit',
    'jobs:read',
    'jobs:cancel',
    'datasets:read',
    'datasets:write',
    'models:read',
    'models:write',
    'servers:read',
    'servers:write',
    'servers:manage',
    'pools:read',
    'pools:manage',
    'projects:read',
    'projects:manage',
    'service_accounts:manage',
    'secrets:read',
    'secrets:manage',
    'audit:read',
    'plugins:read',
    'plugins:invoke',
    'plugins:admin',
    'inference:invoke',
    'endpoints:manage',
];
/** A token for the xgpu CLI / scripts that only reads and submits work. */
export const DEFAULT_TOKEN_SCOPES = ['jobs:submit', 'jobs:read', 'datasets:read', 'models:read'];

/** Slugs of organizations and projects: lower-case letters, digits, . _ - */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;
export const slugify = (name) =>
    name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^[^a-z0-9]+|-+$/g, '');

/** Organization -> Group (a stream of work) -> Project. */
export const organizations = {
    ...createListResource('/organizations'),
    /** The dashboard of one organization: its groups, projects, members, nodes, jobs and spend. */
    overview: (id) => client.get(`/organizations/${encodeURIComponent(id)}/overview`).then(data),
    /** Set or clear soft/hard storage quotas (bytes) for an organization. */
    setStorageQuota: (id, body) => client.patch(`/organizations/${encodeURIComponent(id)}/quota`, body).then(data),
};

const projectPath = (id) => `/projects/${encodeURIComponent(id)}`;

/** The sub-collection `segment` of a project, as a small CRUD helper. */
const projectChild = (segment) => ({
    list: (projectId) => client.get(`${projectPath(projectId)}/${segment}`).then(data),
    create: (projectId, body) => client.post(`${projectPath(projectId)}/${segment}`, body).then(data),
    remove: (projectId, id) => client.delete(`${projectPath(projectId)}/${segment}/${encodeURIComponent(id)}`).then(data),
});

export const projects = {
    ...createListResource('/projects', {
        filter: (project, { organization_id: org }) => !org || String(project.organization_id) === String(org),
    }),
    get: (id) => client.get(projectPath(id)).then(data),
    create: (organizationId, body) =>
        client.post(`/organizations/${encodeURIComponent(organizationId)}/projects`, body).then(data),
    /** Put the project into a group of its organization (`null`: out of any group). */
    setGroup: (id, groupId) => client.put(`${projectPath(id)}/group`, { group_id: groupId }).then(data),

    members: projectChild('members'),
    serviceAccounts: {
        ...projectChild('service-accounts'),
        /** A token of the service account; the token itself is only in this answer. */
        issueToken: (projectId, accountId, body) =>
            client
                .post(`${projectPath(projectId)}/service-accounts/${encodeURIComponent(accountId)}/tokens`, body)
                .then(data),
    },

    quotas: (id) => client.get(`${projectPath(id)}/quotas`).then(data),
    setQuotas: (id, body) => client.put(`${projectPath(id)}/quotas`, body).then(data),
    /** Set or clear soft/hard storage quotas (bytes) for a project. */
    setStorageQuota: (id, body) => client.patch(`${projectPath(id)}/quota`, body).then(data),

    setBudget: (id, body) => client.put(`${projectPath(id)}/budget`, body).then(data),
    evaluateBudget: (id) => client.post(`${projectPath(id)}/budget/evaluate`).then(data),
};

/** Project secrets: values are write-only, the API answers metadata. */
export const secrets = {
    ...projectChild('secrets'),
    rotate: (projectId, secretId, value) =>
        client.post(`${projectPath(projectId)}/secrets/${encodeURIComponent(secretId)}/rotate`, { value }).then(data),
};

export const accessTokens = {
    list: () => client.get('/tokens/pat').then(data),
    /** The token itself is only in this answer. */
    create: (body) => client.post('/tokens/pat', body).then(data),
    revoke: (id) => client.delete(`/tokens/${encodeURIComponent(id)}`).then(data),
};

/** Paged, no detail call: an event is shown from its list row. */
export const auditEvents = { path: '/audit/events', list: (params) => client.get('/audit/events', { params }).then(data) };
