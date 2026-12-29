import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { navigate } from 'gatsby';
import { deleteMe, logout, selectCurrentUser, updateMe } from '../../../redux/authSlice';
import { LOGIN_PAGE } from '../../../routes';
import { rules, validator } from '../../../utils/validation';
import { Field } from '../../forms/Field';
import { Form, useForm } from '../../forms/Form';
import { Badge, DetailRows, Modal, SecretReveal, confirmed } from '../../ui';
import { AsyncTable } from '../../DataTable';
import { accessTokens } from '../../../services';
import { useAsync } from '../../../hooks/useAsync';
import { formatAgo, formatDate, parseDate } from '../../../utils/format';
import { TokenForm } from '../TokenForm';
import { useModal } from '../common';
import { WebhooksSection } from './WebhooksSection';

const validateEmail = validator({ email: [rules.required, rules.email], old_password: [rules.required] });
const validatePassword = validator({
    old_password: [rules.required],
    new_password: [rules.required, rules.strongPassword],
    confirm: [rules.sameAs('new_password', 'the new password')],
});
const validateDelete = validator({ password: [rules.required], confirm: [rules.equals('DELETE')] });

function ChangeEmailForm({ user }) {
    const dispatch = useDispatch();
    const form = useForm({ email: user.email, old_password: '' }, validateEmail);
    const save = async () => {
        await dispatch(updateMe({ email: form.values.email.trim(), old_password: form.values.old_password })).unwrap();
        form.reset({ email: form.values.email.trim(), old_password: '' });
        return 'E-mail changed';
    };
    return (
        <Form onSubmit={save} submitLabel="CHANGE E-MAIL" disabled={!form.isValid}>
            <Field {...form.field('email')} label="E-MAIL" type="email" />
            <Field {...form.field('old_password')} label="CURRENT PASSWORD" type="password" />
        </Form>
    );
}

function ChangePasswordForm() {
    const dispatch = useDispatch();
    const empty = { old_password: '', new_password: '', confirm: '' };
    const form = useForm(empty, validatePassword);
    const save = async () => {
        const { old_password, new_password } = form.values;
        await dispatch(updateMe({ old_password, new_password })).unwrap();
        form.reset(empty);
        return 'Password changed';
    };
    return (
        <Form onSubmit={save} submitLabel="CHANGE PASSWORD" disabled={!form.isValid}>
            <Field {...form.field('old_password')} label="CURRENT PASSWORD" type="password" />
            <Field {...form.field('new_password')} label="NEW PASSWORD" type="password" />
            <Field {...form.field('confirm')} label="CONFIRM NEW PASSWORD" type="password" />
        </Form>
    );
}

function DeleteAccountForm() {
    const dispatch = useDispatch();
    const form = useForm({ password: '', confirm: '' }, validateDelete);
    const remove = async () => {
        await dispatch(deleteMe(form.values.password)).unwrap();
        navigate('/');
    };
    return (
        <Form onSubmit={remove} submitLabel="DELETE ACCOUNT" disabled={!form.isValid}>
            <Field {...form.field('password')} label="PASSWORD" type="password" />
            <Field {...form.field('confirm')} label="TYPE DELETE TO CONFIRM" placeholder="DELETE" />
        </Form>
    );
}

const tokenState = (token) => {
    if (token.revoked_at) return <Badge tone="danger">revoked</Badge>;
    if (token.expires_at && parseDate(token.expires_at) < new Date()) return <Badge>expired</Badge>;
    return <Badge tone="success">active</Badge>;
};

/** Personal access tokens for the API, the CLI and scripts. */
function AccessTokensSection() {
    const tokens = useAsync(() => accessTokens.list(), []);
    const { modal, open, close } = useModal();
    const revoke = async (token) => {
        if (!confirmed(`Revoke token "${token.name}"? Scripts using it stop working.`)) return;
        await accessTokens.revoke(token.id);
        tokens.reload();
    };
    return (
        <div className="settings-section settings-section--wide">
            <div className="xg-card__header">
                <h3>Access tokens</h3>
                <button type="button" className="xg-btn xg-btn--secondary xg-btn--sm" onClick={() => open('create')}>
                    <i className="fas fa-plus" aria-hidden="true" /> New token
                </button>
            </div>
            <p>Bearer tokens for the API and the xgpu CLI, limited to the scopes you pick.</p>
            <AsyncTable
                state={tokens}
                columns={[
                    { label: 'Name', render: (token) => token.name },
                    { label: 'Token', render: (token) => <code>{token.token_prefix}…</code> },
                    { label: 'Scopes', render: (token) => token.scopes.join(', ') },
                    { label: 'Last used', render: (token) => formatAgo(token.last_used_at) },
                    { label: 'Expires', render: (token) => (token.expires_at ? formatDate(token.expires_at) : 'never') },
                    { label: 'State', render: tokenState },
                ]}
                actions={(token) => (token.revoked_at ? [] : [{ label: 'Revoke', className: 'delete-button', onClick: revoke }])}
                empty={{ icon: 'fa-key', title: 'No access tokens.', text: 'Create one to use the API or the CLI.' }}
            />
            {modal && (
                <Modal onClose={close} label="Access token">
                    {modal.type === 'create' && (
                        <TokenForm
                            onIssue={async (body) => {
                                const token = await accessTokens.create(body);
                                tokens.reload();
                                open('reveal', token);
                            }}
                        />
                    )}
                    {modal.type === 'reveal' && (
                        <SecretReveal title={`ACCESS TOKEN: ${modal.item.name}`} value={modal.item.token}>
                            <p>Use it as an HTTP header:</p>
                            <pre className="code-block">Authorization: Bearer {modal.item.token}</pre>
                        </SecretReveal>
                    )}
                </Modal>
            )}
        </div>
    );
}

const UserSettingsDashboard = () => {
    const dispatch = useDispatch();
    const user = useSelector(selectCurrentUser);

    const logoutEverywhere = async () => {
        await dispatch(logout({ allDevices: true }));
        navigate(LOGIN_PAGE);
    };

    return (
        <div className="user-settings">
            <div className="settings-sections-container">
                <div className="settings-section">
                    <h3>Profile</h3>
                    <DetailRows
                        rows={[
                            ['ID', user.id],
                            ['Login', user.login],
                            ['E-mail', user.email],
                            ['Role', user.role],
                        ]}
                    />
                </div>
                <div className="settings-section">
                    <h3>Change e-mail</h3>
                    <ChangeEmailForm user={user} />
                </div>
                <div className="settings-section">
                    <h3>Change password</h3>
                    <ChangePasswordForm />
                </div>
                <AccessTokensSection />
                <WebhooksSection />
                <div className="settings-section">
                    <h3>Sessions</h3>
                    <p>Signed in somewhere you no longer use? End every session of this account, this one included.</p>
                    <button type="button" className="xg-btn xg-btn--danger-ghost" onClick={logoutEverywhere}>
                        <i className="fas fa-right-from-bracket" aria-hidden="true" /> Sign out on all devices
                    </button>
                </div>
                <div className="settings-section delete-section">
                    <h3>Delete account</h3>
                    <DeleteAccountForm />
                </div>
            </div>
        </div>
    );
};

export default UserSettingsDashboard;
