import React, { useEffect, useMemo, useState } from 'react';
import { aiModels, apiErrorMessage, endpoints } from '../../../../services';
import { Field } from '../../../forms/Field';
import { Badge, Message } from '../../../ui';

const humanize = (key) => String(key).replace(/[_.]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

const MODEL_FIELDS = new Set(['model', 'fast_model', 'reasoning_model', 'judge_model']);
const MULTILINE_FIELDS = new Set([
    'objective',
    'content',
    'prompt',
    'raw_excerpt',
    'description',
    'vulnerable_snippet',
    'detail',
    'summary',
]);
const ADVANCED_FIELDS = new Set([
    'max_cost_usd',
    'max_parallel_agents',
    'max_repair_rounds',
    'max_tokens',
    'temperature',
    'use_cache',
    'target_kind',
    'artifact_digest',
    'seed_files',
    'tasks',
    'chunk_size',
    'chunk_overlap',
    'fast_model',
    'reasoning_model',
    'isolated_workspace',
    'background',
    'provider',
    'model_revision',
    'kb_id',
    'doc_id',
    'metadata',
    'secrets_to_redact',
    'validator_id',
    'revision',
    'owner',
    'approver',
    'run_id',
    'emitter_id',
    'event_id',
    'source_ip',
    'consumer',
    'ref_id',
    'top_k',
]);

let _cachedModelsPromise = null;
function fetchCoreModelSuggestions() {
    if (!_cachedModelsPromise) {
        _cachedModelsPromise = Promise.allSettled([endpoints.list({ limit: 50 }), aiModels.list({ limit: 50 })])
            .then(([epRes, mdlRes]) => {
                const seen = new Set();
                const out = [];
                const epItems = epRes.status === 'fulfilled' ? epRes.value?.items || epRes.value || [] : [];
                (Array.isArray(epItems) ? epItems : []).forEach((ep) => {
                    if (ep?.name && !seen.has(ep.name)) {
                        seen.add(ep.name);
                        out.push({ value: ep.name, label: `${ep.name} (Serving)`, kind: 'serving' });
                    }
                });
                const mdlItems = mdlRes.status === 'fulfilled' ? mdlRes.value?.items || mdlRes.value || [] : [];
                (Array.isArray(mdlItems) ? mdlItems : []).forEach((m) => {
                    if (m?.name && !seen.has(m.name)) {
                        seen.add(m.name);
                        out.push({ value: m.name, label: `${m.name} (AI Model)`, kind: 'model' });
                    }
                });
                return out;
            })
            .catch(() => []);
    }
    return _cachedModelsPromise;
}

function useCoreModelSuggestions(enabled) {
    const [suggestions, setSuggestions] = useState([]);
    useEffect(() => {
        if (!enabled) return undefined;
        let active = true;
        fetchCoreModelSuggestions().then((list) => {
            if (active) setSuggestions(list);
        });
        return () => {
            active = false;
        };
    }, [enabled]);
    return suggestions;
}

const isStringArray = (def) => def?.type === 'array' && def?.items?.type === 'string';

function parseStringList(raw) {
    if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
    const text = String(raw || '').trim();
    if (!text) return [];
    if (text.startsWith('[')) {
        try {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed)) return parsed.map((x) => String(x).trim()).filter(Boolean);
        } catch {
            // fall through to delimiter split
        }
    }
    return text
        .split(/[\n,]+/)
        .map((item) => item.trim())
        .filter(Boolean);
}

