// Adapter hook that wraps any client-fetched list API into the exact contract expected by
// <ResourceList>, keeping every dashboard DRY with identical search, pagination, row click
// selection, keyboard support, skeleton loading, empty state, and details drawer.
import { useCallback, useEffect, useMemo, useState } from 'react';

export function useClientResource(fetcher, { selectedId = null, initialLimit = 10, pollMs = 0 } = {}) {
    const [allItems, setAllItems] = useState([]);
    const [status, setStatus] = useState('loading');
    const [error, setError] = useState(null);
    const [query, setQuery] = useState({ page: 1, limit: initialLimit, filters: {} });
    const [optimistic, setOptimistic] = useState(null);

    const load = useCallback(
        async (filters = {}) => {
            setStatus('loading');
            setError(null);
            try {
                const list = await fetcher(filters);
                setAllItems(Array.isArray(list) ? list : []);
                setStatus('succeeded');
            } catch (err) {
                setError(err);
                setStatus('failed');
            }
        },
        [fetcher],
    );

    const filtersKey = JSON.stringify(query.filters || {});
    useEffect(() => {
        load(query.filters || {});
        if (!pollMs) return undefined;
        const timer = window.setInterval(() => load(query.filters || {}), pollMs);
        return () => window.clearInterval(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, filtersKey, pollMs]);

    const fetchPage = useCallback((changes = {}) => {
        setQuery((prev) => ({
            page: changes.page ?? prev.page,
            limit: changes.limit ?? prev.limit,
            filters: changes.filters ? { ...prev.filters, ...changes.filters } : prev.filters,
        }));
    }, []);

    const refresh = useCallback(() => load(query.filters || {}), [load, query.filters]);

    const upserted = useCallback((item) => {
        if (!item) return;
        setOptimistic(item);
        setAllItems((prev) => [item, ...prev.filter((other) => String(other.id) !== String(item.id))]);
    }, []);

    const removed = useCallback((id) => {
        setAllItems((prev) => prev.filter((item) => String(item.id) !== String(id)));
        setOptimistic((prev) => (prev && String(prev.id) === String(id) ? null : prev));
    }, []);

    const totalCount = allItems.length;
    const start = Math.max(0, (query.page - 1) * query.limit);
    const items = useMemo(() => allItems.slice(start, start + query.limit), [allItems, start, query.limit]);

    const detail = useMemo(() => {
        if (selectedId == null) return null;
        return (
            allItems.find((item) => String(item.id) === String(selectedId)) ||
            (optimistic && String(optimistic.id) === String(selectedId) ? optimistic : null)
        );
    }, [allItems, selectedId, optimistic]);

    return useMemo(
        () => ({
            items,
            allItems,
            totalCount,
            query,
            status,
            error,
            detail,
            detailError: null,
            fetchPage,
            refresh,
            upserted,
            removed,
        }),
        [items, allItems, totalCount, query, status, error, detail, fetchPage, refresh, upserted, removed],
    );
}

export default useClientResource;
