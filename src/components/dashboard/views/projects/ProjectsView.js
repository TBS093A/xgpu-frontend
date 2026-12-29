// Organizations and projects (tenancy): the project list, and per project its usage & quotas,
// budget, members, secrets and service accounts.
import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { organizations, projects } from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { useResource } from '../../../../hooks/useResource';
import { resources } from '../../../../redux/resources';
import { selectCurrentUser } from '../../../../redux/authSlice';
import { formatDate } from '../../../../utils/format';
import { FilterSelect, ResourceList } from '../../../ResourceList';
import { Badge, DetailRows, Modal, Tabs, errorText } from '../../../ui';
import { useSelection } from '../../DashboardContext';
import { useModal } from '../../common';
import { OrganizationForm, ProjectForm, useGroupOptions } from './ProjectForms';
import { BudgetSection, MembersSection, QuotasSection, SecretsSection, ServiceAccountsSection } from './ProjectSections';

const ADMIN_ROLES = ['ADMIN', 'SUPER_ADMIN'];
const MANAGER_ROLES = ['OWNER', 'ADMIN'];

/** Owner, a project OWNER / ADMIN member or a platform admin may manage the project. */
function useProjectManager(project, members) {
    const user = useSelector(selectCurrentUser);
    if (!user) return false;
    if (ADMIN_ROLES.includes(user.role) || project.owner_id === user.id) return true;
    return (members || []).some((member) => member.user_id === user.id && MANAGER_ROLES.includes(member.role));
}

/** The group of a project, and a select to move it for its managers. */
function GroupRow({ project, canManage, groupOptions, onChanged }) {
    const [error, setError] = useState(null);
    const options = groupOptions(project.organization_id);
    const name = options.find((option) => option.value === String(project.group_id || ''))?.label;
    if (!canManage) return name || (project.group_id ? `#${project.group_id}` : 'No group');
    const move = async (value) => {
        setError(null);
        try {
            onChanged(await projects.setGroup(project.id, value ? Number(value) : null));
        } catch (err) {
            setError(errorText(err));
        }
    };
    return (
        <>
            <select value={project.group_id ? String(project.group_id) : ''} onChange={(event) => move(event.target.value)} aria-label="Group">
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
            {error && <Badge tone="danger">{error}</Badge>}
        </>
    );
}

function ProjectDetails({ project, organizationName, groupOptions, onChanged }) {
    const [tab, setTab] = useState('usage');
    const members = useAsync(() => projects.members.list(project.id), [project.id]);
    const canManage = useProjectManager(project, members.data);
    const tabs = [
        { id: 'usage', label: 'Usage & quotas' },
        { id: 'budget', label: 'Budget' },
        { id: 'members', label: 'Members', count: members.data?.length },
        { id: 'secrets', label: 'Secrets' },
        { id: 'accounts', label: 'Service accounts' },
    ];
    return (
        <>
            <h3>
                {project.name} <code>{project.slug}</code>
            </h3>
            <DetailRows
                rows={[
                    ['Organization', organizationName],
                    ['Group', <GroupRow key="group" project={project} canManage={canManage} groupOptions={groupOptions} onChanged={onChanged} />],
                    ['Description', project.description || '-'],
                    ['Max priority', project.max_priority ?? 'default'],
                    ['Max guest tasks', project.max_guest_tasks ?? 'default'],
                    ['Created', formatDate(project.created_at)],
                ]}
            />
            <Tabs tabs={tabs} active={tab} onChange={setTab} label="Project sections" />
            <div className="tab-panel">
                {tab === 'usage' && <QuotasSection project={project} canManage={canManage} onProjectChanged={onChanged} />}
                {tab === 'budget' && <BudgetSection project={project} canManage={canManage} />}
                {tab === 'members' && <MembersSection project={project} canManage={canManage} members={members} />}
                {tab === 'secrets' && <SecretsSection project={project} canManage={canManage} />}
                {tab === 'accounts' && <ServiceAccountsSection project={project} canManage={canManage} />}
            </div>
        </>
    );
}

const ProjectsDashboard = () => {
    const [selectedId, select] = useSelection();
    const list = useResource(resources.projects, { selectedId });
    const orgs = useAsync(() => organizations.list({ page: 1, limit: 1000 }).then((page) => page.items), []);
    const groupOptions = useGroupOptions();
    const { modal, open, close } = useModal();

    const orgItems = orgs.data || [];
    const orgName = (id) => orgItems.find((org) => org.id === id)?.name || `#${id}`;
    const orgOptions = orgItems.map((org) => ({ value: String(org.id), label: `${org.name} (${org.slug})` }));
    const currentOrg = list.query.filters.organization_id || '';

    const columns = [
        { label: 'Name', value: (project) => project.name },
        { label: 'Slug', value: (project) => project.slug },
        { label: 'Organization', value: (project) => orgName(project.organization_id) },
        {
            label: 'Group',
            value: (project) =>
                groupOptions(project.organization_id).find((option) => option.value === String(project.group_id || ''))?.label || '-',
        },
        { label: 'Created', value: (project) => formatDate(project.created_at) },
    ];

    const toolbar = (
        <>
            {orgOptions.length > 1 && (
                <FilterSelect resource={list} name="organization_id" options={orgOptions} allLabel="All organizations" label="Filter by organization" />
            )}
            <button type="button" className="xg-btn xg-btn--secondary" onClick={() => open('organization')}>
                <i className="fas fa-building" aria-hidden="true" /> New organization
            </button>
        </>
    );

    const noOrganization = orgs.data && orgItems.length === 0;

    return (
        <>
            <ResourceList
                title="Projects"
                resource={list}
                columns={columns}
                selectedId={selectedId}
                onSelect={select}
                toolbar={toolbar}
                renderDetails={(project) => (
                    <ProjectDetails
                        key={project.id}
                        project={project}
                        organizationName={orgName(project.organization_id)}
                        groupOptions={groupOptions}
                        onChanged={list.upserted}
                    />
                )}
                onCreate={noOrganization ? undefined : () => open('project')}
                createLabel="New Project"
                emptyText={noOrganization ? 'No organization yet.' : 'No projects yet.'}
                emptyIcon="fa-diagram-project"
                emptyHint={
                    noOrganization
                        ? 'Create an organization first: it holds the projects, their members and budgets.'
                        : 'A project groups jobs, members, quotas, a budget and secrets.'
                }
            />
            {modal && (
                <Modal onClose={close} label={modal.type === 'organization' ? 'New organization' : 'New project'}>
                    {modal.type === 'organization' && (
                        <OrganizationForm
                            onCreated={() => {
                                close();
                                orgs.reload();
                            }}
                        />
                    )}
                    {modal.type === 'project' && (
                        <ProjectForm
                            organizationOptions={orgOptions}
                            defaultOrganization={currentOrg}
                            groupOptions={groupOptions}
                            onCreated={(project) => {
                                close();
                                list.refresh();
                                select(project.id);
                            }}
                        />
                    )}
                </Modal>
            )}
        </>
    );
};

export default ProjectsDashboard;
