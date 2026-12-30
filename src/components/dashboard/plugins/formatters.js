// How a plugin page shows one value of an operation's output (column / field `format`).
import React from 'react';
import { formatAgo, formatDate } from '../../../utils/format';
import { Badge, StatusText } from '../../ui';

const humanize = (key) => String(key).replace(/[_.]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** Column / field label: its own, or the key made readable ("last_observed_at" -> "Last observed at"). */
export const labelOf = (spec) => spec.label || humanize(spec.key);

const json = (value) => <code className="plugin-json">{JSON.stringify(value)}</code>;

const FORMATS = {
    text: (value) => String(value),
    code: (value) => <code>{String(value)}</code>,
    number: (value) => (typeof value === 'number' ? value.toLocaleString() : String(value)),
    bool: (value) => <Badge tone={value ? 'success' : 'neutral'}>{value ? 'yes' : 'no'}</Badge>,
    boolean: (value) => <Badge tone={value ? 'success' : 'neutral'}>{value ? 'yes' : 'no'}</Badge>,
    status: (value) => <StatusText status={String(value)} />,
    badge: (value) => <Badge>{String(value)}</Badge>,
    date: (value) => formatDate(value),
    ago: (value) => formatAgo(value),
    list: (value) => (Array.isArray(value) ? value.map((item) => (typeof item === 'object' ? JSON.stringify(item) : item)).join(', ') : String(value)),
    count: (value) => (Array.isArray(value) ? value.length : Object.keys(value || {}).length),
    json,
};

/** Render `value` in `format`; objects without a format show as compact JSON. */
export function formatValue(value, format) {
    if (value === undefined || value === null || value === '') return '-';
    const formatter = FORMATS[format];
    if (formatter) return formatter(value);
    if (typeof value === 'boolean') return FORMATS.bool(value);
    if (typeof value === 'object') return Array.isArray(value) && value.every((item) => typeof item !== 'object') ? FORMATS.list(value) : json(value);
    return String(value);
}
