import React, { useState } from 'react';
import { groups, organizations, projects } from '../../../services';
import { useAsync } from '../../../hooks/useAsync';
import { useDashboard } from '../DashboardContext';
import { usePluginUi } from './PluginUiContext';
import { PageOperationsProvider } from './PageOperations';

async function allGroups() {
    const items = [];
    for (let page = 1; ; page++) {
        const batch = await groups.list({page,limit:100});
        if (Array.isArray(batch)) return {items:batch};
        items.push(...batch.items);
        if (!batch.items.length || items.length >= batch.total_count || !batch.total_count) return {items};
    }
}

export default function ProjectScope({ children, plugin, page, selected, choose }) {
    const { open } = useDashboard();
    const registry = usePluginUi();
    const data = useAsync(async () => Promise.all([organizations.list(), allGroups(), projects.list()]), []);
    const [org, setOrg] = useState(null);
    const [pickedGroup, setGroup] = useState(null);
    const [os, gs, ps] = (data.data || []).map(x => x.items);
    if (!ps) return <p>{data.error ? 'Cannot load project scope.' : 'Loading projects…'}</p>;
    const remembered = ps.find(x => String(x.id) === selected);
    const orgId = org ?? String(remembered?.organization_id ?? ps[0]?.organization_id ?? os[0]?.id ?? '');
    const inOrg = x => String(x.organization_id) === orgId;
    const streams = gs.filter(inOrg);
    const inOrganization = ps.filter(inOrg);
    const groupOf = x => String(x.group_id ?? 'ungrouped');
    const choices = streams.map(g => ({id: String(g.id), name: g.name}));
    if (inOrganization.some(p => p.group_id == null)) choices.push({id:'ungrouped', name:'Ungrouped'});
    const preferred = remembered && inOrg(remembered) ? remembered : inOrganization[0];
    const group = pickedGroup ?? (preferred ? groupOf(preferred) : choices[0]?.id ?? '');
    const visible = inOrganization.filter(x => group === '*' || groupOf(x) === group);
    const multi = Boolean(page.layout[0].props.scopeOperation);
    const all = multi && selected === '*';
    const current = visible.find(x => String(x.id) === selected) || (!all && visible.length === 1 ? visible[0] : null);
    const scope = (all ? visible : current ? [current] : []).map(x => ({
        id: x.id, project: x.name, group: streams.find(g => String(g.id) === groupOf(x))?.name || 'Ungrouped',
        organization: os.find(o => String(o.id) === orgId)?.name
    }));
    const projectId = current ? String(current.id) : '';
    const enabled = registry.plugins.filter(x => x.state === 'ENABLED').map(x => x.plugin_id);
    const picker = (label, items, value, change, first) => <label className="xg-label">{label}
        <select className="status-filter" value={value} onChange={e => change(e.target.value)}>
            {first && <option value="">{first}</option>}
            {items.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
    </label>;
    return <>
        <div className="plugin-page__toolbar" style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'end'}}>
            {picker('Organization', os, orgId, id => {setOrg(id);setGroup(null);choose('');})}
            {picker('Group', multi ? [...choices,{id:'*', name:'All groups'}] : choices, group, id => {setGroup(id);choose(multi ? '*' : '');})}
            {picker('Project', multi ? [{id:'*', name:group === '*' ? 'All projects in organization' : 'All projects in group'}, ...visible] : visible,
                all ? '*' : projectId, choose, 'Choose a project')}
            <button type="button" className="xg-btn xg-btn--secondary" onClick={()=>open('organizations',orgId)}>Manage hierarchy</button>
        </div>
        {scope.length ? <PageOperationsProvider key={JSON.stringify([plugin.plugin_id,plugin.version,page.id,scope,enabled,all])}
            plugin={plugin} projectId={projectId} scope={scope} enabled={enabled} aggregate={all}>
            {children}
        </PageOperationsProvider> : <p>{visible.length ? 'Select a project to continue.' : 'Create or join a project in this group to continue.'}</p>}
    </>;
}
