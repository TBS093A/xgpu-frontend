// Organizations dashboard: Organization -> Groups (streams of work) -> Projects, with the numbers
// of each project (members, nodes, jobs, 30-day spend against its budget). The organization's owner
// creates groups and projects here and moves projects between groups.
import React from 'react';
import { formatCredits, organizations, projects } from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { Badge, EmptyState, Message, Meter, Modal, Skeleton, StatCard, errorText } from '../../../ui';
import { useDashboard, useSelection } from '../../DashboardContext';
import { useActionRunner, useModal } from '../../common';
import { GroupForm, OrganizationForm, ProjectForm } from '../projects/ProjectForms';

const UNGROUPED = 'ungrouped';

function Stats({ totals, windowDays }) {
    return (
        <div className="overview-stats">
            <StatCard label="Groups / projects" value={`${totals.groups} / ${totals.projects}`} hint="Streams of work and their projects" />
            <StatCard label="Members" value={totals.members} hint="Project memberships" />
            <StatCard label="GPU nodes online" value={`${totals.servers_online} / ${totals.servers}`} hint="Nodes assigned to these projects" />
            <StatCard label="Running jobs" value={totals.jobs_running} hint={`${totals.jobs_pending} waiting in the queue`} />
            <StatCard label="Spend" value={formatCredits(totals.spend_30d)} hint={`Credits, last ${windowDays} days`} />
        </div>
    );
}

function Spend({ project }) {
    const limit = project.budget && Number(project.budget.soft_limit);
    if (!limit) return <span>{formatCredits(project.spend_30d)}</span>;
    return (
        <span className="org-project__spend">
            {formatCredits(project.spend_30d)} / {formatCredits(limit)}
            <Meter value={Number(project.spend_30d)} max={limit} label={`Spend of ${project.name} against its budget`} />
        </span>
    );
}

