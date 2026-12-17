// Forms of the Organizations and Projects views: organization, group, project, member, secret,
// quotas, budget.
import React, { useState } from 'react';
import {
    BUDGET_POLICIES,
    LIMIT_REDUCTION_POLICIES,
    MAX_PAGE_LIMIT,
    PROJECT_ROLES,
    SECRET_KINDS,
    groups,
    organizations,
    projects,
    secrets,
    slugify,
} from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { rules, validator } from '../../../../utils/validation';
import { Field } from '../../../forms/Field';
import { Form, useForm } from '../../../forms/Form';
import { optionsOf } from '../../common';

/** Name -> slug suggestion until the user edits the slug. */
function useSlugFromName(form) {
    const [edited, setEdited] = useState(false);
    const nameField = form.field('name');
    const slugField = form.field('slug');
    return {
        name: {
            ...nameField,
            onChange: (value) => {
                nameField.onChange(value);
                if (!edited) form.setValues((current) => ({ ...current, name: value, slug: slugify(value) }));
            },
        },
        slug: {
            ...slugField,
            onChange: (value) => {
                setEdited(true);
                slugField.onChange(value);
            },
        },
    };
}

const validateNamed = validator({ name: [rules.required], slug: [rules.required, rules.slug] });

export function OrganizationForm({ onCreated }) {
    const form = useForm({ name: '', slug: '' }, validateNamed);
    const fields = useSlugFromName(form);
    const create = async () => onCreated(await organizations.create({ name: form.values.name.trim(), slug: form.values.slug }));
    return (
        <Form title="NEW ORGANIZATION" onSubmit={create} submitLabel="CREATE" disabled={!form.isValid}>
            <Field {...fields.name} label="NAME" placeholder="Acme Studio" />
            <Field {...fields.slug} label="SLUG" help="Lower-case id used in URLs and the CLI." />
        </Form>
    );
}

/** Groups (streams) of every organization the user reaches: organization id -> select options. */
export function useGroupOptions() {
    const state = useAsync(() => groups.list({ page: 1, limit: MAX_PAGE_LIMIT }), []);
    const items = state.data?.items || [];
    return (organizationId) =>
        [{ value: '', label: 'No group' }].concat(
            items
                .filter((group) => String(group.organization_id) === String(organizationId))
                .map((group) => ({ value: String(group.id), label: group.name })),
        );
}

/** A new group (a stream of work) inside an organization the user owns. */
export function GroupForm({ organizationId, onCreated }) {
    const form = useForm({ name: '', description: '' }, validator({ name: [rules.required] }));
    const create = async () =>
        onCreated(
            await groups.create({
                organization_id: Number(organizationId),
                name: form.values.name.trim(),
                description: form.values.description || '',
            }),
        );
    return (
        <Form title="NEW GROUP" onSubmit={create} submitLabel="CREATE" disabled={!form.isValid}>
            <Field {...form.field('name')} label="NAME" placeholder="Research" />
            <Field {...form.field('description')} label="DESCRIPTION" type="textarea" />
        </Form>
    );
}

/**
 * A new project of an organization, optionally inside one of its groups. `groupOptions(orgId)`
 * gives the group choices of an organization.
 */
