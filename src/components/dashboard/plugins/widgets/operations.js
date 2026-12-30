// Widgets bound to the plugin's operations: values, tables, results, forms, buttons, history.
import React, { useState } from 'react';
import { plugins } from '../../../../services';
import { useAsync } from '../../../../hooks/useAsync';
import { formatAgo } from '../../../../utils/format';
import { DataTable } from '../../../DataTable';
import { AsyncContent, DetailRows, EmptyState, Message, Modal, Skeleton, StatCard, StatusText, errorText } from '../../../ui';
import { SchemaOperationForm } from '../../views/plugins/SchemaOperationForm';
import { OperationDetails, OperationOutput } from '../OperationDetails';
import { formatValue, labelOf } from '../formatters';
import { useOperationOutput, usePageOperations } from '../PageOperations';
import { fillTemplate, getPath } from '../templates';
import SealedForm from './SealedForm';
import { actionLabel, useOperationActions } from './actions';

/** Loading / error / "choose a project" states around an operation's output. */
function OutputState({ state, lines = 3, children }) {
    if (state.needsProject) {
        return <EmptyState icon="fa-folder-tree" title="Choose a project above." text="This view shows data of one project." />;
    }
    if (state.error) return <Message action={{ label: 'Retry', onClick: state.reload }}>{errorText(state.error)}</Message>;
    if (state.loading && !state.data) return <Skeleton lines={lines} />;
    return children(state.data || {});
}

function Titled({ title, actions, children }) {
    if (!title && !actions) return children;
    return (
        <section className="xg-card plugin-card">
            <div className="xg-card__header">
                {title && <h2 className="xg-card__title">{title}</h2>}
                {actions && <div className="xg-btn-row">{actions}</div>}
            </div>
            {children}
        </section>
    );
}

export function Stat({ props }) {
    const state = useOperationOutput(props.operation, props.input);
    const value = state.data ? getPath(state.data, props.path) : undefined;
    return (
        <StatCard
            label={props.label || labelOf({ key: props.path || props.operation })}
            value={state.loading && !state.data ? '…' : state.needsProject ? '–' : formatValue(value, props.format)}
            hint={state.error ? errorText(state.error) : props.hint}
        />
    );
}

/** Rows of `items` (a path into the output) as a table; `row_actions` run operations on a row. */
export function OperationTable({ props }) {
    const ops = usePageOperations();
    return <TableView key={JSON.stringify([props.operation, ops.projectId])} props={props} />;
}

function TableView({ props }) {
    const ops = usePageOperations();
    const operation = ops.operation(props.operation);
    const [filters, setFilters] = useState({});
    const [history, setHistory] = useState([]);
    const [reset, setReset] = useState(0);
    const offset = history[history.length - 1] || 0;
    const enabled = props.filters === true && operation && !operation.mutating;
    const schema = operation?.input_schema || {};
    const fields = Object.fromEntries(Object.entries(schema.properties || {}).filter(
        ([name]) => name !== 'offset' && name !== 'project_id' && !Object.hasOwn(props.input || {}, name),
    ));
    const state = useOperationOutput(props.operation, enabled ? { ...filters, offset, ...props.input } : props.input);
    const refresh = state.reload;
    React.useEffect(() => {
        if (!enabled || !Number.isInteger(props.refresh_seconds)) return undefined;
        const timer = setInterval(() => {
            if (document.visibilityState === 'visible') refresh();
        }, Math.max(60, props.refresh_seconds) * 1000);
        return () => clearInterval(timer);
    }, [enabled, refresh, props.refresh_seconds]);
    const next = state.data?.next_offset;
    const count = getPath(state.data, props.items)?.length || 0;
    const actions = useOperationActions();
    const rowActions = props.row_actions || [];
    const toolbarActions = props.actions || [];
    const columns = (props.columns || []).map((column) => ({
        label: labelOf(column),
        render: (row) => formatValue(getPath(row, column.key), column.format),
    }));

    return (
        <Titled
            title={props.title}
            actions={
                <>
                    {toolbarActions.map((spec) => (
                        <button key={spec.operation} type="button" className="xg-btn xg-btn--sm" onClick={() => actions.run(spec)}>
                            {spec.icon && <i className={`fas ${spec.icon}`} aria-hidden="true" />} {actionLabel(spec, ops.operation(spec.operation))}
                        </button>
                    ))}
                    <button type="button" className="xg-btn xg-btn--ghost xg-btn--sm" onClick={state.reload} aria-label="Refresh">
                        <i className="fas fa-rotate" aria-hidden="true" />
                    </button>
                </>
            }
        >
            {enabled && !state.needsProject && (
                <div style={{ padding: '0.8rem 1rem' }}>
                    <SchemaOperationForm key={reset} compact title={null} submitLabel="Apply filters"
                        operation={{ ...operation, input_schema: { ...schema, properties: fields } }}
                        onSubmit={({ input }) => { setFilters(input); setHistory([]); }}
                        onCancel={() => { setReset(reset + 1); setFilters({}); setHistory([]); }}
                        cancelLabel="Reset" grid />
                    <div className="xg-btn-row" aria-live="polite">
                        <button className="xg-btn xg-btn--secondary xg-btn--sm" type="button" disabled={!offset || state.loading}
                            onClick={() => setHistory(history.slice(0, -1))}>Previous</button>
                        <span className="xg-help">{state.loading ? 'Loading…' :
                            count ? `${offset + 1}–${offset + count} of ${state.data.total}` : 'No results'}</span>
                        <button className="xg-btn xg-btn--secondary xg-btn--sm" type="button"
                            disabled={state.loading || !Number.isInteger(next) || next <= offset}
                            onClick={() => setHistory([...history, next])}>Next</button>
                    </div>
                </div>
            )}
            {actions.element}
            <OutputState state={enabled && state.loading ? { ...state, data: null } : state} lines={4}>
                {(output) => {
                    const rows = getPath(output, props.items);
                    const list = Array.isArray(rows) ? rows : [];
                    const shown = columns.length ? columns : Object.keys(list[0] || {}).slice(0, 6).map((key) => ({ label: labelOf({ key }), render: (row) => formatValue(row[key]) }));
                    const inspectSpec = rowActions.find(
                        (spec) => !spec.form && (/inspect|status/i.test(spec.label || '') || /\.(inspect|status)/i.test(spec.operation || '')),
                    );
                    return (
                        <DataTable
                            columns={shown}
                            rows={list}
                            rowKey={(row) => getPath(row, props.row_key || 'id') ?? JSON.stringify(row)}
                            onRowClick={inspectSpec ? (row) => actions.run(inspectSpec, row) : undefined}
                            actions={
                                rowActions.length
                                    ? (row) =>
                                          rowActions.map((spec) => ({
                                              label: actionLabel(spec, ops.operation(spec.operation)),
                                              className: spec.tone === 'danger' ? 'delete-button' : 'update-button',
                                              onClick: () => actions.run(spec, row),
                                          }))
                                    : undefined
                            }
                            empty={{ icon: props.empty_icon || 'fa-inbox', title: props.empty || 'Nothing here yet.' }}
                        />
                    );
                }}
            </OutputState>
        </Titled>
    );
}

