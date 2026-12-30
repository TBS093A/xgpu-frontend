// A plugin's own dashboard section (manifest `ui`): its navigation entries in its accent, a page
// drawn from the declared widget tree, and a row action prefilled from the table row. The plugin
// list and its operations are stubbed in the browser: no plugin service runs in the e2e stack.
const { test, expect } = require('./support');

const MACHINES = [
    { external_uid: 'lab-a/gpu-01', name: 'gpu-01', site: 'lab-a', online: true },
    { external_uid: 'lab-b/cpu-01', name: 'cpu-01', site: 'lab-b', online: false },
];

const PLUGIN = {
    plugin_id: 'xgpu-demo',
    name: 'Demo infrastructure',
    version: '1.1.0',
    kind: 'integration',
    state: 'ENABLED',
    health_status: 'HEALTHY',
    tool_namespace: 'demo',
    requires: [],
    unmet_dependencies: [],
    enabled_dependents: [],
    operations: [
        { name: 'demo.list_machines', summary: 'List machines', mode: 'sync', mutating: false, input_schema: { type: 'object', properties: {} } },
        {
            name: 'demo.destroy_machine',
            summary: 'Destroy a machine',
            mode: 'async',
            mutating: true,
            input_schema: { type: 'object', required: ['external_uid', 'reason'], properties: { external_uid: { type: 'string' }, reason: { type: 'string' } } },
        },
    ],
    ui: {
        accent: '#8e44d6',
        icon: 'fa-server',
        sections: [
            {
                label: 'Demo infra',
                pages: [
                    {
                        id: 'machines',
                        label: 'Machines',
                        icon: 'fa-server',
                        lead: 'Hosts of the demo plugin.',
                        layout: [
                            { type: 'stat', props: { operation: 'demo.list_machines', path: 'items.length', label: 'Machines' } },
                            {
                                type: 'operation_table',
                                props: {
                                    title: 'Inventory',
                                    operation: 'demo.list_machines',
                                    items: 'items',
                                    row_key: 'external_uid',
                                    columns: [{ key: 'name' }, { key: 'site' }, { key: 'online', format: 'bool' }],
                                    row_actions: [{ operation: 'demo.destroy_machine', label: 'Destroy', input: { external_uid: '{{row.external_uid}}' } }],
                                },
                            },
                        ],
                    },
                ],
            },
        ],
    },
};

/** Stub GET /plugins and the plugin's operations; returns the submitted operations. */
async function stubPlugin(page) {
    const submitted = [];
    await page.route(/\/api\/plugins(\?.*)?$/, (route) =>
        route.fulfill({ json: { catalog_version: 1, items: [PLUGIN] } }),
    );
    await page.route(/\/api\/plugins\/operations(\?.*)?$/, (route) => {
        if (route.request().method() !== 'POST') return route.fulfill({ json: { items: [] } });
        const body = route.request().postDataJSON();
        submitted.push(body);
        const output = body.operation_name === 'demo.list_machines' ? { items: MACHINES } : { destroyed: body.input.external_uid };
        return route.fulfill({ json: { id: `op-${submitted.length}`, operation_name: body.operation_name, status: 'SUCCEEDED', output_payload: output } });
    });
    return submitted;
}