export function ProjectForm({ organizationOptions, defaultOrganization, defaultGroup = '', groupOptions, onCreated }) {
    const form = useForm(
        {
            organization_id: defaultOrganization || organizationOptions[0]?.value || '',
            group_id: defaultGroup ? String(defaultGroup) : '',
            name: '',
            slug: '',
            description: '',
        },
        validator({ organization_id: [rules.required], name: [rules.required], slug: [rules.required, rules.slug] }),
    );
    const fields = useSlugFromName(form);
    const orgField = form.field('organization_id');
    const create = async () => {
        const { organization_id: org, group_id: group, name, slug, description } = form.values;
        onCreated(
            await projects.create(org, {
                name: name.trim(),
                slug,
                description: description || null,
                group_id: group ? Number(group) : null,
            }),
        );
    };
    return (
        <Form title="NEW PROJECT" onSubmit={create} submitLabel="CREATE" disabled={!form.isValid}>
            <Field
                {...orgField}
                onChange={(value) => form.setValues((current) => ({ ...current, organization_id: value, group_id: '' }))}
                label="ORGANIZATION"
                type="select"
                options={organizationOptions}
            />
            <Field
                {...form.field('group_id')}
                label="GROUP"
                type="select"
                options={groupOptions(form.values.organization_id)}
                help="The stream of work inside the organization this project belongs to."
            />
            <Field {...fields.name} label="NAME" placeholder="Product renders" />
            <Field {...fields.slug} label="SLUG" />
            <Field {...form.field('description')} label="DESCRIPTION" type="textarea" />
        </Form>
    );
}

export function MemberForm({ projectId, onAdded }) {
    const form = useForm({ user_id: '', role: 'MEMBER' }, validator({ user_id: [rules.required, rules.integer] }));
    const add = async () => {
        onAdded(await projects.members.create(projectId, { user_id: Number(form.values.user_id), role: form.values.role }));
        form.reset();
        return 'Member saved';
    };
    return (
        <Form onSubmit={add} submitLabel="ADD MEMBER" disabled={!form.isValid} className="inline-form">
            <div className="form-row">
                <Field {...form.field('user_id')} label="USER ID" type="number" min={1} />
                <Field {...form.field('role')} label="ROLE" type="select" options={optionsOf(PROJECT_ROLES)} />
            </div>
        </Form>
    );
}

export function SecretForm({ projectId, onCreated }) {
    const form = useForm(
        { name: '', kind: 'GENERIC', value: '', description: '' },
        validator({ name: [rules.required, (value) => (/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) ? null : 'Letters, digits and . _ -')], value: [rules.required] }),
    );
    const create = async () => {
        const { description, ...rest } = form.values;
        onCreated(await secrets.create(projectId, { ...rest, description: description || null }));
        form.reset();
        return 'Secret stored. Its value cannot be read back.';
    };
    return (
        <Form onSubmit={create} submitLabel="STORE SECRET" disabled={!form.isValid} className="inline-form">
            <div className="form-row">
                <Field {...form.field('name')} label="NAME" placeholder="HF_TOKEN" />
                <Field {...form.field('kind')} label="KIND" type="select" options={optionsOf(SECRET_KINDS)} />
            </div>
            <Field {...form.field('value')} label="VALUE" type="password" autoComplete="new-password" help="Write-only: jobs of the project receive it, nobody can read it here." />
            <Field {...form.field('description')} label="DESCRIPTION" />
        </Form>
    );
}

export function RotateSecretForm({ projectId, secret, onRotated }) {
    const form = useForm({ value: '' }, validator({ value: [rules.required] }));
    const rotate = async () => onRotated(await secrets.rotate(projectId, secret.id, form.values.value));
    return (
        <Form title={`ROTATE ${secret.name}`} onSubmit={rotate} submitLabel="ROTATE" disabled={!form.isValid}>
            <Field {...form.field('value')} label="NEW VALUE" type="password" autoComplete="new-password" help={`Version ${secret.current_version + 1}: running jobs keep the version they started with.`} />
        </Form>
    );
}

const QUOTA_FIELDS = [
    ['max_gpus', 'GPUS', 'gpus'],
    ['max_cpu_cores', 'CPU CORES', 'cpu_cores'],
    ['max_ram_mb', 'RAM (MB)', 'ram_mb'],
    ['max_concurrent_jobs', 'CONCURRENT JOBS', 'concurrent_jobs'],
    ['max_gpu_hours', 'GPU HOURS', 'gpu_hours'],
];

/** False for a project whose admin never set a quota: the API returns null limits ("no limit"). */
export const quotaConfigured = (quota) => QUOTA_FIELDS.some(([, , key]) => quota.limit?.[key] != null);

