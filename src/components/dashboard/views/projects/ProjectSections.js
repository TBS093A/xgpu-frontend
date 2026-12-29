// Tabs of a project's details card: usage & quotas, budget, members, secrets, service accounts.
import React, { useState } from 'react';
import { projects, secrets } from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { formatBytes, formatDate } from '../../../../utils/format';
import { AsyncTable } from '../../../DataTable';
import { AsyncContent, Badge, DetailRows, Meter, Message, Modal, SecretReveal, confirmed, errorText } from '../../../ui';
import { TokenForm } from '../../TokenForm';
import { useModal } from '../../common';
import { BudgetForm, MemberForm, QuotaForm, RotateSecretForm, SecretForm, quotaConfigured } from './ProjectForms';

const QUOTA_ROWS = [
    ['gpus', 'GPUs', (value) => value],
    ['cpu_cores', 'CPU cores', (value) => value],
    ['ram_mb', 'RAM', (value) => `${Math.round((value || 0) / 1024)} GB`],
    ['concurrent_jobs', 'Concurrent jobs', (value) => value],
    ['gpu_hours', 'GPU hours', (value) => Number(value || 0).toFixed(1)],
];

const ROLE_TONES = { OWNER: 'success', ADMIN: 'info', MEMBER: 'neutral', VIEWER: 'neutral' };

export function QuotasSection({ project, canManage, onProjectChanged }) {
    const quota = useAsync(() => projects.quotas(project.id), [project.id]);
    const toGb = (bytes) => (bytes != null ? String(Math.round((bytes / 1024 ** 3) * 100) / 100) : '');
    const [softGb, setSoftGb] = useState(toGb(project.storage_soft_quota_bytes));
    const [hardGb, setHardGb] = useState(toGb(project.storage_hard_quota_bytes));
    const [savingStorage, setSavingStorage] = useState(false);
    const [storageMsg, setStorageMsg] = useState(null);
    const [storageErr, setStorageErr] = useState(null);

    const saveStorageQuota = async (e) => {
        e.preventDefault();
        setSavingStorage(true);
        setStorageMsg(null);
        setStorageErr(null);
        try {
            const parseGb = (v) => (String(v).trim() === '' ? null : Math.round(Number(v) * 1024 ** 3));
            const updated = await projects.setStorageQuota(project.id, {
                storage_soft_quota_bytes: parseGb(softGb),
                storage_hard_quota_bytes: parseGb(hardGb),
            });
            setStorageMsg('Storage quota saved');
            if (onProjectChanged) onProjectChanged(updated);
        } catch (err) {
            setStorageErr(errorText(err));
        } finally {
            setSavingStorage(false);
        }
    };

    return (
        <>
            <AsyncContent state={quota} onRetry={quota.reload}>
                {(data) => (
                    <>
                        <div className="quota-list">
                            {QUOTA_ROWS.map(([key, label, format]) => {
                                // used: what running work holds now; reserved: admitted jobs still waiting to start
                                const used = Number(data.used?.[key] || 0);
                                const reserved = Number(data.reserved?.[key] || 0);
                                const limit = data.limit?.[key];
                                const unlimited = limit == null;
                                // the backend says what counts against the limit: limit - available
                                const counted = unlimited ? 0 : Number(limit) - Number(data.available?.[key] ?? limit);
                                return (
                                    <div key={key} className="quota-item">
                                        <div className="quota-item__head">
                                            <span>{label}</span>
                                            <span>
                                                <strong>{format(used)}</strong> / {unlimited ? 'no limit' : format(limit)}
                                            </span>
                                        </div>
                                        {!unlimited && <Meter value={counted} max={Number(limit)} label={`${label} used`} />}
                                        {reserved > 0 && <span className="xg-help">+{format(reserved)} reserved by jobs waiting to start</span>}
                                    </div>
                                );
                            })}
                        </div>
                        <p className="xg-help">
                            {quotaConfigured(data)
                                ? `Guaranteed GPUs: ${data.guaranteed_min_gpus} · when a limit is lowered: ${data.limit_reduction_policy}`
                                : 'No quota is set for this project, so its jobs have no limits.'}
                        </p>
                        {canManage && (
                            <>
                                <h4>{quotaConfigured(data) ? 'Change limits' : 'Set limits'}</h4>
                                <QuotaForm key={JSON.stringify(data.limit)} projectId={project.id} quota={data} onSaved={quota.setData} />
                            </>
                        )}
                    </>
                )}
            </AsyncContent>

            <hr style={{ margin: '1rem 0', opacity: 0.2 }} />
            <h4>Storage quota</h4>
            <p className="xg-help">
                Soft limit triggers a warning banner in storage dashboards; hard limit blocks new model/dataset uploads
                (HTTP 507) until space is freed. Leave empty for unlimited.
                {(project.storage_soft_quota_bytes != null || project.storage_hard_quota_bytes != null) && (
                    <>
                        {' '}
                        Current: soft{' '}
                        <strong>
                            {project.storage_soft_quota_bytes != null ? formatBytes(project.storage_soft_quota_bytes) : 'none'}
                        </strong>
                        , hard{' '}
                        <strong>
                            {project.storage_hard_quota_bytes != null ? formatBytes(project.storage_hard_quota_bytes) : 'none'}
                        </strong>
                        .
                    </>
                )}
            </p>
            {canManage && (
                <form onSubmit={saveStorageQuota} style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span className="xg-help">Soft limit (GB)</span>
                        <input
                            type="number"
                            step="0.1"
                            min="0"
                            value={softGb}
                            onChange={(e) => setSoftGb(e.target.value)}
                            placeholder="e.g. 20"
                            style={{ width: 130 }}
                        />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span className="xg-help">Hard limit (GB)</span>
                        <input
                            type="number"
                            step="0.1"
                            min="0"
                            value={hardGb}
                            onChange={(e) => setHardGb(e.target.value)}
                            placeholder="e.g. 25"
                            style={{ width: 130 }}
                        />
                    </label>
                    <button type="submit" className="primary-button" disabled={savingStorage}>
                        {savingStorage ? 'Saving…' : 'Save storage quota'}
                    </button>
                </form>
            )}
            {storageMsg && <Message type="success">{storageMsg}</Message>}
            {storageErr && <Message type="error">{storageErr}</Message>}
        </>
    );
}

