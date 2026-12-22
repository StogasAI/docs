import { expect, type Page } from '@playwright/test';

/**
 * Waits until a guide answers clicks and keys, because the ones before then are lost. The static
 * page shows the search shortcut of a Mac. Once it hydrates, the page shows the one of this system,
 * or removes the sidebar that holds it from a narrow window.
 */
export async function waitForGuide(page: Page) {
	if (process.platform === 'darwin') return;
	await expect(page.locator('[data-search-full]', { hasText: '⌘' })).toHaveCount(0);
}

/** Opens the search with its shortcut and returns its field. */
export async function openSearch(page: Page) {
	await waitForGuide(page);
	await page.keyboard.press('Control+k');
	return page.getByRole('combobox', { name: 'Search documentation' });
}
