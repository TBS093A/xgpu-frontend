// Operations of one plugin page. Widgets reading the same operation with the same input share one
// call (every call is a recorded plugin operation, so a page must not repeat them); a successful
// mutating operation refreshes everything the page shows.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { plugins } from '../../../services';
import { fillTemplate, usesProject } from './templates';

/** Submit an operation; a FAILED/REJECTED result is thrown with its error. Resolves to the record. */
export async function submitOperation(operationName, input, projectId, idempotencyKey) {
    const record = await plugins.submitOperation({
        operation_name: operationName,
        input,
        ...(projectId ? { project_id: Number(projectId) } : {}),
        ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    });
    if (['FAILED', 'REJECTED', 'CANCELLED'].includes(record.status)) {
        throw new Error(record.error || `${operationName} ${record.status.toLowerCase()}`);
    }
    return record;
}

const PageOperationsContext = createContext(null);

/**
 * @param plugin     the plugin (GET /plugins item): its operations are the only ones a page runs
 * @param projectId  the project chosen on the page ('' = none), for {{project_id}}
 */
export function PageOperationsProvider({ plugin, projectId, scope, enabled, aggregate, children }) {
    const [version, setVersion] = useState(0);
    const cache = useRef(new Map());

    const operations = useMemo(
        () => new Map((plugin?.operations || []).map((operation) => [operation.name, operation])),
        [plugin],
    );

    /** Output of `operationName` for `input` (shared, cached until refresh()). */
    const read = useCallback(
        (operationName, input) => {
            if (!operations.has(operationName)) return Promise.reject(new Error('Undeclared plugin operation.'));
            const key = `${version}|${operationName}|${JSON.stringify(input)}`;
            if (!cache.current.has(key)) {
                cache.current.set(
                    key,
                    submitOperation(operationName, input, projectId).then((record) => record.output_payload ?? {}),
                );
            }
            return cache.current.get(key);
        },
        [version, projectId, operations],
    );

    const refresh = useCallback(() => {
        cache.current.clear();
        setVersion((current) => current + 1);
    }, []);

    const value = useMemo(
        () => ({
            plugin, scope, enabled, aggregate,
            projectId,
            version,
            operation: (name) => operations.get(name),
            context: (extra = {}) => ({ project_id: projectId ? Number(projectId) : undefined, ...extra }),
            read,
            refresh,
            submit: (name, input, idempotencyKey) => operations.has(name)
                ? submitOperation(name, input, projectId, idempotencyKey)
                : Promise.reject(new Error('Undeclared plugin operation.')),
        }),
        [plugin, projectId, scope, enabled, aggregate, version, operations, read, refresh],
    );
    return <PageOperationsContext.Provider value={value}>{children}</PageOperationsContext.Provider>;
}

export const usePageOperations = () => useContext(PageOperationsContext);

/**
 * { data, loading, error, needsProject, reload } of a read-only operation on this page; `input` may
 * use {{project_id}} (then nothing runs until a project is chosen).
 */
export function useOperationOutput(operationName, inputTemplate = {}) {
    const ops = usePageOperations();
    const needsProject = usesProject(inputTemplate) && !ops.projectId;
    const input = useMemo(() => fillTemplate(inputTemplate, ops.context()), [inputTemplate, ops]);
    const [state, setState] = useState({ data: null, loading: true, error: null });

    useEffect(() => {
        if (!operationName || needsProject) {
            setState({ data: null, loading: false, error: null });
            return undefined;
        }
        let live = true;
        setState((current) => ({ ...current, loading: true, error: null }));
        ops.read(operationName, input).then(
            (data) => live && setState({ data, loading: false, error: null }),
            (error) => live && setState({ data: null, loading: false, error }),
        );
        return () => {
            live = false;
        };
        // ops.read changes with the page version and project: that is when to load again
    }, [operationName, JSON.stringify(input), needsProject, ops.read]); // eslint-disable-line react-hooks/exhaustive-deps

    return { ...state, needsProject, reload: ops.refresh };
}