export function BudgetSection({ project, canManage }) {
    const [budget, setBudget] = useState(null);
    const [evaluation, setEvaluation] = useState(null);
    const [error, setError] = useState(null);
    const evaluate = async () => {
        setError(null);
        try {
            setEvaluation(await projects.evaluateBudget(project.id));
        } catch (failure) {
            setError(failure);
        }
    };
    if (!canManage) return <Message type="info">Only project owners and admins see and set the budget.</Message>;
    return (
        <>
            <p className="xg-help">
                A budget caps what the project spends in credits. Past the soft limit you get alerts; at the hard limit the
                policy applies (notify only, block new jobs, or checkpoint and stop).
            </p>
            {budget && (
                <DetailRows
                    rows={[
                        ['Soft limit', budget.soft_limit],
                        ['Hard limit', budget.hard_limit ?? '-'],
                        ['Alerts at', `${budget.alert_thresholds_pct.join(', ')} %`],
                        ['Policy', budget.exceeded_policy],
                        ['Reserved', budget.reserved_amount],
                    ]}
                />
            )}
            <BudgetForm projectId={project.id} onSaved={setBudget} />
            <div className="details-actions">
                <button type="button" onClick={evaluate}>
                    <i className="fas fa-calculator" aria-hidden="true" /> Check spending now
                </button>
            </div>
            <Message>{error && errorText(error)}</Message>
            {evaluation && <pre className="code-block">{JSON.stringify(evaluation, null, 2)}</pre>}
        </>
    );
}

export function MembersSection({ project, canManage, members }) {
    const remove = async (member) => {
        if (!confirmed(`Remove user #${member.user_id} from ${project.name}?`)) return;
        await projects.members.remove(project.id, member.user_id);
        members.setData((list) => list.filter((item) => item.user_id !== member.user_id));
    };
    const upsert = (member) =>
        members.setData((list) => [...(list || []).filter((item) => item.user_id !== member.user_id), member]);
    return (
        <>
            <AsyncTable
                state={members}
                columns={[
                    { label: 'User', render: (member) => `#${member.user_id}` },
                    { label: 'Role', render: (member) => <Badge tone={ROLE_TONES[member.role]}>{member.role}</Badge> },
                    { label: 'Since', render: (member) => formatDate(member.created_at) },
                ]}
                actions={canManage ? (member) => (member.role === 'OWNER' ? [] : [{ label: 'Remove', className: 'delete-button', onClick: remove }]) : undefined}
                empty={{ icon: 'fa-users', title: 'No members yet.', text: 'Add people by their user id.' }}
            />
            {canManage && <MemberForm projectId={project.id} onAdded={upsert} />}
        </>
    );
}

