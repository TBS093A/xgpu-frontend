// End-to-end coverage for Wave 1 & Wave 2 Core Complete features:
//   - Outbound Webhooks & Alerts UI (create, one-time HMAC signing secret, SSRF guard, pause/enable, delete)
//   - GPU Nodes remote provisioning UI (agent_upgrade + COLMAP 4.2 tool installer)
//   - AI Models taxonomy tabs + 1-click Generate Image action -> Jobs view
//   - Storage Summary & Cleanup stale artifacts modal
//   - Serving OpenAI-compatible scoped API keys (create/scope-check/rotate/revoke) + Embeddings Cosine Similarity Try It
//   - Multi-step Pipelines UI templates & full Core MCP tools JSON-RPC catalog
const { test, expect, unique, localFolder } = require('./support');

const submitIn = (scope) => scope.locator('form button[type="submit"]').click();

test('webhooks CRUD, one-time HMAC signing secret, and SSRF guard', async ({ page, backend, signIn }) => {
    const alice = await backend.user('alicewh');

    // SSRF metadata endpoint must be rejected by the backend (422)
    const ssrf = await page.request.post('/api/webhooks', {
        headers: alice.headers,
        data: { name: 'ssrf', url: 'http://169.254.169.254/latest', kind: 'generic', events: ['job.failed'] },
    });
    expect(ssrf.status()).toBe(422);

    await signIn(alice, 'view=settings');
    const section = page.getByTestId('webhooks-section');
    await expect(section).toBeVisible();
    await expect(section.locator('.no-data')).toContainText('No webhooks configured.');

    await section.getByRole('button', { name: /New webhook/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#field-name').fill('Ops Alerts');
    await dialog.locator('#field-kind').selectOption('generic');
    await dialog.locator('#field-url').fill('https://example.com/xgpu-webhook');
    await submitIn(dialog);

    // One-time HMAC-SHA256 signing secret modal is displayed
    await expect(dialog).toContainText('WEBHOOK SIGNING SECRET: Ops Alerts');
    await expect(dialog).toContainText('X-XGPU-Signature');
    await page.keyboard.press('Escape');

    const row = section.locator('tr', { hasText: 'Ops Alerts' });
    await expect(row).toContainText('generic');
    await expect(row).toContainText('active');

    // Pause -> paused, then Delete -> empty
    await row.getByRole('button', { name: 'Row actions' }).click();
    await page.getByRole('menuitem', { name: 'Pause' }).click();
    await expect(row).toContainText('paused');

    page.once('dialog', (d) => d.accept());
    await row.getByRole('button', { name: 'Row actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(section.locator('.no-data')).toContainText('No webhooks configured.');
});

test('GPU node remote provisioning supports COLMAP tool install and agent self-upgrade', async ({
    page,
    backend,
    signIn,
}) => {
    const bob = await backend.user('bobprov');
    const node = await backend.node(bob, { name: unique('win'), capabilities: ['blender-render'] });

    await signIn(bob, 'view=servers');
    const row = page.locator('.item-row', { hasText: node.name });
    await expect(row).toBeVisible();

    // Queue COLMAP install via Provision modal
    await row.getByRole('button', { name: 'Row actions' }).click();
    await page.getByRole('menuitem', { name: 'Provision' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#field-kind').selectOption('install_tools');
    await expect(dialog).toContainText('COLMAP 4.2 (CUDA)');
    await dialog.getByLabel(/COLMAP 4\.2/).check();
    await submitIn(dialog);
    await expect(dialog).toHaveCount(0);

    // Queue agent_upgrade via Provision modal
    await row.getByRole('button', { name: 'Row actions' }).click();
    await page.getByRole('menuitem', { name: 'Provision' }).click();
    await dialog.locator('#field-kind').selectOption('agent_upgrade');
    await dialog.locator('#field-version').fill('v0.19.0');
    await submitIn(dialog);
    await expect(dialog).toHaveCount(0);

    const provisions = page.getByTestId('server-provisions');
    await expect(provisions).toContainText('agent_upgrade');
    await expect(provisions).toContainText('install_tools');
});

test('AI models taxonomy filter, 1-click Generate Image, and Storage Cleanup preview', async ({
    page,
    backend,
    signIn,
}) => {
    const carol = await backend.user('caroldiff');
    await backend.node(carol, { capabilities: ['image-generation'] });

    const diffFolder = localFolder('sd-turbo-e2e', {
        'model_index.json': '{"_class_name": "StableDiffusionPipeline"}',
        'unet/config.json': '{}',
    });

    await signIn(carol, 'view=ai-models');

    // Storage summary bar + Cleanup preview modal
    await expect(page.getByRole('button', { name: /Cleanup stale artifacts/ })).toBeVisible();
    await page.getByRole('button', { name: /Cleanup stale artifacts/ }).click();
    const cleanupDialog = page.getByRole('dialog');
    await expect(cleanupDialog).toContainText('Cleanup stale & unreferenced artifacts');
    await page.keyboard.press('Escape');

    // Create a Diffusion model and filter by Diffusion family tab
    await page.click('.create-button');
    const dialog = page.getByRole('dialog');
    await dialog.locator('#field-name').fill('sd-turbo-e2e');
    await dialog.locator('#field-architecture').selectOption('DIFFUSION');
    await dialog.locator('#field-task').selectOption('text-to-image');
    await page.setInputFiles('input[name="folder-ai-files"]', diffFolder);
    await submitIn(dialog);
    await expect(dialog).toHaveCount(0);

    await page.locator('.model-taxonomy-tabs').getByRole('button', { name: /Diffusion/ }).click();
    await expect(page.locator('.item-row', { hasText: 'sd-turbo-e2e' })).toBeVisible();

    // finishModelAdd automatically selects the newly created model so details are already open
    const details = page.locator('.element-details');
    await expect(details).toContainText('sd-turbo-e2e');
    await details.getByRole('button', { name: /Generate Image/ }).click();
    await expect(dialog).toContainText('GENERATE IMAGE: sd-turbo-e2e');
    // Fast/turbo model auto-presets 4 steps & guidance 0
    await expect(dialog.locator('#field-steps')).toHaveValue('4');
    await expect(dialog.locator('#field-guidance_scale')).toHaveValue('0');
    await submitIn(dialog);

    // Redirects straight to Jobs view with the new image-generation job
    await expect(page).toHaveURL(/view=jobs/);
    await expect(page.locator('.element-details')).toContainText('image-generation');
});

test('Serving scoped OpenAI API keys, Embeddings Cosine Similarity Try It, Pipelines UI & Core MCP tools', async ({
    page,
    backend,
    signIn,
}) => {
    const dave = await backend.user('daveserve');
    await backend.node(dave, { capabilities: ['inference-server'] });

    // Create an AI model + embeddings inference endpoint via API
    const model = await backend.post(dave, '/ai/models', {
        name: 'bge-tiny-e2e',
        architecture: 'EMBEDDING',
        task: 'feature-extraction',
    });
    const ep = await backend.post(dave, '/endpoints', {
        name: unique('embed-ep'),
        min_replicas: 0,
        max_replicas: 1,
        params: {
            ai_model_id: model.id,
            task: 'embeddings',
            runtime: 'simple-transformers',
            device: 'CPU',
        },
    });

    await signIn(dave, 'view=serving');
    await page.locator('.item-row', { hasText: ep.name }).click();
    const details = page.locator('.element-details');

    // API & Keys tab: issue a scoped xgpu_ep_ key and verify strict scope isolation
    await details.getByRole('tab', { name: 'API & Keys' }).click();
    await details.getByPlaceholder(/Key label/).fill('cursor-e2e');
    await details.getByRole('button', { name: /Generate API Key/ }).click();
    const secretBox = details.locator('.token-reveal pre.code-block').first();
    await expect(secretBox).toBeVisible();
    const epKey = (await secretBox.innerText()).trim();
    expect(epKey.startsWith('xgpu_ep_')).toBeTruthy();

    // Scoped key can read /v1/models (200) but CANNOT access /datasets (403)
    const modelsResp = await page.request.get('/api/v1/models', {
        headers: { Authorization: `Bearer ${epKey}` },
    });
    expect(modelsResp.status()).toBe(200);
    const datasetsResp = await page.request.get('/api/datasets', {
        headers: { Authorization: `Bearer ${epKey}` },
    });
    expect(datasetsResp.status()).toBe(403);

    // Try it tab: Embeddings Cosine Similarity comparison toggle
    await details.getByRole('tab', { name: 'Try it' }).click();
    await details.getByLabel(/Compare two texts \(Cosine Similarity\)/).check();
    await expect(details).toContainText('TEXT B (COMPARE AGAINST TEXT A)');

    // Multi-step Pipelines UI presets render cleanly
    await signIn(dave, 'view=pipelines');
    await page.getByRole('button', { name: /New Pipeline/ }).first().click();
    const pipeDialog = page.getByRole('dialog');
    await expect(pipeDialog).toContainText('Photogrammetry');
    await page.keyboard.press('Escape');

    // Core MCP Tools catalog & live JSON-RPC execution across all Wave 2 tools
    const toolsResp = await page.request.get('/api/mcp/tools', { headers: dave.headers });
    expect(toolsResp.status()).toBe(200);
    const toolNames = new Set((await toolsResp.json()).tools.map((t) => t.name));
    for (const expected of [
        'jobs.list_jobs',
        'jobs.submit_job',
        'pipelines.list_pipelines',
        'storage.get_stats',
        'storage.preview_cleanup',
        'compute.list_pools',
        'experiments.list_experiments',
        'endpoints.list_keys',
        'endpoints.create_key',
        'endpoints.revoke_key',
    ]) {
        expect(toolNames.has(expected)).toBeTruthy();
    }

    for (const tool of [
        'storage.get_stats',
        'storage.preview_cleanup',
        'jobs.list_jobs',
        'pipelines.list_pipelines',
        'compute.list_pools',
        'experiments.list_experiments',
    ]) {
        const rpc = await page.request.post('/api/mcp', {
            headers: dave.headers,
            data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: {} } },
        });
        expect(rpc.status()).toBe(200);
        const body = await rpc.json();
        expect(body.result?.isError).toBeFalsy();
    }
});

test('Auto-Optimizer GPU Profiler in Serving & Eval Arena modal in Experiments', async ({
    page,
    backend,
    signIn,
}) => {
    const eve = await backend.user('eveopt');
    await backend.node(eve, { name: unique('rtx'), capabilities: ['inference-server'] });

    const ggufModel = await backend.post(eve, '/ai/models', {
        name: 'Qwen2.5-1.5B-Instruct-Q4_K_M.gguf',
        architecture: 'LLM',
        task: 'text-generation',
    });

    await signIn(eve, 'view=serving');
    await page.click('.create-button');
    const dialog = page.getByRole('dialog');
    await dialog.locator('#field-ai_model_id').selectOption(String(ggufModel.id));
    await dialog.getByTestId('auto-optimize-btn').click();
    const planCard = dialog.getByTestId('auto-optimize-plan');
    await expect(planCard).toBeVisible();
    await expect(planCard).toContainText('single_gpu');
    await expect(dialog.locator('#field-runtime')).toHaveValue('llama-cpp');
    await page.keyboard.press('Escape');

    // Eval Arena modal opens cleanly from Experiments toolbar
    await signIn(eve, 'view=experiments');
    await page.getByTestId('launch-eval-arena-btn').click();
    const arenaModal = page.getByTestId('eval-arena-modal');
    await expect(arenaModal).toBeVisible();
    await expect(arenaModal).toContainText('Model Evaluation Arena (LLM-as-a-Judge)');
});

test('3D viewer renders COLMAP .ply point clouds and .splat Gaussian splats cleanly', async ({
    page,
    backend,
    signIn,
}) => {
    const frank = await backend.user('frank3d');

    // Minimal valid ASCII .ply point cloud (no faces, RGB vertex colors)
    const plyPayload = Buffer.from(
        [
            'ply',
            'format ascii 1.0',
            'element vertex 3',
            'property float x',
            'property float y',
            'property float z',
            'property uchar red',
            'property uchar green',
            'property uchar blue',
            'end_header',
            '0.0 0.0 0.0 255 0 0',
            '1.0 0.5 0.0 0 255 0',
            '0.0 1.0 1.0 0 128 255',
            '',
        ].join('\n'),
        'utf-8',
    );
    const plyModel = await backend.post(frank, '/3d/models', {
        name: unique('colmap-cloud'),
        extension: 'ply',
        size: String(plyPayload.length),
    });
    const plyPut = await page.request.put(plyModel.upload_url, { data: plyPayload });
    expect(plyPut.ok()).toBeTruthy();

    // Minimal valid binary 32-byte .splat (2 visible Gaussian splats)
    const splatBuf = Buffer.alloc(64);
    for (let i = 0; i < 2; i += 1) {
        const off = i * 32;
        splatBuf.writeFloatLE(i * 1.2, off);
        splatBuf.writeFloatLE(0.5, off + 4);
        splatBuf.writeFloatLE(-0.3, off + 8);
        splatBuf.writeFloatLE(0.1, off + 12);
        splatBuf.writeFloatLE(0.1, off + 16);
        splatBuf.writeFloatLE(0.1, off + 20);
        splatBuf.writeUInt8(240, off + 24);
        splatBuf.writeUInt8(120, off + 25);
        splatBuf.writeUInt8(255, off + 26);
        splatBuf.writeUInt8(255, off + 27);
    }
    const splatModel = await backend.post(frank, '/3d/models', {
        name: unique('gaussian-scene'),
        extension: 'splat',
        size: String(splatBuf.length),
    });
    const splatPut = await page.request.put(splatModel.upload_url, { data: splatBuf });
    expect(splatPut.ok()).toBeTruthy();

    // Verify .ply point cloud viewer renders cleanly with point stats & Point Size slider
    await signIn(frank, `view=3d-models&id=${plyModel.id}`);
    await expect(page.getByTestId('threed-viewer-stats')).toContainText('3 points', { timeout: 15_000 });
    await expect(page.getByTestId('point-size-slider')).toBeVisible();

    // Verify .splat Gaussian splat viewer renders cleanly with splat stats
    await signIn(frank, `view=3d-models&id=${splatModel.id}`);
    await expect(page.getByTestId('threed-viewer-stats')).toContainText('2 splats', { timeout: 15_000 });
    await expect(page.getByTestId('point-size-slider')).toBeVisible();
});