function ProjectCard({ project, groupOptions, canManage, onMove }) {
    const { open } = useDashboard();
    return (
        <article className="org-project">
            <header className="org-project__header">
                <button type="button" className="link-button org-project__name" onClick={() => open('projects', project.id)}>
                    {project.name}
                </button>
                <code>{project.slug}</code>
            </header>
            {project.description && <p className="org-project__description">{project.description}</p>}
            <dl className="org-project__facts">
                <div>
                    <dt>Members</dt>
                    <dd>{project.member_count}</dd>
                </div>
                <div>
                    <dt>Nodes</dt>
                    <dd>
                        {project.servers_online} / {project.server_count}
                    </dd>
                </div>
                <div>
                    <dt>Jobs</dt>
                    <dd>
                        {project.jobs_running > 0 && <Badge tone="info">{project.jobs_running} running</Badge>}{' '}
                        {project.jobs_pending > 0 && <Badge tone="queued">{project.jobs_pending} queued</Badge>}
                        {!project.jobs_running && !project.jobs_pending && '-'}
                    </dd>
                </div>
                <div>
                    <dt>Spend</dt>
                    <dd>
                        <Spend project={project} />
                    </dd>
                </div>
            </dl>
            {canManage && (
                <label className="org-project__move">
                    <span>Group</span>
                    <select
                        value={project.group_id ? String(project.group_id) : ''}
                        onChange={(event) => onMove(project, event.target.value ? Number(event.target.value) : null)}
                    >
                        {groupOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                </label>
            )}
        </article>
    );
}

function GroupSection({ id, title, description, meta, items, canManage, onNewProject, children }) {
    return (
        <section className="xg-card org-group" aria-labelledby={`org-group-${id}`}>
            <div className="xg-card__header">
                <div>
                    <h2 className="xg-card__title" id={`org-group-${id}`}>
                        <i className={`fas ${id === UNGROUPED ? 'fa-box-open' : 'fa-users'}`} aria-hidden="true" /> {title}
                    </h2>
                    {description && <p className="org-group__description">{description}</p>}
                    {meta && <p className="org-group__meta">{meta}</p>}
                </div>
                {canManage && onNewProject && (
                    <button type="button" className="xg-btn xg-btn--ghost xg-btn--sm" onClick={onNewProject}>
                        <i className="fas fa-plus" aria-hidden="true" /> New project
                    </button>
                )}
            </div>
            {items.length ? <div className="org-group__projects">{children}</div> : <p className="org-group__empty">No projects in this group yet.</p>}
        </section>
    );
}

function Hierarchy({ overview, onMove, onNewProject }) {
    const byId = Object.fromEntries(overview.projects.map((project) => [project.id, project]));
    const groupOptions = [{ value: '', label: 'No group' }].concat(
        overview.groups.map((group) => ({ value: String(group.id), label: group.name })),
    );
    const card = (id) => (
        <ProjectCard key={id} project={byId[id]} groupOptions={groupOptions} canManage={overview.can_manage} onMove={onMove} />
    );
    return (
        <div className="org-hierarchy">
            {overview.groups.map((group) => (
                <GroupSection
                    key={group.id}
                    id={group.id}
                    title={group.name}
                    description={group.description}
                    meta={`${group.project_ids.length} projects · ${group.member_count} group members`}
                    items={group.project_ids}
                    canManage={overview.can_manage}
                    onNewProject={() => onNewProject(group.id)}
                >
                    {group.project_ids.map(card)}
                </GroupSection>
            ))}
            {(overview.ungrouped_project_ids.length > 0 || overview.groups.length === 0) && (
                <GroupSection
                    id={UNGROUPED}
                    title="Without a group"
                    description={overview.groups.length ? 'Projects not placed in any stream yet.' : 'Create groups to split the organization into streams of work.'}
                    items={overview.ungrouped_project_ids}
                    canManage={overview.can_manage}
                    onNewProject={() => onNewProject('')}
                >
                    {overview.ungrouped_project_ids.map(card)}
                </GroupSection>
            )}
        </div>
    );
}

const OrganizationsDashboard = () => {
    const [selectedId, select] = useSelection();
    const orgs = useAsync(() => organizations.list({ page: 1, limit: 1000 }).then((page) => page.items), []);
    const orgItems = orgs.data || [];
    const current = orgItems.find((org) => String(org.id) === String(selectedId)) || orgItems[0];
    const overview = useAsync(() => (current ? organizations.overview(current.id) : Promise.resolve(null)), [current?.id]);
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();

    const move = run(async (project, groupId) => {
        await projects.setGroup(project.id, groupId);
        await overview.reload();
        return `${project.name} moved`;
    });

    const toolbar = (
        <div className="org-toolbar">
            {orgItems.length > 1 && (
                <label className="org-toolbar__picker">
                    <span className="visually-hidden">Organization</span>
                    <select value={current ? String(current.id) : ''} onChange={(event) => select(event.target.value)}>
                        {orgItems.map((org) => (
                            <option key={org.id} value={String(org.id)}>
                                {org.name} ({org.slug})
                            </option>
                        ))}
                    </select>
                </label>
            )}
            {overview.data?.can_manage && (
                <>
                    <button type="button" className="xg-btn xg-btn--secondary" onClick={() => open('group')}>
                        <i className="fas fa-users" aria-hidden="true" /> New group
                    </button>
                    <button type="button" className="xg-btn xg-btn--secondary" onClick={() => open('project', '')}>
                        <i className="fas fa-diagram-project" aria-hidden="true" /> New project
                    </button>
                </>
            )}
            <button type="button" className="xg-btn" onClick={() => open('organization')}>
                <i className="fas fa-building" aria-hidden="true" /> New organization
            </button>
        </div>
    );

    let body;
    if (orgs.error) body = <Message action={{ label: 'Retry', onClick: orgs.reload }}>{errorText(orgs.error)}</Message>;
    else if (!orgs.data) body = <Skeleton lines={6} />;
    else if (!orgItems.length)
        body = (
            <EmptyState
                icon="fa-building"
                title="No organization yet."
                text="An organization holds groups (streams of work), their projects, members and budgets."
                action={{ label: 'New organization', icon: 'fa-plus', onClick: () => open('organization') }}
            />
        );
    else if (overview.error) body = <Message action={{ label: 'Retry', onClick: overview.reload }}>{errorText(overview.error)}</Message>;
    else if (!overview.data) body = <Skeleton lines={6} />;
    else
        body = (
            <>
                <Stats totals={overview.data.totals} windowDays={overview.data.spend_window_days} />
                <Hierarchy overview={overview.data} onMove={move} onNewProject={(groupId) => open('project', groupId)} />
            </>
        );

    const orgOptions = orgItems.map((org) => ({ value: String(org.id), label: `${org.name} (${org.slug})` }));
    const groupOptions = (orgId) =>
        [{ value: '', label: 'No group' }].concat(
            String(orgId) === String(current?.id)
                ? (overview.data?.groups || []).map((group) => ({ value: String(group.id), label: group.name }))
                : [],
        );
    const done = () => {
        close();
        overview.reload();
    };

    return (
        <>
            {orgItems.length > 0 || orgs.data ? toolbar : null}
            {notice && <Message type={notice.type}>{notice.text}</Message>}
            {body}
            {modal && (
                <Modal onClose={close} label={`New ${modal.type}`}>
                    {modal.type === 'organization' && (
                        <OrganizationForm
                            onCreated={async (org) => {
                                close();
                                await orgs.reload();
                                select(org.id);
                            }}
                        />
                    )}
                    {modal.type === 'group' && current && <GroupForm organizationId={current.id} onCreated={done} />}
                    {modal.type === 'project' && current && (
                        <ProjectForm
                            organizationOptions={orgOptions.filter((option) => option.value === String(current.id))}
                            defaultOrganization={String(current.id)}
                            defaultGroup={modal.item}
                            groupOptions={groupOptions}
                            onCreated={done}
                        />
                    )}
                </Modal>
            )}
        </>
    );
};

export default OrganizationsDashboard;
