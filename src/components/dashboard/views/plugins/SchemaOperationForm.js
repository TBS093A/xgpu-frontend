import React, { useMemo, useState } from 'react';
import { apiErrorMessage } from '../../../../services';
import { Field } from '../../../forms/Field';
import { Badge, Message } from '../../../ui';

const humanize = (key) => String(key).replace(/[_.]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function initialValue(def, given) {
    if (given !== undefined && given !== null) {
        return def?.type === 'object' || def?.type === 'array' ? JSON.stringify(given, null, 2) : given;
    }
    if (def?.default !== undefined) return def.default;
    if (def?.type === 'boolean') return false;
    if (Array.isArray(def?.enum) && def.enum.length > 0) return def.enum[0];
    return '';
}

/** The typed input of an operation from the form values; throws a readable Error on a bad value. */
function inputOf(properties, required, values) {
    const input = {};
    Object.entries(properties).forEach(([key, def]) => {
        const raw = values[key];
        if (raw === '' || raw === null || raw === undefined) {
            if (required.has(key)) throw new Error(`${humanize(key)} is required`);
            return;
        }
        if (def?.type === 'integer') input[key] = parseInt(raw, 10);
        else if (def?.type === 'number') input[key] = Number(raw);
        else if (def?.type === 'boolean') input[key] = Boolean(raw);
        else if (def?.type === 'object' || def?.type === 'array') {
            try {
                input[key] = typeof raw === 'string' ? JSON.parse(raw) : raw;
            } catch (error) {
                throw new Error(`${humanize(key)}: not valid JSON (${error.message})`);
            }
        } else input[key] = String(raw);
    });
    return input;
}

function SchemaField({ name, field, def, required, value, onChange }) {
    const label = `${def?.title || humanize(field)}${required ? ' *' : ''}`;
    const common = { name, label, value, onChange, help: def?.description };
    if (Array.isArray(def?.enum)) {
        return <Field {...common} type="select" options={def.enum.map((option) => ({ value: option, label: String(option) }))} />;
    }
    if (def?.type === 'boolean') return <Field {...common} type="checkbox" />;
    if (def?.type === 'object' || def?.type === 'array') {
        return <Field {...common} type="textarea" spellCheck={false} placeholder={def.type === 'array' ? '[]' : '{}'} help={def?.description || 'JSON'} />;
    }
    return <Field {...common} type={def?.type === 'integer' || def?.type === 'number' ? 'number' : 'text'} />;
}

/**
 * Form of a plugin operation, generated from its input JSON Schema (PLG06); never evaluates
 * remote code. `initial` prefills fields (e.g. from a table row); onSubmit({ operation_name,
 * input, idempotency_key }) may throw, the error is shown in the form.
 */
export function SchemaOperationForm({ operation, onSubmit, onCancel, initial = {}, title, submitLabel, compact = false, grid = false, cancelLabel = 'Cancel' }) {
    const schema = operation?.input_schema || {};
    const properties = useMemo(() => schema.properties || {}, [schema]);
    const required = useMemo(() => new Set(schema.required || []), [schema]);
    const [values, setValues] = useState(() =>
        Object.fromEntries(Object.entries(properties).map(([key, def]) => [key, initialValue(def, initial[key])])),
    );
    const [idempotencyKey, setIdempotencyKey] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(null);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError(null);
        let input;
        try {
            input = inputOf(properties, required, values);
        } catch (parseError) {
            setError(parseError.message);
            return;
        }
        setSubmitting(true);
        try {
            await onSubmit({ operation_name: operation.name, input, idempotency_key: idempotencyKey.trim() || undefined });
        } catch (err) {
            setError(err?.response ? apiErrorMessage(err) : err.message || String(err));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <form className="form operation-form" onSubmit={handleSubmit}
            style={grid ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 12rem), 1fr))', gap: '0.6rem', alignItems: 'end' } : undefined}>
            {title !== null && <h2>{title || operation.summary || operation.name}</h2>}
            {!compact && (
                <>
                    {operation.description && <p className="xg-help">{operation.description}</p>}
                    <div className="operation-form__meta">
                        <code>{operation.name}</code>
                        <Badge>{operation.mode}</Badge>
                        {operation.mutating && <Badge tone="warning">changes state</Badge>}
                        {operation.approval_required && <Badge tone="danger">needs approval</Badge>}
                    </div>
                </>
            )}
            {error && <Message type="error">{error}</Message>}
            {Object.entries(properties).map(([key, def]) => (
                <SchemaField
                    key={key}
                    name={`${operation.name}-${key}`}
                    field={key}
                    def={def}
                    required={required.has(key)}
                    value={values[key]}
                    onChange={(value) => setValues((current) => ({ ...current, [key]: value }))}
                />
            ))}
            {!Object.keys(properties).length && <p className="xg-help">This operation takes no input.</p>}
            {!compact && operation.mutating && (
                <Field
                    name={`${operation.name}-idempotency_key`}
                    label="Idempotency key"
                    value={idempotencyKey}
                    onChange={setIdempotencyKey}
                    placeholder="e.g. sync-lab-001"
                    help="Optional: a retry with the same key runs the operation once."
                />
            )}
            <div className="xg-btn-row">
                <button type="submit" disabled={submitting} className="xg-btn">
                    {submitting ? 'RUNNING…' : submitLabel || (operation.mutating ? 'RUN' : 'SHOW')}
                </button>
                {onCancel && (
                    <button type="button" className="xg-btn xg-btn--secondary" onClick={onCancel}>
                        {cancelLabel}
                    </button>
                )}
            </div>
        </form>
    );
}

export default SchemaOperationForm;