function initialValue(key, def, given, isRequired) {
    if (given !== undefined && given !== null) {
        if (isStringArray(def)) return Array.isArray(given) ? given.join('\n') : String(given);
        return def?.type === 'object' || def?.type === 'array' ? JSON.stringify(given, null, 2) : given;
    }
    if (key === 'idempotency_key' && isRequired) {
        return `run-${Date.now().toString(36)}`;
    }
    if (def?.default !== undefined) {
        return isStringArray(def) && Array.isArray(def.default) ? def.default.join('\n') : def.default;
    }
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
            if (required.has(key)) throw new Error(`${def?.title || humanize(key)} is required`);
            return;
        }
        if (def?.type === 'integer') input[key] = parseInt(raw, 10);
        else if (def?.type === 'number') input[key] = Number(raw);
        else if (def?.type === 'boolean') input[key] = Boolean(raw);
        else if (isStringArray(def)) {
            const list = parseStringList(raw);
            if (!list.length && required.has(key)) throw new Error(`${def?.title || humanize(key)} requires at least one entry`);
            input[key] = list;
        } else if (def?.type === 'object' || def?.type === 'array') {
            try {
                input[key] = typeof raw === 'string' ? JSON.parse(raw) : raw;
            } catch (error) {
                throw new Error(`${def?.title || humanize(key)}: not valid JSON (${error.message})`);
            }
        } else input[key] = String(raw);
    });
    return input;
}

function StringListField({ name, label, value, onChange, help }) {
    const [draft, setDraft] = useState('');
    const items = useMemo(() => parseStringList(value), [value]);

    const addItems = (raw) => {
        const next = parseStringList(raw);
        if (!next.length) return;
        const merged = Array.from(new Set([...items, ...next]));
        onChange(merged.join('\n'));
        setDraft('');
    };

    const removeItem = (idx) => {
        const merged = items.filter((_, i) => i !== idx);
        onChange(merged.join('\n'));
    };

    return (
        <div className="form-field">
            <label htmlFor={`field-${name}`}>{label}</label>
            {items.length > 0 && (
                <div className="plugin-chips" aria-label={`${label} items`}>
                    {items.map((item, idx) => (
                        <span key={`${item}-${idx}`} className="plugin-chip">
                            <code>{item}</code>
                            <button type="button" className="plugin-chip__remove" onClick={() => removeItem(idx)} aria-label={`Remove ${item}`}>
                                ×
                            </button>
                        </span>
                    ))}
                </div>
            )}
            <div className="plugin-chip-input">
                <input
                    id={`field-${name}`}
                    name={name}
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                            e.preventDefault();
                            addItems(draft);
                        }
                    }}
                    onBlur={() => {
                        if (draft.trim()) addItems(draft);
                    }}
                    placeholder="Type value and press Enter (or comma-separated)"
                />
                <button type="button" className="xg-btn xg-btn--secondary xg-btn--sm" onClick={() => addItems(draft)} disabled={!draft.trim()}>
                    Add
                </button>
            </div>
            {help && <div className="field-help">{help}</div>}
        </div>
    );
}

