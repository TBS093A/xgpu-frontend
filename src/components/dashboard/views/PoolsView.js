// Compute pools: create / edit / delete, and who may submit to a restricted pool.
import React from 'react';
import { POOL_ACCESS_POLICIES, POOL_WORKLOADS, pools } from '../../../services';
import { useAsync } from '../../../hooks/useAsync';
import { useResource } from '../../../hooks/useResource';
import { resources } from '../../../redux/resources';
import { formatDate } from '../../../utils/format';
import { rules, validator } from '../../../utils/validation';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { FilterSelect, ResourceList } from '../../ResourceList';
import { Badge, DetailRows, Modal, confirmed } from '../../ui';
import { AsyncTable } from '../../DataTable';
import { useSelection } from '../DashboardContext';
import { deleteAction, optionsOf, useActionRunner, useCanManage, useModal } from '../common';


/** "gpu=a100, zone=eu" <-> { gpu: 'a100', zone: 'eu' } */
const labelsToText = (labels) =>
    Object.entries(labels || {})
        .map(([key, value]) => `${key}=${value}`)
        .join(', ');
const textToLabels = (text) =>
    Object.fromEntries(
        text
            .split(',')
            .map((pair) => pair.split('=').map((part) => part.trim()))
            .filter(([key]) => key),
    );

const accessTone = (policy) => (policy === 'OPEN' ? 'success' : 'warning');

function PoolForm({ pool, onSaved }) {
    const form = useForm(
        {
            name: pool?.name || '',
            description: pool?.description || '',
            workload_kind: pool?.workload_kind || 'general',
            region: pool?.region || 'default',
            access_policy: pool?.access_policy || 'OPEN',
            labels: labelsToText(pool?.labels),
        },
        validator({ name: [rules.required, rules.slug], region: [rules.required] }),
    );
    const save = async () => {
        const { name, labels, ...rest } = form.values;
        const body = { ...rest, labels: textToLabels(labels) };
        onSaved(pool ? await pools.update(pool.id, body) : await pools.create({ ...body, name: name.trim() }));
    };
    return (
        <Form title={pool ? `EDIT POOL ${pool.name}` : 'NEW COMPUTE POOL'} onSubmit={save} submitLabel={pool ? 'SAVE' : 'CREATE'} disabled={!form.isValid}>
            {!pool && <Field {...form.field('name')} label="NAME" placeholder="eu-render" help="Lower-case slug, fixed once created." />}
            <Field {...form.field('description')} label="DESCRIPTION" />
            <Field {...form.field('workload_kind')} label="WORKLOAD" type="select" options={optionsOf(POOL_WORKLOADS)} />
            <Field {...form.field('region')} label="REGION" />
            <Field
                {...form.field('access_policy')}
                label="ACCESS"
                type="select"
                options={optionsOf(POOL_ACCESS_POLICIES)}
                help="OPEN: every user may target it. RESTRICTED: only the users and roles granted below."
            />
            <Field {...form.field('labels')} label="LABELS" placeholder="gpu=a100, zone=eu-1" help="key=value pairs, comma separated." />
        </Form>
    );
}

function GrantForm({ pool, onGranted }) {
    const form = useForm(
        { user_id: '', allow_submit: true },
        validator({ user_id: [rules.required, rules.integer] }),
    );
    const grant = async () => {
        onGranted(await pools.grant(pool.id, { user_id: Number(form.values.user_id), allow_submit: form.values.allow_submit }));
        form.reset();
        return 'Access granted';
    };
    return (
        <Form onSubmit={grant} submitLabel="GRANT" disabled={!form.isValid} className="inline-form">
            <Field {...form.field('user_id')} label="USER ID" type="number" min={1} />
            <Field {...form.field('allow_submit')} type="checkbox" label="May submit jobs to the pool" />
        </Form>
    );
}

const ACCESS_COLUMNS = [
    { label: 'Who', render: (entry) => (entry.user_id != null ? `user #${entry.user_id}` : `role ${entry.role}`) },
    { label: 'Submit', render: (entry) => (entry.allow_submit ? 'yes' : 'no') },
    { label: 'Since', render: (entry) => formatDate(entry.created_at) },
];

