import React from 'react';
import { GROUP_ROLES, GROUP_SHARED_LISTS, groups, organizations } from '../../../services';
import { useAsync } from '../../../hooks/useAsync';
import { useResource } from '../../../hooks/useResource';
import { resources } from '../../../redux/resources';
import { shortId } from '../../../utils/format';
import { rules, validator } from '../../../utils/validation';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { ResourceList } from '../../ResourceList';
import { DetailRows, Modal, confirmed } from '../../ui';
import { useDashboard, useSelection } from '../DashboardContext';
import { deleteAction, useActionRunner, useCanManage, useModal } from '../common';

// Group permission flags (GroupCreateSchema); the group answer only returns the write flags.
const PERMISSIONS = [
    ['user_read_allowed', 'Members can see shared objects', true],
    ['user_write_allowed', 'Members can share and edit objects', false],
    ['user_remove_allowed', 'Members can remove objects', false],
    ['moderator_read_allowed', 'Moderators can see shared objects', true],
    ['moderator_write_allowed', 'Moderators can share and edit objects', false],
    ['moderator_remove_allowed', 'Moderators can remove objects', false],
];

const roleOptions = GROUP_ROLES.map((role) => ({ value: role, label: role }));

/**
 * Create (no `group`) or edit a group. A group lives in an organization the user owns; one created
 * before groups had an organization is attached to one here, once.
 */
function GroupForm({ group, organizationOptions, onSaved }) {
    const pickOrganization = !group?.organization_id;
    const initial = {
        name: group?.name || '',
        description: group?.description || '',
        organization_id: group?.organization_id ? String(group.organization_id) : organizationOptions[0]?.value || '',
    };
    PERMISSIONS.forEach(([flag, , byDefault]) => {
        initial[flag] = group?.[flag] ?? byDefault;
    });
    const form = useForm(
        initial,
        validator({ name: [rules.required], ...(pickOrganization && !group ? { organization_id: [rules.required] } : {}) }),
    );

    const save = async () => {
        const { organization_id: org, ...rest } = form.values;
        const body = { ...rest, name: rest.name.trim(), ...(pickOrganization && org ? { organization_id: Number(org) } : {}) };
        onSaved(group ? await groups.update(group.id, body) : await groups.create(body));
    };

    return (
        <Form title={group ? 'EDIT GROUP' : 'NEW GROUP'} onSubmit={save} disabled={!form.isValid} submitLabel={group ? 'SAVE' : 'CREATE'}>
            {pickOrganization && (
                <Field
                    {...form.field('organization_id')}
                    label="ORGANIZATION"
                    type="select"
                    options={group ? [{ value: '', label: 'Not attached yet' }].concat(organizationOptions) : organizationOptions}
                    help={
                        organizationOptions.length
                            ? 'Groups are streams of work inside an organization you own.'
                            : 'Create an organization first (Organization → Organizations).'
                    }
                />
            )}
            <Field {...form.field('name')} label="NAME" />
            <Field {...form.field('description')} label="DESCRIPTION" />
            {PERMISSIONS.map(([flag, label]) => (
                <Field key={flag} {...form.field(flag)} type="checkbox" label={label} />
            ))}
        </Form>
    );
}

function AddMemberForm({ group, onChanged }) {
    const form = useForm(
        { user_id: '', role: 'USER' },
        validator({ user_id: [rules.required, (value) => (Number.isInteger(Number(value)) ? null : 'A user id (number)')] }),
    );
    const add = async () => {
        onChanged(await groups.addMember(group.id, { user_id: Number(form.values.user_id), role: form.values.role }));
        form.reset();
        return 'Member added';
    };
    return (
        <Form title="ADD MEMBER" onSubmit={add} submitLabel="ADD" disabled={!form.isValid} className="inline-form">
            <Field {...form.field('user_id')} label="USER ID" type="number" min={1} step={1} />
            <Field {...form.field('role')} label="ROLE" type="select" options={roleOptions} />
        </Form>
    );
}

// Dashboard view showing each shareable kind.
const VIEW_OF_KIND = { models3d: '3d-models', aiModels: 'ai-models', servers: 'servers', renders: 'renders', jobs: 'jobs' };

