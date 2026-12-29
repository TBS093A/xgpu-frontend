// Datasets: uploaded and sealed in the UI, then used as job input (HDRI backgrounds of synthetic
// data); a synthetic job's output becomes a dataset of its own.
const { test, expect, frame } = require('./support');

const hdri = (name) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(`#?RADIANCE ${name}`) });

test('upload, seal and use a dataset of HDRIs', async ({ page, backend, signIn }) => {
    const alice = await backend.user('alice');
    await backend.blendModel(alice, 'props');
    const node = await backend.node(alice, { capabilities: ['blender-synthetic'] });
    await signIn(alice, 'view=datasets');

    // create: name, files, sealed right after the upload (the default)
    await page.click('.create-button');
    await page.fill('#field-name', 'skies');
    await page.fill('#field-description', 'two test skies');
    await page.setInputFiles('input.upload_input', [hdri('noon.hdr'), hdri('dusk.hdr')]);
    await page.click('form button[type="submit"]');
    const details = page.locator('.element-details');
    await expect(details).toContainText('Sealed');
    await expect(details).toContainText('Files (2)');
    const dusk = details.getByRole('link', { name: 'dusk.hdr' });
    expect(await (await page.request.get(await dusk.getAttribute('href'))).text()).toBe('#?RADIANCE dusk.hdr');
    await expect(details.locator('form')).toHaveCount(0); // sealed: no more uploads

    // the sealed dataset is offered as the backgrounds of synthetic data
    await signIn(alice, 'view=jobs');
    await page.click('.create-button');
    await page.getByLabel('WORKLOAD').selectOption('blender-synthetic');
    await page.getByLabel('Model Id').selectOption({ label: 'props v1.0 (.blend)' });
    await page.getByLabel('Images', { exact: true }).fill('2');
    await page.getByLabel('Images Per Task').fill('2');
    const backgrounds = page.getByLabel('Background Dataset Id');
    const skies = backgrounds.locator('option', { hasText: 'skies (2 files' });
    await backgrounds.selectOption(await skies.getAttribute('value'));
    await page.click('form button[type="submit"]');
    const job = page.locator('.element-details');
    await expect(job).toContainText('Tasks (1)');

    // the node downloads the scene and only the HDRIs its images use
    const [assignment] = await node.agent.assignments(1);
    const downloads = assignment.inputs.map((input) => input.path);
    expect(downloads[0]).toBe('/work/in/scene.blend');
    expect(downloads.length).toBeGreaterThan(1);
    for (const path of downloads.slice(1)) expect(path).toMatch(/^\/work\/in\/backgrounds\/\d{6}\.hdr$/);
    await node.agent.run(assignment, {
        'images/img_000000.png': frame('grey'),
        'images/img_000001.png': frame('grey'),
        'labels/coco_000000_000001.json': Buffer.from('{"images":[],"annotations":[],"categories":[]}'),
    });

    // the output is a dataset of its own, linked from the job
    await expect(job).toContainText('SUCCEEDED');
    await job.getByRole('button', { name: /Open dataset #\d+/ }).click();
    const made = page.locator('.element-details');
    await expect(made).toContainText('Dataset Details');
    await expect(made).toContainText('Sealed');
    await expect(made).toContainText('Files (3)');
});

test('an open dataset takes more files until it is sealed', async ({ page, backend, signIn }) => {
    const bob = await backend.user('bob');
    await signIn(bob, 'view=datasets');
    await page.click('.create-button');
    await page.fill('#field-name', 'drafts');
    await page.getByLabel(/Seal after upload/).uncheck();
    await page.setInputFiles('input.upload_input', [hdri('a.hdr')]);
    await page.click('form button[type="submit"]');
    const details = page.locator('.element-details');
    await expect(details).toContainText('Open (uploading)');
    await expect(details).toContainText('Files (1)');

    await details.locator('input.upload_input').setInputFiles([hdri('b.exr')]);
    await details.getByRole('button', { name: 'UPLOAD' }).click();
    await expect(details).toContainText('Files (2)');

    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('.item-row', { hasText: 'drafts' }).getByRole('button', { name: 'Row actions' }).click();
    await page.getByRole('menuitem', { name: 'Seal' }).click();
    await expect(details).toContainText('Sealed');
    await expect(details.locator('input.upload_input')).toHaveCount(0);
});
