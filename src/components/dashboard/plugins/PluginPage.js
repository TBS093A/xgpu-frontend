// A page a plugin contributes (manifest ui): its layout rendered from the dashboard's own widgets,
// in the plugin's accent (set on the page by the dashboard shell). Pages whose inputs use
// {{project_id}} get a project picker; the choice is kept per browser.
import React, { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../../ui';
import { useDashboard } from '../DashboardContext';
import { useProjectOptions } from '../projectOptions';
import { PageOperationsProvider } from './PageOperations';
import { usesProject } from './templates';
import ProjectScope from './ProjectScope';
import { PluginNode } from './widgets';

const PROJECT_KEY = 'xgpu.plugin-project';

function useRememberedProject() {
    const [projectId, setProjectId] = useState('');
    useEffect(() => setProjectId(window.localStorage.getItem(PROJECT_KEY) || ''), []);
    const choose = useCallback((id) => {
        setProjectId(id);
        window.localStorage.setItem(PROJECT_KEY, id);
    }, []);
    return [projectId, choose];
}

function ProjectPicker({ projects: { options, loading }, projectId, onChange }) {
    const known = options.some((option) => option.value === projectId);
    return (
        <div className="plugin-page__toolbar">
            <label className="xg-label" htmlFor="plugin-project">
                Project
            </label>
            <select id="plugin-project" className="status-filter" value={known ? projectId : ''} onChange={(event) => onChange(event.target.value)}>
                <option value="">{loading ? 'Loading projects…' : options.length ? 'Choose a project' : 'No projects yet'}</option>
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
        </div>
    );
}

export default function PluginPage() {
    const { page } = useDashboard();
    const [projectId, setProjectId] = useRememberedProject();
    const projects = useProjectOptions();
    const definition = page?.pluginPage;
    // a remembered project the user can no longer see does not count; default to the first visible project
    const hasRemembered = projects.options.some((option) => option.value === projectId);
    const validProject = hasRemembered ? projectId : projects.options[0]?.value || '';

    useEffect(() => {
        if (!hasRemembered && projects.options.length > 0) {
            setProjectId(projects.options[0].value);
        }
    }, [hasRemembered, projects.options, setProjectId]);

    if (!definition) {
        return page?.missing ? (
            <EmptyState icon="fa-plug-circle-xmark" title="This plugin page is not available." text="Enable the plugin under Compute → Plugins & Ops." />
        ) : null;
    }

    if (definition.layout[0]?.props?.hierarchy === true) return (
        <ProjectScope plugin={page.plugin} page={definition} selected={projectId} choose={setProjectId}>
            <div className="plugin-page">{definition.layout.map((node, i) => <PluginNode key={i} node={node} />)}</div>
        </ProjectScope>
    );
    const needsProject = usesProject(definition.layout);
    return (
        <PageOperationsProvider key={JSON.stringify([page.plugin.plugin_id, page.plugin.version, definition.id, validProject])} plugin={page.plugin} projectId={needsProject ? validProject : ''}>
            <div className="plugin-page">
                {needsProject && <ProjectPicker projects={projects} projectId={projectId} onChange={setProjectId} />}
                {definition.layout.map((node, index) => (
                    <PluginNode key={index} node={node} />
                ))}
            </div>
        </PageOperationsProvider>
    );
}
