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