export function QuotaForm({ projectId, quota, onSaved }) {
    const initial = Object.fromEntries(QUOTA_FIELDS.map(([field, , key]) => [field, String(quota.limit?.[key] ?? '')]));
    const configured = quotaConfigured(quota);
    const form = useForm(
        { ...initial, guaranteed_min_gpus: String(quota.guaranteed_min_gpus ?? 0), limit_reduction_policy: quota.limit_reduction_policy },
        validator(Object.fromEntries(QUOTA_FIELDS.map(([field]) => [field, [rules.min(0)]]))),
    );
    const empty = (value) => value === '' || value == null;
    const save = async () => {
        const { limit_reduction_policy: policy, guaranteed_min_gpus: guaranteed, ...limits } = form.values;
        onSaved(
            await projects.setQuotas(projectId, {
                // an empty limit is sent as null: no limit for that resource
                ...Object.fromEntries(Object.entries(limits).map(([key, value]) => [key, empty(value) ? null : Number(value)])),
                // an empty guarantee is left out (the backend keeps its value), never sent as 0
                ...(empty(guaranteed) ? {} : { guaranteed_min_gpus: Number(guaranteed) }),
                limit_reduction_policy: policy,
            }),
        );
        return 'Quotas saved';
    };
    return (
        <Form onSubmit={save} submitLabel="SAVE QUOTAS" disabled={!form.isValid} className="inline-form">
            <p className="xg-help">
                Leave a field empty for no limit on that resource.
                {!configured && ' Only the limits you fill in apply.'}
            </p>
            <div className="form-row">
                {QUOTA_FIELDS.map(([field, label]) => (
                    <Field key={field} {...form.field(field)} label={label} type="number" min={0} />
                ))}
                <Field {...form.field('guaranteed_min_gpus')} label="GUARANTEED GPUS" type="number" min={0} />
            </div>
            <Field
                {...form.field('limit_reduction_policy')}
                label="WHEN A LIMIT IS LOWERED"
                type="select"
                options={optionsOf(LIMIT_REDUCTION_POLICIES)}
            />
        </Form>
    );
}

export function BudgetForm({ projectId, onSaved }) {
    const form = useForm(
        { soft_limit: '', hard_limit: '', alert_thresholds_pct: '50, 80, 100', exceeded_policy: 'BLOCK_NEW_JOBS' },
        validator({
            soft_limit: [rules.required, rules.min(0.0001)],
            hard_limit: [(value, values) => (value && Number(value) < Number(values.soft_limit) ? 'At least the soft limit' : null)],
        }),
    );
    const save = async () => {
        const { soft_limit: soft, hard_limit: hard, alert_thresholds_pct: alerts, exceeded_policy: policy } = form.values;
        onSaved(
            await projects.setBudget(projectId, {
                soft_limit: soft,
                hard_limit: hard || null,
                alert_thresholds_pct: alerts
                    .split(',')
                    .map((value) => Number(value.trim()))
                    .filter((value) => Number.isFinite(value) && value > 0),
                exceeded_policy: policy,
            }),
        );
        return 'Budget saved';
    };
    return (
        <Form onSubmit={save} submitLabel="SAVE BUDGET" disabled={!form.isValid} className="inline-form">
            <div className="form-row">
                <Field {...form.field('soft_limit')} label="SOFT LIMIT (CREDITS)" type="number" min={0} step="any" help="Alerts start here." />
                <Field {...form.field('hard_limit')} label="HARD LIMIT (CREDITS)" type="number" min={0} step="any" help="Optional: the policy applies here." />
            </div>
            <div className="form-row">
                <Field {...form.field('alert_thresholds_pct')} label="ALERTS AT (%)" placeholder="50, 80, 100" />
                <Field {...form.field('exceeded_policy')} label="WHEN EXCEEDED" type="select" options={optionsOf(BUDGET_POLICIES)} />
            </div>
        </Form>
    );
}
