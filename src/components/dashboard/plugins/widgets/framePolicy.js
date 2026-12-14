// Frames can propose a project-scoped change, never choose its project or grant approval.
export function writable(op) {
    return op?.mode === 'sync' && op.mutating === true && op.idempotent === true &&
        op.approval_required === false && op.admission_required === false;
}

export function acceptsInput(op, input) {
    const schema = op?.input_schema || {};
    const fields = schema.properties || {};
    if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
        Object.keys(input).length > 32 || (schema.required || []).some(k => !Object.hasOwn(input, k))) return false;
    for (const [key, value] of Object.entries(input)) {
        if (['project_id', '__proto__', 'prototype', 'constructor'].includes(key) || !Object.hasOwn(fields, key)) return false;
        const field = fields[key];
        if (field.writeOnly || field.format === 'password' || (field.enum && !field.enum.includes(value))) return false;
        if (field.type === 'string') {
            if (typeof value !== 'string' || value.length > 1024 || /[\u202a-\u202e\u2066-\u2069]/u.test(value)) return false;
        } else if (field.type === 'integer' || field.type === 'number') {
            if (!Number.isFinite(value) || (field.type === 'integer' && !Number.isSafeInteger(value)) ||
                value < field.minimum || value > field.maximum) return false;
        } else if (field.type !== 'boolean' || typeof value !== 'boolean') return false;
    }
    return JSON.stringify(input).length <= 4096;
}

export function sameGrant(snapshot, installed, name) {
    const before = snapshot.plugin;
    const after = installed.items.find(item => item.plugin_id === before.plugin_id);
    const op = after?.operations?.find(item => item.name === name);
    return after?.state === 'ENABLED' && after.version === before.version && writable(op) &&
        JSON.stringify(after.ui) === JSON.stringify(before.ui) &&
        JSON.stringify(op) === JSON.stringify(snapshot.operation(name));
}