/** One object of the output as label / value rows (`fields`, or every top-level key). */
export function OperationResult({ props }) {
    const state = useOperationOutput(props.operation, props.input);
    return (
        <Titled title={props.title}>
            <OutputState state={state}>
                {(output) => {
                    const value = getPath(output, props.path) || {};
                    const fields = props.fields || Object.keys(value).map((key) => ({ key }));
                    return <DetailRows rows={fields.map((field) => [labelOf(field), formatValue(getPath(value, field.key), field.format)])} />;
                }}
            </OutputState>
        </Titled>
    );
}

/** The operation's form inline; its result shows below it. */
export function OperationForm({ props }) {
    const ops = usePageOperations();
    const operation = ops.operation(props.operation);
    const [record, setRecord] = useState(null);
    if (!operation) return <Message>The plugin does not offer {props.operation}.</Message>;
    if (props.sealed_form) return <Titled title={props.title || operation.summary}>
        <SealedForm key={ops.projectId} spec={props.sealed_form} operation={operation.name} />
    </Titled>;
    return (
        <Titled title={props.title || operation.summary}>
            <SchemaOperationForm
                key={ops.projectId /* prefilled {{project_id}} follows the page's project */}
                operation={operation}
                initial={fillTemplate(props.initial || {}, ops.context())}
                title={null}
                compact
                submitLabel={props.submit_label}
                onSubmit={async ({ input, idempotency_key: key }) => {
                    setRecord(null);
                    const result = await ops.submit(operation.name, input, key);
                    if (operation.mutating) ops.refresh();
                    setRecord(result);
                }}
            />
            {record && (
                <>
                    <Message type="success">
                        {operation.summary}: {record.status.toLowerCase()}
                    </Message>
                    {props.show_output !== false && <OperationOutput output={record.output_payload} />}
                </>
            )}
        </Titled>
    );
}

/** A button opening the operation's form (or running it, when `input` gives all it needs). */
export function OperationButton({ props }) {
    const ops = usePageOperations();
    const actions = useOperationActions();
    const operation = ops.operation(props.operation);
    const tone = props.tone === 'danger' ? ' xg-btn--danger' : props.tone === 'secondary' ? ' xg-btn--secondary' : '';
    return (
        <div className="plugin-button">
            <button type="button" className={`xg-btn${tone}`} onClick={() => actions.run({ form: !props.input, ...props })} disabled={!operation}>
                {props.icon && <i className={`fas ${props.icon}`} aria-hidden="true" />}
                {actionLabel(props, operation)}
            </button>
            {props.help && <span className="xg-help">{props.help}</span>}
            {actions.element}
        </div>
    );
}

/** Recent runs of this plugin's operations (all, or `operations`). */
export function OperationHistory({ props }) {
    const ops = usePageOperations();
    const [selected, setSelected] = useState(null);
    const names = props.operations || null;
    const state = useAsync(
        () => plugins.listOperations({ plugin_id: ops.plugin.plugin_id, limit: props.limit || 20 }).then((answer) => answer.items || []),
        [ops.plugin.plugin_id, ops.version],
    );
    return (
        <Titled title={props.title || 'Recent operations'}>
            <AsyncContent state={state} onRetry={state.reload}>
                {(items) => (
                    <DataTable
                        columns={[
                            { label: 'Operation', render: (item) => <code>{item.operation_name}</code> },
                            { label: 'Status', render: (item) => <StatusText status={item.status} /> },
                            { label: 'By', render: (item) => `${item.actor_type}:${item.actor_id}` },
                            { label: 'Started', render: (item) => formatAgo(item.created_at) },
                        ]}
                        rows={(items || []).filter((item) => !names || names.includes(item.operation_name))}
                        actions={(item) => [{ label: 'Details', onClick: () => setSelected(item) }]}
                        empty={{ icon: 'fa-clock-rotate-left', title: 'No operations yet.' }}
                    />
                )}
            </AsyncContent>
            {selected && (
                <Modal onClose={() => setSelected(null)}>
                    <OperationDetails operation={selected} />
                </Modal>
            )}
        </Titled>
    );
}