function ModelPickerField({ name, label, value, onChange, help, suggestions }) {
    const listId = `datalist-${name}`;
    return (
        <div className="form-field">
            <Field name={name} label={label} value={value} onChange={onChange} help={help} list={listId} placeholder="Select a Core Serving endpoint or type model name" />
            {suggestions.length > 0 && (
                <>
                    <datalist id={listId}>
                        {suggestions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                    </datalist>
                    <div className="plugin-quick-picks">
                        {suggestions.slice(0, 6).map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                className={`plugin-quick-pick${value === opt.value ? ' is-active' : ''}`}
                                onClick={() => onChange(opt.value)}
                            >
                                <i className={`fas ${opt.kind === 'serving' ? 'fa-bolt' : 'fa-cube'}`} aria-hidden="true" /> {opt.value}
                            </button>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}

function SchemaField({ name, field, def, required, value, onChange, modelSuggestions }) {
    const label = `${def?.title || humanize(field)}${required ? ' *' : ''}`;
    const common = { name, label, value, onChange, help: def?.description };
    if (Array.isArray(def?.enum)) {
        return <Field {...common} type="select" options={def.enum.map((option) => ({ value: option, label: String(option) }))} />;
    }
    if (def?.type === 'boolean') return <Field {...common} type="checkbox" />;
    if (isStringArray(def)) return <StringListField {...common} />;
    if (def?.type === 'object' || def?.type === 'array') {
        return <Field {...common} type="textarea" spellCheck={false} placeholder={def.type === 'array' ? '[]' : '{}'} help={def?.description || 'JSON'} />;
    }
    if (MODEL_FIELDS.has(field)) {
        return <ModelPickerField {...common} suggestions={modelSuggestions} />;
    }
    if (MULTILINE_FIELDS.has(field) || def?.format === 'multiline') {
        return <Field {...common} type="textarea" rows={3} />;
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
    const hasPrefilledProject = initial.project_id !== undefined && initial.project_id !== null && initial.project_id !== '';
    const hasModelField = useMemo(() => Object.keys(properties).some((k) => MODEL_FIELDS.has(k)), [properties]);
    const modelSuggestions = useCoreModelSuggestions(hasModelField);

    const [values, setValues] = useState(() =>
        Object.fromEntries(Object.entries(properties).map(([key, def]) => [key, initialValue(key, def, initial[key], required.has(key))])),
    );
    const [idempotencyKey, setIdempotencyKey] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(null);

    const { primaryEntries, advancedEntries } = useMemo(() => {
        const visible = Object.entries(properties).filter(([key]) => !(key === 'project_id' && hasPrefilledProject));
        if (grid) return { primaryEntries: visible, advancedEntries: [] };
        const primary = [];
        const advanced = [];
        visible.forEach((entry) => {
            const [key] = entry;
            if (!required.has(key) && ADVANCED_FIELDS.has(key)) advanced.push(entry);
            else primary.push(entry);
        });
        if (!primary.length) return { primaryEntries: visible, advancedEntries: [] };
        return { primaryEntries: primary, advancedEntries: advanced };
    }, [properties, required, hasPrefilledProject, grid]);

    const showOuterIdempotency = !compact && operation.mutating && !Object.hasOwn(properties, 'idempotency_key');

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

    const renderField = ([key, def]) => (
        <SchemaField
            key={key}
            name={`${operation.name}-${key}`}
            field={key}
            def={def}
            required={required.has(key)}
            value={values[key]}
            modelSuggestions={modelSuggestions}
            onChange={(value) => setValues((current) => ({ ...current, [key]: value }))}
        />
    );

    return (
        <form
            className="form operation-form"
            onSubmit={handleSubmit}
            style={grid ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 12rem), 1fr))', gap: '0.6rem', alignItems: 'end' } : undefined}
        >
            {title !== null && <h2>{title || operation.summary || operation.name}</h2>}
            {!compact && (
                <>
                    {operation.description && <p className="xg-help">{operation.description}</p>}
                    <div className="operation-form__meta">
                        <code>{operation.name}</code>
                        {hasPrefilledProject && <Badge tone="info">Project #{initial.project_id}</Badge>}
                        <Badge>{operation.mode}</Badge>
                        {operation.mutating && <Badge tone="warning">changes state</Badge>}
                        {operation.approval_required && <Badge tone="danger">needs approval</Badge>}
                    </div>
                </>
            )}
            {error && <Message type="error">{error}</Message>}
            {primaryEntries.map(renderField)}
            {!Object.keys(properties).length && <p className="xg-help">This operation takes no input.</p>}
            {(advancedEntries.length > 0 || showOuterIdempotency) && (
                <details className="operation-form__advanced">
                    <summary>
                        <i className="fas fa-sliders" aria-hidden="true" /> Advanced options ({advancedEntries.length + (showOuterIdempotency ? 1 : 0)})
                    </summary>
                    <div className="operation-form__advanced-body">
                        {advancedEntries.map(renderField)}
                        {showOuterIdempotency && (
                            <Field
                                name={`${operation.name}-idempotency_key`}
                                label="Idempotency key"
                                value={idempotencyKey}
                                onChange={setIdempotencyKey}
                                placeholder="e.g. sync-lab-001"
                                help="Optional: a retry with the same key runs the operation once."
                            />
                        )}
                    </div>
                </details>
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