test('a plugin section in its own colour, with a page built from its manifest', async ({ page, backend, signIn }) => {
    const dana = await backend.user('dana');
    const submitted = await stubPlugin(page);
    await signIn(dana);

    const group = page.locator('.xg-nav__group--plugin');
    await expect(group.locator('.xg-nav__section')).toHaveText('Demo infra');
    // the section carries the plugin's accent, the core navigation stays green
    await expect(group).toHaveCSS('--xg-accent-bright', /#[0-9a-f]{6}/);
    await group.getByRole('button', { name: 'Machines' }).click();

    await expect(page).toHaveURL(/view=plugin(%3A|:)xgpu-demo(%3A|:)machines/);
    await expect(page.locator('.xg-page-header__title')).toHaveText('Machines');
    await expect(page.locator('.xg-stat', { hasText: 'Machines' })).toContainText('2');
    await expect(page.locator('tr', { hasText: 'gpu-01' })).toContainText('lab-a');
    // the stat and the table share one call of the list operation
    expect(submitted.filter((op) => op.operation_name === 'demo.list_machines')).toHaveLength(1);

    // a row action opens the operation's form prefilled from the row
    await page.locator('tr', { hasText: 'cpu-01' }).getByRole('button', { name: 'Destroy' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('input[name="demo.destroy_machine-external_uid"]')).toHaveValue('lab-b/cpu-01');
    await dialog.locator('input[name="demo.destroy_machine-reason"]').fill('retired');
    await dialog.locator('button[type="submit"]').click();
    await expect(dialog).toContainText('Done: succeeded');
    expect(submitted.find((op) => op.operation_name === 'demo.destroy_machine')).toMatchObject({
        input: { external_uid: 'lab-b/cpu-01', reason: 'retired' },
    });
    // a change refreshes what the page shows
    await expect.poll(() => submitted.filter((op) => op.operation_name === 'demo.list_machines').length).toBe(2);
});

test('a plugin page of a plugin that is gone says so', async ({ page, backend, signIn }) => {
    const erin = await backend.user('erin');
    await page.route(/\/api\/plugins(\?.*)?$/, (route) => route.fulfill({ json: { catalog_version: 1, items: [] } }));
    await signIn(erin, 'view=plugin:xgpu-demo:machines');
    await expect(page.locator('.xg-page-header__title')).toHaveText('Plugin page unavailable');
    await expect(page.locator('.xg-nav__group--plugin')).toHaveCount(0);
});


test('installed frame gets only the declared read API and disappears on disable', async ({ page, backend, signIn }) => {
    const user = await backend.user('frame-reader');
    const script = `(async () => {
        const data = await xgpu.read('demo.list_machines');
        let denied = 0;
        try { parent.document.title; } catch { denied++; }
        try { await xgpu.read('demo.destroy_machine'); } catch { denied++; }
        try { await xgpu.read('demo.list_machines', { project_id: 3 }); } catch { denied++; }
        document.body.textContent = data.items[0].name + '/' + denied;
    })()`;
    const plugin = JSON.parse(JSON.stringify(PLUGIN));
    plugin.operations.push({ name: 'demo.ui', mode: 'sync', mutating: false, input_schema: { type: 'object' } });
    plugin.ui.sections[0].pages[0].layout = [{
        type: 'stack',
        props: {
            operation: 'demo.ui',
            operations: ['demo.list_machines'],
            frame: { title: 'Machines', version: 1, sha256: require('node:crypto').createHash('sha256').update(script).digest('base64') },
        },
        children: [{ type: 'text', props: { text: 'Standard view' } }],
    }];
    let installed = false;
    const calls = [];
    await page.route(/\/api\/plugins(\?.*)?$/, route =>
        route.fulfill({ json: { catalog_version: 1, items: installed ? [plugin] : [] } }));
    await page.route(/\/api\/plugins\/operations(\?.*)?$/, route => {
        if (route.request().method() !== 'POST') return route.fulfill({ json: { items: [] } });
        const { operation_name } = route.request().postDataJSON();
        calls.push(operation_name);
        const output_payload = operation_name === 'demo.ui' ? { script } : { items: MACHINES };
        return route.fulfill({ json: { status: 'SUCCEEDED', output_payload } });
    });
    await signIn(user);
    const menu = page.locator('.xg-nav__group--plugin');
    await expect(menu).toHaveCount(0);
    installed = true;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await menu.getByRole('button', { name: 'Machines' }).click();
    await expect(page.frameLocator('iframe[title="Machines"]').locator('body')).toHaveText('gpu-01/3');
    expect(calls).toEqual(['demo.ui', 'demo.list_machines']);
    plugin.state = 'DISABLED';
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(menu).toHaveCount(0);
    await expect(page.locator('iframe[title="Machines"]')).toHaveCount(0);
});

test('a project frame requires one user confirmation and a fresh registry grant', async ({ page, backend, signIn }) => {
    const user = await backend.user('frame-writer');
    const script = `
        document.body.innerHTML='<button>Request change</button>';
        document.querySelector('button').onclick=async () => {
            try { await xgpu.requestWrite('demo.refresh', { profile: 'lab' }); }
            catch { document.body.dataset.cancelled = 'yes'; }
        };
    `;
    const plugin = JSON.parse(JSON.stringify(PLUGIN));
    plugin.operations.push(
        { name: 'demo.ui', mode: 'sync', mutating: false, input_schema: { type: 'object', properties: {} } },
        { name: 'demo.refresh', summary: 'Refresh account', mode: 'sync', mutating: true, idempotent: true,
            approval_required: false, admission_required: false,
            input_schema: { type: 'object', properties: { profile: { type: 'string' } }, required: ['profile'] } },
    );
    plugin.ui.sections[0].pages[0].layout = [{
        type: 'stack', props: { operation: 'demo.ui', input: { project_id: '{{project_id}}' },
            operations: [], actions: [{ operation: 'demo.refresh' }],
            frame: { title: 'Control', version: 2, sha256: require('node:crypto').createHash('sha256').update(script).digest('base64') } },
    }];
    const changes = [];
    await page.route(/\/api\/plugins(\?.*)?$/, route => route.fulfill({ json: { items: [plugin] } }));
    await page.route(/\/api\/projects(\?.*)?$/, route =>
        route.fulfill({ json: [{ id: 7, name: 'Research', slug: 'research' }] }));
    await page.route(/\/api\/plugins\/operations(\?.*)?$/, route => {
        if (route.request().method() !== 'POST') return route.fulfill({ json: { items: [] } });
        const body = route.request().postDataJSON();
        if (body.operation_name === 'demo.refresh') changes.push(body);
        return route.fulfill({ json: { status: 'SUCCEEDED', output_payload: { script } } });
    });
    await signIn(user, 'view=plugin:xgpu-demo:machines');
    await page.locator('#plugin-project').selectOption('7');
    const frame = page.frameLocator('iframe[title="Control"]');
    const request = frame.getByRole('button', { name: 'Request change' });
    await request.click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(frame.locator('body')).toHaveAttribute('data-cancelled', 'yes');
    expect(changes).toHaveLength(0);
    await request.click();
    await expect(page.getByRole('dialog')).toContainText('Project #7');
    await page.getByRole('button', { name: 'Approve once' }).click();
    await expect.poll(() => changes.length).toBe(1);
    expect(changes[0]).toMatchObject({ project_id: 7, input: { profile: 'lab' }, idempotency_key: expect.any(String) });
});

test('plugin UX overhaul: auto-project, chip arrays, collapsible advanced, clickable inspect & rich diff/task output', async ({ page, backend, signIn }) => {
    const user = await backend.user('plugin-ux');
    const uxPlugin = {
        ...PLUGIN,
        plugin_id: 'xgpu-ux',
        name: 'UX Demo',
        tool_namespace: 'ux',
        operations: [
            {
                name: 'ux.list_missions',
                summary: 'List missions',
                mode: 'sync',
                mutating: false,
                input_schema: { type: 'object', required: ['project_id'], properties: { project_id: { type: 'integer' } } },
            },
            {
                name: 'ux.create_mission',
                summary: 'Create mission',
                mode: 'sync',
                mutating: true,
                input_schema: {
                    type: 'object',
                    required: ['project_id', 'title', 'allowed_targets'],
                    properties: {
                        project_id: { type: 'integer' },
                        title: { type: 'string', title: 'Mission Title' },
                        model: { type: 'string', title: 'Core LLM Model' },
                        allowed_targets: { type: 'array', items: { type: 'string' }, title: 'Allowed Targets' },
                        max_cost_usd: { type: 'number', title: 'Budget Cap ($)', default: 5.0 },
                    },
                },
            },
            {
                name: 'ux.inspect_mission',
                summary: 'Inspect mission',
                mode: 'sync',
                mutating: false,
                input_schema: { type: 'object', required: ['project_id', 'mission_id'], properties: { project_id: { type: 'integer' }, mission_id: { type: 'string' } } },
            },
        ],
        ui: {
            accent: '#00a896',
            icon: 'fa-robot',
            sections: [
                {
                    label: 'UX Demo',
                    pages: [
                        {
                            id: 'missions',
                            label: 'Missions',
                            icon: 'fa-robot',
                            lead: 'Clean forms and rich outputs.',
                            layout: [
                                {
                                    type: 'operation_table',
                                    props: {
                                        title: 'Missions',
                                        operation: 'ux.list_missions',
                                        input: { project_id: '{{project_id}}' },
                                        items: 'items',
                                        row_key: 'mission_id',
                                        columns: [{ key: 'mission_id', format: 'code' }, { key: 'title' }],
                                        actions: [{ operation: 'ux.create_mission', label: 'New Mission', form: true, input: { project_id: '{{project_id}}' } }],
                                        row_actions: [{ operation: 'ux.inspect_mission', label: 'Inspect', input: { project_id: '{{project_id}}', mission_id: '{{row.mission_id}}' } }],
                                    },
                                },
                            ],
                        },
                    ],
                },
            ],
        },
    };
    const submitted = [];
    await page.route(/\/api\/plugins(\?.*)?$/, (route) => route.fulfill({ json: { catalog_version: 2, items: [uxPlugin] } }));
    await page.route(/\/api\/projects(\?.*)?$/, (route) => route.fulfill({ json: [{ id: 11, name: 'Alpha', slug: 'alpha' }] }));
    await page.route(/\/api\/endpoints(\?.*)?$/, (route) => route.fulfill({ json: { items: [{ id: 'ep-1', name: 'qwen25-15b-live' }] } }));
    await page.route(/\/api\/plugins\/operations(\?.*)?$/, (route) => {
        if (route.request().method() !== 'POST') return route.fulfill({ json: { items: [] } });
        const body = route.request().postDataJSON();
        submitted.push(body);
        if (body.operation_name === 'ux.list_missions') {
            return route.fulfill({ json: { status: 'SUCCEEDED', output_payload: { items: [{ mission_id: 'msn-1', title: 'Refactor Auth' }] } } });
        }
        if (body.operation_name === 'ux.inspect_mission') {
            return route.fulfill({
                json: {
                    status: 'SUCCEEDED',
                    output_payload: {
                        mission_id: 'msn-1',
                        status: 'COMPLETED',
                        tokens_used: 420,
                        cost_usd: 0.0021,
                        workspace: { scion_branch: 'missions/msn-1', rag_chunks: 14 },
                        tasks: [{ task_id: 't1', role: 'architect', assigned_host: 'gpu-01', status: 'COMPLETED', output_text: 'Design approved.' }],
                    },
                },
            });
        }
        return route.fulfill({ json: { status: 'SUCCEEDED', output_payload: { mission_id: 'msn-2', status: 'PLANNED' } } });
    });

    await signIn(user, 'view=plugin:xgpu-ux:missions');
    // Auto-selects the first project and loads table without manual dropdown click
    await expect(page.locator('tr', { hasText: 'Refactor Auth' })).toBeVisible();

    // Clicking the table row opens the rich formatted inspect modal (with Raw JSON toggle)
    await page.locator('tr', { hasText: 'Refactor Auth' }).click();
    const inspectDialog = page.getByRole('dialog');
    await expect(inspectDialog).toContainText('missions/msn-1');
    await expect(inspectDialog).toContainText('Design approved.');
    await inspectDialog.getByRole('button', { name: /Raw JSON/ }).click();
    await expect(inspectDialog.locator('pre.plugin-output')).toContainText('"mission_id": "msn-1"');
    await inspectDialog.getByRole('button', { name: 'Close' }).click();

    // New Mission form hides prefilled project_id, tucks max_cost_usd in Advanced, offers model quick-pick & chip array
    await page.getByRole('button', { name: 'New Mission' }).click();
    const createDialog = page.getByRole('dialog');
    await expect(createDialog.locator('input[name="ux.create_mission-project_id"]')).toHaveCount(0);
    await expect(createDialog).toContainText('Project #11');
    await expect(createDialog.locator('details.operation-form__advanced')).toBeVisible();
    await createDialog.locator('input[name="ux.create_mission-title"]').fill('Hardening Sprint');
    await createDialog.getByRole('button', { name: /qwen25-15b-live/ }).click();
    const chipInput = createDialog.locator('input[name="ux.create_mission-allowed_targets"]');
    await chipInput.fill('api.lab.local, db.lab.local');
    await chipInput.press('Enter');
    await createDialog.locator('button[type="submit"]').click();
    await expect(createDialog).toContainText('Done: succeeded');

    const created = submitted.find((op) => op.operation_name === 'ux.create_mission');
    expect(created.input).toMatchObject({
        project_id: 11,
        title: 'Hardening Sprint',
        model: 'qwen25-15b-live',
        allowed_targets: ['api.lab.local', 'db.lab.local'],
    });
});
