// The dashboard sections plugins contribute (manifest `ui`, see xgpu-backend xgpu/plugins/ui.py):
// loaded from GET /plugins, turned into navigation sections and pages. Only ENABLED plugins
// with a `ui` show up; their views are `plugin:<plugin id>:<page id>`.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { plugins as pluginsApi } from '../../../services';
import { useAsync } from '../../../hooks/useAsync';
import { accentStyle } from './accent';
import PluginPage from './PluginPage';

const PREFIX = 'plugin:';

export const pluginView = (pluginId, pageId) => `${PREFIX}${pluginId}:${pageId}`;
export const isPluginView = (view) => typeof view === 'string' && view.startsWith(PREFIX);

/** Navigation sections of one plugin: [{ section, plugin, accent, style, items: [page entry] }]. */
function sectionsOf(plugin) {
    const style = accentStyle(plugin.ui.accent);
    return plugin.ui.sections.map((section) => ({
        section: section.label,
        plugin,
        accent: plugin.ui.accent,
        style,
        items: section.pages.map((page) => ({
            view: pluginView(plugin.plugin_id, page.id),
            icon: page.icon || plugin.ui.icon || 'fa-puzzle-piece',
            label: page.label,
            lead: page.lead,
            section: section.label,
            plugin,
            accentStyle: style,
            pluginPage: page,
            component: PluginPage,
        })),
    }));
}

/** Page shown for a plugin view that is not (or not yet) known. */
const placeholder = (view, loading) => ({
    view,
    icon: 'fa-puzzle-piece',
    label: loading ? 'Loading plugin…' : 'Plugin page unavailable',
    lead: loading ? undefined : 'The plugin is disabled, was removed, or no longer offers this page.',
    section: 'Plugins',
    component: PluginPage,
    missing: !loading,
});

const PluginUiContext = createContext({ sections: [], loading: false, resolve: () => null, reload: () => {} });

export function PluginUiProvider({ children }) {
    const previous = useRef();
    const state = useAsync(async () => {
        const data = await pluginsApi.list();
        // Keep mounted views stable when another tab checks for plugin changes.
        if (JSON.stringify(data) !== JSON.stringify(previous.current)) previous.current = data;
        return previous.current;
    }, []);
    const reload = state.reload;
    useEffect(() => {
        const refresh = () => {
            if (document.visibilityState === 'visible') reload();
        };
        const timer = setInterval(refresh, 60000);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [reload]);
    const enabled = useMemo(
        () => (state.data?.items || []).filter((plugin) => plugin.state === 'ENABLED' && plugin.ui?.sections?.length),
        [state.data],
    );
    const sections = useMemo(() => enabled.flatMap(sectionsOf), [enabled]);
    const pages = useMemo(
        () => Object.fromEntries(sections.flatMap(({ items }) => items.map((item) => [item.view, item]))),
        [sections],
    );
    const resolve = useCallback(
        (view) => (isPluginView(view) ? pages[view] || placeholder(view, state.loading && !state.data) : null),
        [pages, state.loading, state.data],
    );
    const value = useMemo(
        () => ({ sections, loading: state.loading, resolve, reload: state.reload, plugins: state.data?.items || [] }),
        [sections, state.loading, resolve, state.reload, state.data],
    );
    return <PluginUiContext.Provider value={value}>{children}</PluginUiContext.Provider>;
}

export const usePluginUi = () => useContext(PluginUiContext);
