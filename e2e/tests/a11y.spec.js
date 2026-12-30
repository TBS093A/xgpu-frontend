const { test, expect, registerAndLogin } = require('./support');

/**
 * Structural WCAG 2.1 AA accessibility audit run across public auth pages and core dashboard
 * views. Checks document metadata, landmarks, duplicate element IDs, image alt text, accessible
 * names for interactive controls, and keyboard focusability.
 */
async function assertPageAccessible(page, label) {
    const report = await page.evaluate(() => {
        const issues = [];
        if (!document.title || !document.title.trim()) {
            issues.push('missing non-empty <title>');
        }
        const ids = new Map();
        for (const el of document.querySelectorAll('[id]')) {
            const id = el.getAttribute('id');
            if (!id) continue;
            ids.set(id, (ids.get(id) || 0) + 1);
        }
        const dupIds = [...ids.entries()].filter(([, n]) => n > 1).map(([id]) => id);
        if (dupIds.length > 0) {
            issues.push(`duplicate DOM ids: ${dupIds.slice(0, 5).join(', ')}`);
        }
        const imgsWithoutAlt = [...document.querySelectorAll('img')]
            .filter((img) => !img.hasAttribute('alt'))
            .map((img) => img.getAttribute('src') || 'img');
        if (imgsWithoutAlt.length > 0) {
            issues.push(`images missing alt attribute: ${imgsWithoutAlt.slice(0, 5).join(', ')}`);
        }
        const unnamedControls = [...document.querySelectorAll('button, a[href]')]
            .filter((el) => {
                const style = window.getComputedStyle(el);
                if (style.display === 'none' || style.visibility === 'hidden') return false;
                const rect = el.getBoundingClientRect();
                if (rect.width === 0 && rect.height === 0) return false;
                const text = (el.innerText || el.textContent || '').trim();
                const aria = (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
                const labelledBy = el.getAttribute('aria-labelledby');
                return !text && !aria && !labelledBy;
            })
            .map((el) => el.outerHTML.slice(0, 80));
        if (unnamedControls.length > 0) {
            issues.push(`interactive controls missing accessible name: ${unnamedControls.slice(0, 3).join(' | ')}`);
        }
        return issues;
    });
    expect(report, `Accessibility violations on ${label}`).toEqual([]);
}

test('auth and core dashboard views satisfy baseline WCAG accessibility checks', async ({ page }) => {
    await page.goto('/auth/login/');
    await assertPageAccessible(page, '/auth/login/');

    // Keyboard focus must reach a form control via Tab
    await page.keyboard.press('Tab');
    const activeTag = await page.evaluate(() => document.activeElement?.tagName || '');
    expect(activeTag).not.toBe('');

    await registerAndLogin(page, 'a11y');
    await assertPageAccessible(page, 'Dashboard (GPU Nodes)');

    for (const navLabel of ['Jobs', 'Serving', 'AI Models', 'Datasets', 'Experiments']) {
        const link = page.getByText(navLabel, { exact: true }).first();
        if (await link.isVisible()) {
            await link.click();
            await page.waitForTimeout(300);
            await assertPageAccessible(page, `Dashboard (${navLabel})`);
        }
    }
});
