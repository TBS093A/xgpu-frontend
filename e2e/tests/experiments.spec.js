// Experiment tracking and the model registry in the UI: an experiment with a run, a model family
// whose version is promoted to production, and its lineage. The API cannot list experiments or
// families, so the views keep the ones this browser created.
const { test, expect, unique } = require('./support');

const submitIn = (scope) => scope.locator('form button[type="submit"]').click();

/** An organization with one project, made through the API: { project }. */
async function projectOf(backend, user) {
    const slug = unique('lab');
    const org = await backend.post(user, '/organizations', { name: slug, slug });
    const project = await backend.post(user, `/organizations/${org.id}/projects`, { name: 'Research', slug: 'research' });
    return project;
}

test('an experiment with a run, remembered by this browser', async ({ page, backend, signIn }) => {
    const carol = await backend.user('carol');
    const project = await projectOf(backend, carol);
    await signIn(carol, 'view=experiments');
    await expect(page.locator('.no-data')).toHaveText('No experiments yet.');

    await page.click('.create-button');
    const dialog = page.getByRole('dialog');
    await dialog.locator('#field-project_id').selectOption(String(project.id));
    await dialog.locator('#field-name').fill('lora-rank-sweep');
    await dialog.locator('#field-tags').fill('baseline');
    await submitIn(dialog);
    await expect(dialog).toHaveCount(0);

    const details = page.locator('.element-details');
    await expect(details).toContainText('lora-rank-sweep');
    await expect(details).toContainText('Research');
    await expect(details.locator('.no-data')).toHaveText('No runs yet.');

    await details.getByRole('button', { name: 'New run' }).click();
    await dialog.locator('#field-name').fill('rank-16');
    await submitIn(dialog);
    await expect(dialog).toHaveCount(0);
    await expect(details.locator('tr', { hasText: 'rank-16' })).toContainText('learning_rate=0.0001');

    // still there after a reload: kept in this browser
    await page.reload();
    await expect(page.locator('tr', { hasText: 'lora-rank-sweep' })).toHaveCount(1);
});

test('a model version is registered, promoted and traced', async ({ page, backend, signIn }) => {
    const dave = await backend.user('dave');
    const project = await projectOf(backend, dave);
    await signIn(dave, 'view=model-registry');
    await expect(page.locator('.no-data')).toHaveText('No model families yet.');

    await page.click('.create-button');
    const dialog = page.getByRole('dialog');
    await dialog.locator('#field-project_id').selectOption(String(project.id));
    await dialog.locator('#field-name').fill('captioner');
    await submitIn(dialog);
    await expect(dialog).toHaveCount(0);

    const details = page.locator('.element-details');
    await expect(details.locator('.no-data')).toHaveText('No versions registered here yet.');
    await details.getByRole('button', { name: 'Register version' }).click();
    await dialog.locator('#field-artifact_uri').fill('s3://models/captioner/v1/');
    await dialog.locator('#field-artifact_digest').fill(`sha256:${'ab12'.repeat(16)}`);
    await submitIn(dialog);
    await expect(dialog).toHaveCount(0);
    const version = details.locator('tr', { hasText: 'v1' });
    await expect(version).toContainText('STAGING');

    await version.getByRole('button', { name: 'Row actions' }).click();
    await page.getByRole('menuitem', { name: 'Promote' }).click();
    await dialog.locator('#field-alias').fill('prod');
    await submitIn(dialog);
    await expect(dialog).toHaveCount(0);
    await expect(version).toContainText('PRODUCTION');
    await expect(version).toContainText('prod');

    await version.getByRole('button', { name: 'Row actions' }).click();
    await page.getByRole('menuitem', { name: 'Lineage' }).click();
    await expect(dialog).toContainText('captioner');
    await expect(dialog).toContainText('trained from scratch');
});
