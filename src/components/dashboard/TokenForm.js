// Issue an API token (personal or of a service account): name, scopes, lifetime. The answer holds
// the token once; the caller shows it with <SecretReveal>.
import React, { useEffect, useMemo, useState } from 'react';
import { DEFAULT_TOKEN_SCOPES, TOKEN_SCOPES, plugins } from '../../services';
import { rules, validator } from '../../utils/validation';
import { Field } from '../forms/Field';
import { Form, useForm } from '../forms/Form';

const DAY = 24 * 3600;
const MAX_TOKEN_SCOPES = 128;
const LIFETIMES = [
    { value: '7', label: '7 days' },
    { value: '30', label: '30 days' },
    { value: '90', label: '90 days' },
    { value: '365', label: '1 year' },
    { value: '', label: 'No expiry' },
];

const scopeField = (scope) => `scope:${scope}`;

function extractPluginScopes(items) {
    const groups = [];
    for (const plugin of items || []) {
        const set = new Set();
        for (const op of plugin.operations || []) {
            for (const s of op.required_scopes || []) set.add(s);
        }
        for (const cap of plugin.capabilities || []) {
            for (const s of cap.required_scopes || []) set.add(s);
        }
        if (set.size > 0) {
            groups.push({
                pluginId: plugin.plugin_id,
                name: plugin.name || plugin.plugin_id,
                scopes: Array.from(set).sort(),
            });
        }
    }
    return groups;
}

export function TokenForm({ title = 'NEW ACCESS TOKEN', onIssue }) {
    const [pluginGroups, setPluginGroups] = useState([]);

    useEffect(() => {
        let active = true;
        plugins
            .list()
            .then((res) => {
                if (active) setPluginGroups(extractPluginScopes(res?.items));
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, []);

    const allScopes = useMemo(() => {
        const extra = pluginGroups.flatMap((g) => g.scopes).filter((s) => !TOKEN_SCOPES.includes(s));
        return [...TOKEN_SCOPES, ...extra];
    }, [pluginGroups]);

    const initial = { name: '', lifetime: '90' };
    TOKEN_SCOPES.forEach((scope) => {
        initial[scopeField(scope)] = DEFAULT_TOKEN_SCOPES.includes(scope);
    });
    const form = useForm(initial, (values) => {
        const errors = validator({ name: [rules.required] })(values);
        const selectedCount = allScopes.filter((scope) => Boolean(values[scopeField(scope)])).length;
        if (selectedCount === 0) errors.lifetime = 'Choose at least one scope';
        else if (selectedCount > MAX_TOKEN_SCOPES) errors.lifetime = `Select at most ${MAX_TOKEN_SCOPES} scopes (${selectedCount} selected)`;
        return errors;
    });

    const selectedCount = allScopes.filter((scope) => Boolean(form.values[scopeField(scope)])).length;

    const setScopes = (predicate) => {
        form.setValues((prev) => {
            const next = { ...prev };
            allScopes.forEach((scope) => {
                next[scopeField(scope)] = predicate(scope, Boolean(prev[scopeField(scope)]));
            });
            return next;
        });
    };

    const toggleGroup = (scopes) => {
        const allOn = scopes.every((s) => Boolean(form.values[scopeField(s)]));
        form.setValues((prev) => {
            const next = { ...prev };
            scopes.forEach((s) => {
                next[scopeField(s)] = !allOn;
            });
            return next;
        });
    };

    const issue = () =>
        onIssue({
            name: form.values.name.trim(),
            scopes: allScopes.filter((scope) => Boolean(form.values[scopeField(scope)])),
            ttl_seconds: form.values.lifetime ? Number(form.values.lifetime) * DAY : null,
        });

    return (
        <Form title={title} onSubmit={issue} submitLabel="ISSUE TOKEN" disabled={!form.isValid}>
            <Field {...form.field('name')} label="NAME" placeholder="ci-pipeline" />
            <Field {...form.field('lifetime')} error={form.errors.lifetime} label="EXPIRES" type="select" options={LIFETIMES} />
            <div className="xg-btn-row" style={{ alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span className="xg-help">
                    {selectedCount} / {allScopes.length} scopes selected
                </span>
                <div className="xg-btn-row">
                    <button type="button" className="xg-btn xg-btn--ghost xg-btn--sm" onClick={() => setScopes(() => true)}>
                        Select all
                    </button>
                    <button
                        type="button"
                        className="xg-btn xg-btn--ghost xg-btn--sm"
                        onClick={() => setScopes((s) => s.endsWith(':read') || s.endsWith(':cloud-read'))}
                    >
                        Read-only
                    </button>
                    <button type="button" className="xg-btn xg-btn--ghost xg-btn--sm" onClick={() => setScopes(() => false)}>
                        Clear
                    </button>
                </div>
            </div>
            <fieldset className="scope-grid">
                <legend>
                    Core Scopes{' '}
                    <button type="button" className="xg-btn xg-btn--ghost xg-btn--sm" onClick={() => toggleGroup(TOKEN_SCOPES)}>
                        {TOKEN_SCOPES.every((s) => Boolean(form.values[scopeField(s)])) ? 'None' : 'All'}
                    </button>
                </legend>
                {TOKEN_SCOPES.map((scope) => (
                    <Field key={scope} {...form.field(scopeField(scope))} type="checkbox" label={scope} />
                ))}
            </fieldset>
            {pluginGroups.map((group) => (
                <fieldset key={group.pluginId} className="scope-grid">
                    <legend>
                        {group.name} Scopes{' '}
                        <button type="button" className="xg-btn xg-btn--ghost xg-btn--sm" onClick={() => toggleGroup(group.scopes)}>
                            {group.scopes.every((s) => Boolean(form.values[scopeField(s)])) ? 'None' : 'All'}
                        </button>
                    </legend>
                    {group.scopes.map((scope) => (
                        <Field
                            key={scope}
                            name={scopeField(scope)}
                            value={Boolean(form.values[scopeField(scope)])}
                            onChange={(val) => form.setValue(scopeField(scope), val)}
                            type="checkbox"
                            label={scope}
                        />
                    ))}
                </fieldset>
            ))}
        </Form>
    );
}

export default TokenForm;