function GroupDetails({ group, canManage, run, onChanged, refresh }) {
    const { open } = useDashboard();

    const removeMember = run(async (member) => {
        if (!confirmed(`Remove user #${member.user_id} from ${group.name}?`)) return null;
        onChanged(await groups.removeMember(group.id, member.user_id));
        return 'Member removed';
    });
    const changeRole = run(async (member, role) => onChanged(await groups.updateMember(group.id, member.user_id, role)));
    const unshare = run(async (kind, objectId) => {
        if (!confirmed('Stop sharing this object with the group?')) return null;
        await groups.unshare(group.id, kind, objectId);
        refresh();
        return 'Object unshared';
    });

    return (
        <>
            <h3>Group {group.name}</h3>
            <DetailRows
                rows={[
                    ['ID', group.id],
                    ['Description', group.description],
                    ['Admin', `user #${group.admin_id}`],
                    ['Members may edit', group.user_write_allowed ? 'yes' : 'no'],
                    ['Moderators may edit', group.moderator_write_allowed ? 'yes' : 'no'],
                ]}
            />

            <h3>Members ({group.members.length})</h3>
            {group.members.map((member) => (
                <div className="detail-row" key={member.id}>
                    <span className="detail-label">user #{member.user_id}</span>
                    <span className="detail-value action-buttons">
                        {canManage ? (
                            <>
                                <select value={member.role} onChange={(event) => changeRole(member, event.target.value)}>
                                    {roleOptions.map((option) => (
                                        <option key={option.value} value={option.value}>
                                            {option.label}
                                        </option>
                                    ))}
                                </select>
                                <button className="delete-button" onClick={() => removeMember(member)}>
                                    Remove
                                </button>
                            </>
                        ) : (
                            member.role
                        )}
                    </span>
                </div>
            ))}
            {canManage && <AddMemberForm group={group} onChanged={onChanged} />}

            {GROUP_SHARED_LISTS.map(({ kind, field, idField, label }) => (
                <React.Fragment key={kind}>
                    <h3>
                        {label} ({group[field].length})
                    </h3>
                    {group[field].map((link) => (
                        <div className="detail-row" key={link.id}>
                            <span className="detail-label">
                                <button className="link-button" onClick={() => open(VIEW_OF_KIND[kind], link[idField])}>
                                    {kind === 'jobs' ? shortId(link[idField]) : `#${link[idField]}`}
                                </button>
                            </span>
                            <span className="detail-value action-buttons">
                                <button className="delete-button" onClick={() => unshare(kind, link[idField])}>
                                    Unshare
                                </button>
                            </span>
                        </div>
                    ))}
                </React.Fragment>
            ))}
        </>
    );
}

const columnsWith = (orgName) => [
    { label: 'Name', value: (group) => group.name },
    { label: 'Organization', value: (group) => orgName(group.organization_id) },
    { label: 'Description', value: (group) => group.description },
    { label: 'Members', value: (group) => group.members.length },
    {
        label: 'Shared objects',
        value: (group) => GROUP_SHARED_LISTS.reduce((sum, { field }) => sum + group[field].length, 0),
    },
];

const GroupsDashboard = () => {
    const [selectedId, select] = useSelection();
    const list = useResource(resources.groups, { selectedId });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const canManage = useCanManage('admin_id');
    const ownsOrganization = useCanManage('owner_id');
    const orgs = useAsync(() => organizations.list({ page: 1, limit: 1000 }).then((page) => page.items), []);
    const orgItems = orgs.data || [];
    const orgName = (id) => (id ? orgItems.find((org) => org.id === id)?.name || `#${id}` : 'Not attached');
    const organizationOptions = orgItems
        .filter(ownsOrganization)
        .map((org) => ({ value: String(org.id), label: `${org.name} (${org.slug})` }));
    const columns = columnsWith(orgName);

    const actions = (group) =>
        canManage(group)
            ? [
                  { label: 'Edit', onClick: () => open('edit', group) },
                  {
                      label: 'Delete',
                      className: 'delete-button',
                      onClick: run(deleteAction(list, { label: 'Group', selectedId, select })),
                  },
              ]
            : [];

    const saved = (group) => {
        close();
        list.refresh();
        select(group.id);
    };

    return (
        <>
            <ResourceList
                title="Groups"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                renderDetails={(group) => (
                    <GroupDetails
                        group={group}
                        canManage={canManage(group)}
                        run={run}
                        onChanged={list.upserted}
                        refresh={() => list.fetchDetail(group.id)}
                    />
                )}
                onCreate={() => open('create')}
                createLabel="New Group"
                emptyText="No groups yet. A group is a stream of work inside an organization: its projects, members and what they share."
            />
            {modal && (
                <Modal onClose={close}>
                    {modal.type === 'create' && <GroupForm organizationOptions={organizationOptions} onSaved={saved} />}
                    {modal.type === 'edit' && (
                        <GroupForm group={modal.item} organizationOptions={organizationOptions} onSaved={saved} />
                    )}
                </Modal>
            )}
        </>
    );
};

export default GroupsDashboard;