export function SecretsSection({ project, canManage }) {
    const list = useAsync(() => secrets.list(project.id), [project.id]);
    const { modal, open, close } = useModal();
    const replace = (secret) => list.setData((items) => [...(items || []).filter((item) => item.id !== secret.id), secret]);
    const revoke = async (secret) => {
        if (!confirmed(`Revoke secret ${secret.name}? Jobs can no longer use it.`)) return;
        await secrets.remove(project.id, secret.id);
        list.reload();
    };
    return (
        <>
            <AsyncTable
                state={list}
                columns={[
                    { label: 'Name', render: (secret) => <code>{secret.name}</code> },
                    { label: 'Kind', render: (secret) => secret.kind },
                    { label: 'Version', render: (secret) => `v${secret.current_version}` },
                    { label: 'Updated', render: (secret) => formatDate(secret.updated_at) },
                    {
                        label: 'State',
                        render: (secret) => (secret.revoked_at ? <Badge tone="danger">revoked</Badge> : <Badge tone="success">active</Badge>),
                    },
                ]}
                actions={
                    canManage
                        ? (secret) =>
                              secret.revoked_at
                                  ? []
                                  : [
                                        { label: 'Rotate', onClick: () => open('rotate', secret) },
                                        { label: 'Revoke', className: 'delete-button', onClick: revoke },
                                    ]
                        : undefined
                }
                empty={{ icon: 'fa-key', title: 'No secrets yet.', text: 'API keys and registry credentials for the jobs of this project.' }}
            />
            {canManage && (
                <>
                    <h4>New secret</h4>
                    <SecretForm projectId={project.id} onCreated={replace} />
                </>
            )}
            {modal && (
                <Modal onClose={close} label="Rotate secret">
                    <RotateSecretForm
                        projectId={project.id}
                        secret={modal.item}
                        onRotated={(secret) => {
                            replace(secret);
                            close();
                        }}
                    />
                </Modal>
            )}
        </>
    );
}

export function ServiceAccountsSection({ project, canManage }) {
    const list = useAsync(() => projects.serviceAccounts.list(project.id), [project.id]);
    const { modal, open, close } = useModal();
    const [name, setName] = useState('');
    const [error, setError] = useState(null);

    const create = async (event) => {
        event.preventDefault();
        setError(null);
        try {
            const account = await projects.serviceAccounts.create(project.id, { name: name.trim() });
            list.setData((items) => [...(items || []), account]);
            setName('');
        } catch (failure) {
            setError(failure);
        }
    };
    const disable = async (account) => {
        if (!confirmed(`Disable ${account.name} and revoke its tokens?`)) return;
        await projects.serviceAccounts.remove(project.id, account.id);
        list.reload();
    };

    return (
        <>
            <p className="xg-help">Machine identities of the project (CI, schedulers) with their own scoped tokens.</p>
            <AsyncTable
                state={list}
                columns={[
                    { label: 'Name', render: (account) => <code>{account.name}</code> },
                    { label: 'Created', render: (account) => formatDate(account.created_at) },
                    {
                        label: 'State',
                        render: (account) => (account.is_active ? <Badge tone="success">active</Badge> : <Badge>disabled</Badge>),
                    },
                ]}
                actions={
                    canManage
                        ? (account) =>
                              account.is_active
                                  ? [
                                        { label: 'Issue token', onClick: () => open('token', account) },
                                        { label: 'Disable', className: 'delete-button', onClick: disable },
                                    ]
                                  : []
                        : undefined
                }
                empty={{ icon: 'fa-robot', title: 'No service accounts.' }}
            />
            {canManage && (
                <form className="inline-create" onSubmit={create}>
                    <label className="visually-hidden" htmlFor={`sa-name-${project.id}`}>
                        Service account name
                    </label>
                    <input
                        id={`sa-name-${project.id}`}
                        className="xg-input"
                        placeholder="ci-runner"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        pattern="[a-z0-9][a-z0-9._\-]*"
                        required
                    />
                    <button type="submit" className="xg-btn xg-btn--secondary" disabled={!name.trim()}>
                        <i className="fas fa-plus" aria-hidden="true" /> Add account
                    </button>
                </form>
            )}
            <Message>{error && errorText(error)}</Message>
            {modal && (
                <Modal onClose={close} label="Service account token">
                    {modal.type === 'token' && (
                        <TokenForm
                            title={`TOKEN FOR ${modal.item.name}`}
                            onIssue={async (body) =>
                                open('reveal', await projects.serviceAccounts.issueToken(project.id, modal.item.id, { ...body, project_id: project.id }))
                            }
                        />
                    )}
                    {modal.type === 'reveal' && <SecretReveal title={`TOKEN: ${modal.item.name}`} value={modal.item.token} />}
                </Modal>
            )}
        </>
    );
}