function PoolAccess({ pool, canManage }) {
    const access = useAsync(() => pools.access(pool.id), [pool.id]);
    const revoke = async (entry) => {
        if (!confirmed('Revoke this access?')) return;
        await pools.revoke(pool.id, entry.id);
        access.setData((list) => list.filter((item) => item.id !== entry.id));
    };
    return (
        <>
            <h4>Access ({access.data?.length ?? '…'})</h4>
            <AsyncTable
                state={access}
                columns={ACCESS_COLUMNS}
                actions={canManage ? () => [{ label: 'Revoke', className: 'delete-button', onClick: revoke }] : undefined}
                empty={{
                    icon: 'fa-user-lock',
                    title: 'No explicit grants.',
                    text: pool.access_policy === 'OPEN' ? 'The pool is open to everyone.' : 'Only the owner and admins can use it.',
                }}
            />
            {canManage && <GrantForm pool={pool} onGranted={(entry) => access.setData((list) => [...(list || []), entry])} />}
        </>
    );
}

const columns = [
    { label: 'Name', value: (pool) => pool.name },
    { label: 'Workload', value: (pool) => pool.workload_kind },
    { label: 'Region', value: (pool) => pool.region },
    { label: 'Nodes', value: (pool) => (pool.server_ids || []).length },
    {
        label: 'Access',
        value: (pool) => pool.access_policy,
        render: (pool) => <Badge tone={accessTone(pool.access_policy)}>{pool.access_policy}</Badge>,
    },
    { label: 'Labels', value: (pool) => labelsToText(pool.labels) || '-' },
];

const PoolsDashboard = () => {
    const [selectedId, select] = useSelection();
    const list = useResource(resources.pools, { selectedId });
    const { modal, open, close } = useModal();
    const { notice, run } = useActionRunner();
    const owns = useCanManage('owner_id');

    const actions = (pool) =>
        owns(pool)
            ? [
                  { label: 'Edit', onClick: () => open('edit', pool) },
                  { label: 'Delete', className: 'delete-button', onClick: run(deleteAction(list, { label: 'Pool', selectedId, select })) },
              ]
            : [];

    const renderDetails = (pool) => (
        <>
            <h3>
                Pool {pool.name} <Badge tone={accessTone(pool.access_policy)}>{pool.access_policy}</Badge>
            </h3>
            <DetailRows
                rows={[
                    ['ID', pool.id],
                    ['Description', pool.description || '-'],
                    ['Workload', pool.workload_kind],
                    ['Region', pool.region],
                    ['Assigned nodes', (pool.server_ids || []).length ? `${pool.server_ids.length} (IDs: ${pool.server_ids.join(', ')})` : '0'],
                    ['Labels', labelsToText(pool.labels) || '-'],
                    ['Taints', pool.taints?.length ? JSON.stringify(pool.taints) : '-'],
                    ['Owner', pool.owner_id != null ? `user #${pool.owner_id}` : 'platform'],
                    ['Created', formatDate(pool.created_at)],
                ]}
            />
            <PoolAccess key={pool.id} pool={pool} canManage={owns(pool)} />
        </>
    );

    return (
        <>
            <ResourceList
                title="Compute Pools"
                resource={list}
                notice={notice}
                columns={columns}
                actions={actions}
                selectedId={selectedId}
                onSelect={select}
                toolbar={<FilterSelect resource={list} name="workload_kind" options={POOL_WORKLOADS} allLabel="All workloads" label="Filter by workload" />}
                renderDetails={renderDetails}
                onCreate={() => open('create')}
                createLabel="New Pool"
                emptyText="No compute pools yet."
                emptyIcon="fa-layer-group"
                emptyHint="Group nodes by workload and region, then target the pool from jobs."
            />
            {modal && (
                <Modal onClose={close} label="Compute pool">
                    {(modal.type === 'create' || modal.type === 'edit') && (
                        <PoolForm
                            pool={modal.item}
                            onSaved={(pool) => {
                                close();
                                if (modal.item) list.upserted(pool);
                                else {
                                    list.refresh();
                                    select(pool.id);
                                }
                            }}
                        />
                    )}
                </Modal>
            )}
        </>
    );
};

export default PoolsDashboard;
