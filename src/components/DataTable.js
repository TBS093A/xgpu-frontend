// A small read-only table for the sub-lists of a details card (members, secrets, access grants…):
// columns, rows, an empty state and row actions, loaded through useAsync's state.
import React from 'react';
import { AsyncContent, EmptyState } from './ui';
import { RowActionsMenu } from './RowActionsMenu';

/**
 * @param columns [{ label, render: row => node }]
 * @param actions row => [{ label, onClick, className? }] (empty: no actions column)
 * @param empty   { icon, title, text } shown for no rows
 */
export function DataTable({ columns, rows, actions, empty, onRowClick, rowKey = (row) => row.id }) {
    if (!rows.length) return <EmptyState {...empty} />;
    return (
        <div className="table-scroll">
            <table className="data-table">
                <thead>
                    <tr>
                        {columns.map((column) => (
                            <th key={column.label} scope="col">
                                {column.label}
                            </th>
                        ))}
                        {actions && <th scope="col" aria-label="Actions" />}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr
                            key={rowKey(row)}
                            className={onRowClick ? 'data-table__row--clickable' : undefined}
                            onClick={
                                onRowClick
                                    ? (event) => {
                                          if (event.target.closest('button, a, input, select, .cell-actions')) return;
                                          onRowClick(row);
                                      }
                                    : undefined
                            }
                        >
                            {columns.map((column) => (
                                <td key={column.label}>{column.render(row) ?? '-'}</td>
                            ))}
                            {actions && (
                                <td className="cell-actions">
                                    {(() => {
                                        const rowActions = (actions(row) || []).filter(Boolean);
                                        if (rowActions.length <= 1) {
                                            return rowActions.map((action) => (
                                                <button
                                                    key={action.label}
                                                    type="button"
                                                    className={action.className || 'update-button'}
                                                    onClick={() => action.onClick(row)}
                                                    disabled={action.disabled}
                                                    title={action.title}
                                                >
                                                    {action.label}
                                                </button>
                                            ));
                                        }
                                        return <RowActionsMenu actions={rowActions} item={row} />;
                                    })()}
                                </td>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/** DataTable over a useAsync() state: skeleton while loading, error with retry. */
export function AsyncTable({ state, ...props }) {
    return (
        <AsyncContent state={state} onRetry={state.reload}>
            {(rows) => <DataTable rows={rows || []} {...props} />}
        </AsyncContent>
    );
}

export default DataTable;
