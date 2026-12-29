// Paged list of one backend resource: a toolbar (search, filters, refresh, create), a data table
// with row actions and keyboard selection, server-side pagination, and the selected item's details.
// Loading, empty and failed states look the same in every view.
import React, { useMemo, useState } from 'react';
import { MAX_PAGE_LIMIT } from '../services';
import { EmptyState, Message, Skeleton, errorText } from './ui';
import { RowActionsMenu } from './RowActionsMenu';
import { useDashboard } from './dashboard/DashboardContext';

const PAGE_SIZES = [5, 10, 25, 50, MAX_PAGE_LIMIT];
const SKELETON_ROWS = 3;

function Pagination({ query, totalCount, onChange }) {
    const pages = Math.max(1, Math.ceil(totalCount / query.limit));
    const go = (page) => onChange({ page: Math.min(Math.max(1, page), pages) });
    const buttons = [
        { label: 'First page', icon: 'fa-angles-left', page: 1, disabled: query.page <= 1 },
        { label: 'Previous page', icon: 'fa-angle-left', page: query.page - 1, disabled: query.page <= 1 },
        { label: 'Next page', icon: 'fa-angle-right', page: query.page + 1, disabled: query.page >= pages },
        { label: 'Last page', icon: 'fa-angles-right', page: pages, disabled: query.page >= pages },
    ];
    const button = ({ label, icon, page, disabled }) => (
        <button key={label} type="button" className="pagination-button" onClick={() => go(page)} disabled={disabled} aria-label={label}>
            <i className={`fas ${icon}`} aria-hidden="true" />
        </button>
    );
    return (
        <nav className="pagination-controls" aria-label="Pagination">
            <label className="items-per-page">
                <span>Rows per page</span>
                <select value={query.limit} onChange={(event) => onChange({ page: 1, limit: Number(event.target.value) })}>
                    {PAGE_SIZES.map((size) => (
                        <option key={size} value={size}>
                            {size}
                        </option>
                    ))}
                </select>
            </label>
            <div className="pagination-buttons">
                {buttons.slice(0, 2).map(button)}
                <span className="page-info">
                    Page {query.page} of {pages} ({totalCount} total)
                </span>
                {buttons.slice(2).map(button)}
            </div>
        </nav>
    );
}

function Toolbar({ title, showTitle, totalCount, search, onSearch, toolbar, resource, onCreate, createLabel, createIcon }) {
    const loading = resource.status === 'loading';
    return (
        <div className="dashboard-header">
            <div className="list-title">
                {showTitle && <h2>{title}</h2>}
                <span className="list-count">{totalCount} total</span>
            </div>
            <div className="dashboard-controls">
                {toolbar}
                <div className="search-container">
                    <i className="fas fa-magnifying-glass" aria-hidden="true" />
                    <input
                        type="search"
                        placeholder="Search this page..."
                        aria-label="Search this page"
                        value={search}
                        onChange={(event) => onSearch(event.target.value)}
                        className="search-input"
                    />
                    {search && (
                        <button type="button" className="clear-search" onClick={() => onSearch('')} aria-label="Clear search">
                            ×
                        </button>
                    )}
                </div>
                <button type="button" className="refresh-button" onClick={resource.refresh} disabled={loading} aria-busy={loading}>
                    <i className="fas fa-rotate" aria-hidden="true" />
                    {loading ? 'Refreshing...' : 'Refresh'}
                </button>
                {onCreate && (
                    <button type="button" className="create-button" onClick={onCreate}>
                        <i className={`fas ${createIcon}`} aria-hidden="true" />
                        {createLabel}
                    </button>
                )}
            </div>
        </div>
    );
}

function Row({ item, columns, actions, selected, onToggle }) {
    const onKeyDown = (event) => {
        if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        onToggle();
    };
    return (
        <tr className={`item-row ${selected ? 'selected' : ''}`} onClick={onToggle} onKeyDown={onKeyDown} tabIndex={0} aria-selected={selected}>
            {columns.map((column) => (
                <td key={column.label} className="item-info">
                    {column.render ? column.render(item) : <span>{column.value(item) ?? '-'}</span>}
                </td>
            ))}
            {actions && (
                <td className="actions-cell">
                    <RowActionsMenu actions={actions} item={item} />
                </td>
            )}
        </tr>
    );
}

function Details({ selected, selectedId, detailError, renderDetails, onClose }) {
    if (selected) {
        return (
            <section className="element-details" aria-label="Details">
                <button type="button" className="details-close" onClick={onClose} aria-label="Close details">
                    <i className="fas fa-xmark" aria-hidden="true" />
                </button>
                <div className="details-content">{renderDetails(selected)}</div>
            </section>
        );
    }
    return (
        <section className="element-details is-empty" aria-label="Details">
            <div className="no-selection">
                {selectedId == null ? (
                    <>
                        <i className="fas fa-arrow-pointer" aria-hidden="true" /> Select a row to see its details
                    </>
                ) : detailError ? (
                    errorText(detailError)
                ) : (
                    <Skeleton lines={3} />
                )}
            </div>
        </section>
    );
}

/** A server-side filter of the list: `name` in its query filters, one of `options` or all. */
export function FilterSelect({ resource, name, options, allLabel, label = allLabel }) {
    return (
        <select
            className="status-filter"
            aria-label={label}
            value={resource.query.filters[name] || ''}
            onChange={(event) => resource.fetchPage({ page: 1, filters: { [name]: event.target.value } })}
        >
            <option value="">{allLabel}</option>
            {options.map((option) => {
                const { value, label: text } = typeof option === 'object' ? option : { value: option, label: option };
                return (
                    <option key={value} value={value}>
                        {text}
                    </option>
                );
            })}
        </select>
    );
}

/**
 * @param resource   value of useResource()
 * @param columns    [{ label, value: item => text, render?: item => node }]
 * @param actions    item => [{ label, onClick, className?, disabled? }]
 * @param selectedId id of the selected item (from the URL), onSelect(id | null)
 * @param renderDetails item => node, with the detail (GET /{id}) once it is loaded
 * @param toolbar    extra controls next to the search (e.g. a status filter)
 * @param notice     { type: 'success' | 'error', text } result of the last action
 * @param emptyIcon / emptyHint  the empty state's icon and second line
 */
export function ResourceList({
    title,
    resource,
    notice,
    columns,
    actions,
    selectedId,
    onSelect,
    renderDetails,
    toolbar,
    onCreate,
    createLabel,
    createIcon = 'fa-plus',
    emptyText = 'Nothing here yet.',
    emptyIcon = 'fa-inbox',
    emptyHint,
}) {
    const { page } = useDashboard();
    const [search, setSearch] = useState('');
    const { items, totalCount, query, status, error, detail, detailError } = resource;

    const visibleItems = useMemo(() => {
        const needle = search.trim().toLowerCase();
        if (!needle) return items;
        return items.filter((item) =>
            columns.some((column) => String(column.value(item) ?? '').toLowerCase().includes(needle)),
        );
    }, [items, columns, search]);

    const isSelected = (item) => selectedId != null && String(item.id) === String(selectedId);
    const selected =
        selectedId == null
            ? null
            : String(detail?.id) === String(selectedId)
              ? detail
              : items.find(isSelected) || null;

    const width = columns.length + (actions ? 1 : 0);
    const firstLoad = status === 'loading' && items.length === 0;

    let body;
    if (firstLoad) {
        body = Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <tr key={index} className="skeleton-row" aria-hidden="true">
                {Array.from({ length: width }, (__, cell) => (
                    <td key={cell}>
                        <span className="xg-skeleton" style={{ width: `${50 + ((index + cell) % 3) * 15}%` }} />
                    </td>
                ))}
            </tr>
        ));
    } else if (visibleItems.length === 0) {
        body = (
            <tr>
                <td colSpan={width} className="empty-cell">
                    {search ? (
                        <EmptyState icon="fa-magnifying-glass" title={`Nothing on this page matches "${search}".`} action={{ label: 'Clear search', onClick: () => setSearch('') }} />
                    ) : (
                        <EmptyState
                            icon={emptyIcon}
                            title={emptyText}
                            text={emptyHint}
                            action={onCreate && { label: createLabel, icon: createIcon, onClick: onCreate }}
                        />
                    )}
                </td>
            </tr>
        );
    } else {
        body = visibleItems.map((item) => (
            <Row
                key={item.id}
                item={item}
                columns={columns}
                actions={actions}
                selected={isSelected(item)}
                onToggle={() => onSelect(isSelected(item) ? null : item.id)}
            />
        ));
    }

    return (
        <>
            <section className="list-container" aria-label={title}>
                <Toolbar
                    title={title}
                    showTitle={title !== page?.label}
                    totalCount={totalCount}
                    search={search}
                    onSearch={setSearch}
                    toolbar={toolbar}
                    resource={resource}
                    onCreate={onCreate}
                    createLabel={createLabel}
                    createIcon={createIcon}
                />

                <Message action={{ label: 'Retry', onClick: resource.refresh }}>{error && errorText(error)}</Message>
                {notice && <Message type={notice.type}>{notice.text}</Message>}

                <div className="table-scroll">
                    <table className="data-table resource-table">
                        <thead>
                            <tr className="items-columns">
                                {columns.map((column) => (
                                    <th key={column.label} className="item-column-row" scope="col">
                                        {column.label}
                                    </th>
                                ))}
                                {actions && (
                                    <th className="item-column-row actions-column" scope="col">
                                        Actions
                                    </th>
                                )}
                            </tr>
                        </thead>
                        <tbody className="items-list">{body}</tbody>
                    </table>
                </div>

                <Pagination query={query} totalCount={totalCount} onChange={resource.fetchPage} />
            </section>

            <Details
                selected={selected}
                selectedId={selectedId}
                detailError={detailError}
                renderDetails={renderDetails}
                onClose={() => onSelect(null)}
            />
        </>
    );
}

export default ResourceList;
