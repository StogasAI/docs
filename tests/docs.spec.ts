import AxeBuilder from '@axe-core/playwright';
import { chromium, expect, test as base, type Locator, type Page } from '@playwright/test';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { openSearch, waitForGuide } from './guide';

const test = base.extend<{ browserZoom: number }>({
	browserZoom: [1, { option: true }],
	page: async ({ page, baseURL, viewport, browserZoom }, use) => {
		const extension = resolve(__dirname, 'fixtures/browser-zoom');
		const context =
			browserZoom === 1
				? undefined
				: await chromium.launchPersistentContext('', {
						channel: 'chromium',
						baseURL,
						viewport,
						ignoreDefaultArgs: ['--hide-scrollbars'],
						args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
					});
		const errors: string[] = [];
		try {
			if (context) {
				page = context.pages()[0];
			}
			page.on('pageerror', (error) => errors.push(error.message));
			if (context) {
				await page.goto('/docs');
				const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
				await worker.evaluate(`(async () => {
					const [tab] = await chrome.tabs.query({ active: true });
					await chrome.tabs.setZoom(tab.id, ${browserZoom});
				})()`);
			}
			await use(page);
			expect(errors).toEqual([]);
		} finally {
			await context?.close();
		}
	}
});

async function expectReadingRegion(page: Page, id: string) {
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await page.evaluate(() => document.fonts.ready);
	await expect
		.poll(() =>
			page.evaluate((id) => {
				const heading = document.getElementById(id)?.getBoundingClientRect();
				const introduction = document
					.getElementById(id)
					?.nextElementSibling?.getBoundingClientRect();
				const outline = document
					.querySelector('[data-toc-popover-trigger]')
					?.getBoundingClientRect();
				return (
					!!heading &&
					!!introduction &&
					!!outline &&
					heading.top >= outline.bottom &&
					introduction.top >= heading.bottom &&
					introduction.bottom <= innerHeight
				);
			}, id)
		)
		.toBe(true);
}

// Base UI shows the response status indicator only after hydration; earlier clicks are lost.
// The test server's loopback address reads as the local environment, whose services hydrated
// samples and the playground name. The static HTML names production's.
const LOCAL_API = 'https://api.stogas.localhost';
const LOCAL_DASHBOARD = 'https://app.stogas.localhost';

async function waitForHydration(page: Page) {
	await expect(
		page.locator('.stogas-api-operation-main [role="tablist"] > [role="presentation"]').first()
	).toBeVisible();
	// A reference page starts again once it learns its environment, which drops earlier clicks.
	await expect(page.locator('.stogas-api-operation-examples pre').first()).toContainText(
		'.stogas.localhost/'
	);
}

// The playground loads on demand and hydrates apart from the page; a click before then is lost.
async function openPlayground(page: Page) {
	const dialog = page.getByRole('dialog');
	await expect(async () => {
		if (!(await dialog.isVisible()))
			await page.getByRole('button', { name: 'Try in Playground', exact: true }).click();
		await expect(dialog.getByRole('textbox', { name: 'Request JSON' })).toBeVisible({
			timeout: 1000
		});
	}).toPass({ timeout: 10_000 });
}

async function searchForSection(page: Page, query: string, title: string) {
	await (await openSearch(page)).fill(query);
	await expect(page.getByRole('dialog').getByRole('option').first()).toContainText(title);
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
}

test('page outline names its progress and follows a keyboard-selected section', async ({
	page
}) => {
	await page.setViewportSize({ width: 1180, height: 757 });
	await page.goto('/docs/reasoning');
	const trigger = page.getByRole('button', { name: /On this page/ });
	await expect(trigger).toBeVisible();
	await expect(page.getByRole('progressbar', { name: 'Page outline progress' })).toHaveAttribute(
		'aria-valuemin',
		'0'
	);
	await trigger.focus();
	await page.keyboard.press('Enter');
	const target = page
		.locator('[data-toc-popover-content]')
		.getByRole('link', { name: 'Set a token budget', exact: true });
	await target.focus();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/#set-a-token-budget$/);
	await expect(trigger).toHaveAttribute('aria-expanded', 'false');
	await expect
		.poll(async () =>
			Number(
				await page
					.getByRole('progressbar', { name: 'Page outline progress' })
					.getAttribute('aria-valuenow')
			)
		)
		.toBeGreaterThan(0);
});

test('the article keeps its place before the page outline loads', async ({ browser }) => {
	// The first paint comes before any script runs, and the outline follows the article in the
	// document, so a browser can paint the article before the outline arrives.
	const context = await browser.newContext({ javaScriptEnabled: false });
	try {
		const page = await context.newPage();
		await page.goto('/docs/policies/routing');
		const article = page.locator('#nd-page');
		const placed = await article.boundingBox();
		expect(placed).not.toBeNull();
		await page.locator('#nd-toc').evaluate((outline) => outline.remove());
		expect(await article.boundingBox()).toEqual(placed);
	} finally {
		await context.close();
	}
});

for (const viewport of [
	{ width: 333, height: 504, zoom: 1.5 },
	{ width: 590, height: 378, zoom: 2 }
]) {
	test.describe(`native browser zoom ${viewport.zoom * 100}%`, () => {
		test.use({
			browserZoom: viewport.zoom,
			viewport: {
				width: Math.round(viewport.width * viewport.zoom),
				height: viewport.height * viewport.zoom
			}
		});
		test(`search, outline and history reveal the section at ${viewport.width} × ${viewport.height}`, async ({
			page
		}) => {
			expect(
				await page.evaluate(() => ({
					width: innerWidth,
					height: innerHeight,
					zoom: devicePixelRatio
				}))
			).toEqual({ width: viewport.width, height: viewport.height, zoom: viewport.zoom });
			await page.goto('/docs/policies/limits');
			await (await openSearch(page)).fill('conditional rules');
			await expect(page.getByRole('dialog').getByRole('option').first()).toContainText('Rules');
			await page.keyboard.press('ArrowDown');
			await page.keyboard.press('Enter');
			const outline = page.getByRole('button', { name: /On this page/ });
			async function expectVisibleSection() {
				await expect(page).toHaveURL(/\/policies\/rules#conditional-rules$/);
				await expectReadingRegion(page, 'conditional-rules');
			}
			await expectVisibleSection();
			await page.goBack();
			await expect(page).toHaveURL(/\/policies\/limits$/);
			await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
			await page.goForward();
			await expectVisibleSection();
			await outline.click();
			await page
				.locator('[data-toc-popover-content]')
				.getByRole('link', { name: 'Conditional rules', exact: true })
				.click();
			await expect(outline).toHaveAttribute('aria-expanded', 'false');
			await expectVisibleSection();
			await page.reload();
			await expectVisibleSection();
		});
	});
}

test.describe('native browser zoom 200% at 400 × 378', () => {
	test.use({ browserZoom: 2, viewport: { width: 800, height: 756 } });
	test('sidebar opening and closing preserves a search anchor through history', async ({
		page
	}) => {
		await page.goto('/docs');
		await searchForSection(page, 'lifetime or recurring', 'Limits');
		await expect(page).toHaveURL(/\/policies\/limits#lifetime-or-recurring$/);
		await expectReadingRegion(page, 'lifetime-or-recurring');
		await page.getByRole('button', { name: 'Open Sidebar', exact: true }).click();
		await page
			.locator('#nd-sidebar-mobile')
			.getByRole('button', { name: 'Close Sidebar', exact: true })
			.click();
		await expectReadingRegion(page, 'lifetime-or-recurring');
		await page.goBack();
		await expect(page).toHaveURL(/\/docs$/);
		await page.goForward();
		await expectReadingRegion(page, 'lifetime-or-recurring');
	});

	test('replacing a dismissed sidebar search reveals the current hash again', async ({ page }) => {
		await page.goto('/docs/policies/rules#conditional-rules');
		await waitForGuide(page);
		await expectReadingRegion(page, 'conditional-rules');
		await page.getByRole('button', { name: 'Open Sidebar', exact: true }).click();
		const close = page
			.locator('#nd-sidebar-mobile')
			.getByRole('button', { name: 'Close Sidebar', exact: true });
		await close.focus();
		await page.keyboard.press('Control+k');
		await page
			.getByRole('combobox', { name: 'Search documentation' })
			.fill('lifetime or recurring');
		await expect(page.getByRole('option').first()).toContainText('Limits');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('combobox', { name: 'Search documentation' })).toHaveCount(0);
		await expect(close).toBeFocused();
		await close.click();
		await searchForSection(page, 'conditional rules', 'Rules');
		await expect(page).toHaveURL(/\/policies\/rules#conditional-rules$/);
		await expectReadingRegion(page, 'conditional-rules');
	});
});

test('nested schemas open in their card with keyboard focus and their own filter', async ({
	page
}) => {
	await page.setViewportSize({ width: 333, height: 504 });
	await page.goto('/docs/policies/routing');
	await waitForGuide(page);
	const schema = page.locator('[id="policy-settings.routing"]');
	const filter = schema.getByRole('textbox', { name: 'Filter Properties' });
	const current = schema.locator('[aria-current="page"]');
	await filter.fill('nodes');
	await expect(schema.getByRole('button', { name: 'object', exact: true })).toHaveCount(1);
	await schema.getByRole('button', { name: 'object', exact: true }).focus();
	await page.keyboard.press('Enter');
	await expect(current).toHaveText('nodes');
	await expect(current).toBeFocused();
	await expect(current).toBeInViewport({ ratio: 1 });
	await expect(filter).toHaveValue('');
	await filter.fill('zzznoproperty');
	await expect(schema).toContainText('No property matching "zzznoproperty"');
	await schema.getByRole('button', { name: 'routing', exact: true }).click();
	await expect(current).toHaveText('routing');
	await expect(current).toBeFocused();
	await expect(schema.getByRole('button', { name: 'Copy Link: nodes', exact: true })).toBeVisible();
});

test('a long list of choices shows its first values and opens in full', async ({ page }) => {
	await page.goto('/docs/reference/dashboard/activity/getActivityEvent');
	await waitForHydration(page);
	const toggle = page.getByRole('button', { name: /^Show (?:\d+ more|less)$/ });
	const values = toggle.locator('xpath=..').locator('code');
	await expect(values).toHaveCount(8);
	const hidden = Number(/\d+/.exec(await toggle.innerText())![0]);
	await toggle.focus();
	await page.keyboard.press('Enter');
	await expect(toggle).toHaveText('Show less');
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await expect(toggle).toBeFocused();
	await expect(values).toHaveCount(8 + hidden);
	await page.keyboard.press('Enter');
	await expect(values).toHaveCount(8);
});

test('collapsed desktop sidebar keeps an accurate action name and expanded state', async ({
	page
}) => {
	await page.goto('/docs');
	await waitForGuide(page);
	await page
		.locator('#nd-sidebar')
		.getByRole('button', { name: /^(?:Collapse|Toggle) Sidebar$/, exact: true })
		.click();
	const expand = page
		.getByRole('button', { name: /^(?:Expand|Toggle) Sidebar$/, exact: true })
		.last();
	await expect(expand).toHaveAttribute('aria-expanded', 'false');
	await expand.focus();
	await page.keyboard.press('Enter');
	await expect(page.locator('#nd-sidebar')).not.toHaveAttribute('inert');
	await expect(
		page
			.locator('#nd-sidebar')
			.getByRole('button', { name: /^(?:Collapse|Toggle) Sidebar$/, exact: true })
	).toHaveAttribute('aria-expanded', 'true');
});

test('provider routing alternatives name and expose their object fields', async ({ page }) => {
	await page.goto('/docs/reference/openai-compatible/createChatCompletion');
	await waitForHydration(page);
	const row = page
		.getByRole('button', { name: 'Copy Link: provider', exact: true })
		.locator('../..');
	await expect(row).toContainText('Provider ID');
	await expect(row).not.toContainText('unknown');
	await row.getByRole('button', { name: 'Provider constraints', exact: true }).click();
	const body = page.locator('[id="request-body.applicationjson.body"]');
	await expect(body.locator('[aria-current="page"]')).toHaveText('provider');
	for (const field of ['only', 'order', 'allow_fallbacks', 'require_parameters']) {
		await expect(
			body.getByRole('button', { name: `Copy Link: ${field}`, exact: true })
		).toBeVisible();
	}
});

test('a choice inside a choice opens under its own name', async ({ page }) => {
	const row = (field: string) =>
		page
			.getByRole('button', { name: `Copy Link: ${field}`, exact: true })
			.first()
			.locator('../..');
	const forms = page.getByRole('combobox', { name: 'Schema variant' });

	await page.goto('/docs/reference/openai-compatible/createResponse');
	await waitForHydration(page);
	await row('input').getByRole('button', { name: 'ResponsesRequestInputItem' }).click();
	await expect(row('output')).toContainText('|ResponsesInputImageBlock|ResponsesInputFileBlock|');
	await expect(row('content')).toContainText('string|array<ResponsesRequestContentBlock>');
	await row('content').getByRole('button', { name: 'ResponsesRequestContentBlock' }).click();
	await expect(forms).toHaveText(['ResponsesRequestTextBlock']);
	await forms.click();
	await page.getByRole('option', { name: 'ResponsesInputImageBlock' }).click();
	await expect(forms).toHaveText(['ResponsesInputImageBlock', '{ image_url }']);

	// A JSON value can hold JSON values, and its line still ends.
	await page.goto('/docs/reference/dashboard/activity/getActivityEvent');
	await waitForHydration(page);
	await row('changes').getByRole('button', { name: 'object', exact: true }).click();
	await expect(row('before')).toContainText('string|number|boolean|null|array<Json>|object');
	await row('before').getByRole('button', { name: 'Json', exact: true }).click();
	await forms.click();
	await page.getByRole('option', { name: 'array<Json>' }).click();
	await expect(row('[index: integer]')).toContainText(
		'string|number|boolean|null|array<Json>|object'
	);
});

test('API samples are formatted and highlighted with JavaScript disabled', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	try {
		const page = await context.newPage();
		for (const endpoint of [
			'openai-compatible/createChatCompletion',
			'openai-compatible/createResponse',
			'catalog/listModels',
			'catalog/getCatalog',
			'catalog/getCatalogPart'
		]) {
			await page.goto(`/docs/reference/${endpoint}`);
			const examples = page.locator('.stogas-api-operation-examples');
			const blocks = examples.locator('pre:visible');
			expect(await blocks.count()).toBeGreaterThanOrEqual(2);
			for (const block of await blocks.all()) {
				await expect(block.locator('[style*="--shiki-"]').first()).toBeVisible();
				const text = await block.textContent();
				if (text?.startsWith('{') || text?.startsWith('['))
					expect(text).toBe(JSON.stringify(JSON.parse(text), null, 2));
			}
			await expect(blocks.first()).toContainText('https://api.stogas.ai/');
		}
	} finally {
		await context.close();
	}
});

test('dashboard API pages document the operation without a playground', async ({
	page,
	request
}) => {
	const path = '/docs/reference/dashboard/api-keys/createApiKey';
	await page.goto(path);
	await waitForHydration(page);
	const main = page.locator('.stogas-api-operation-main');
	await expect(main).toContainText('/api/{orgId}/keys');
	await expect(main).toContainText('Read and write');
	await expect(page.getByRole('button', { name: 'Try in Playground', exact: true })).toHaveCount(0);
	await expect(page.locator('.stogas-api-operation-examples pre').first()).toContainText(
		`${LOCAL_DASHBOARD}/api/`
	);
	expect(
		(
			await new AxeBuilder({ page })
				.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
				.analyze()
		).violations
	).toEqual([]);
	// The page carries only its own operation, not the whole document.
	expect(await (await request.get(path)).text()).not.toContain('/api/{orgId}/members');
});

test('switching sample languages preserves highlighting', async ({ page }) => {
	await page.goto('/docs/reference/openai-compatible/createChatCompletion');
	await waitForHydration(page);
	const language = page.getByRole('combobox', { name: 'Code language' });
	const sample = page.locator('figure', { has: language }).locator('pre');
	for (const name of ['JavaScript', 'Go', 'Python', 'Java', 'C#', 'Rust', 'cURL']) {
		await language.click();
		await page.getByRole('option', { name, exact: true }).click();
		await expect(language).toHaveText(name);
		await expect(sample.locator('[style*="--shiki-"]').first()).toBeVisible();
	}
});

test('defaults to dark, preserves light preference, and supports keyboard access', async ({
	page
}) => {
	await page.goto('/docs');
	await expect(page.locator('html')).toHaveClass(/dark/);
	await expect(page.locator('html')).toHaveCSS('color-scheme', /^(?:only dark|dark only)$/);
	await page.keyboard.press('Tab');
	const skip = page.getByRole('link', { name: 'Skip to content', exact: true });
	await expect(skip).toBeFocused();
	expect((await skip.boundingBox())?.width).toBeGreaterThan(100);
	await page.keyboard.press('Enter');
	await expect(page.locator('#nd-page')).toBeFocused();
	expect(
		(
			await new AxeBuilder({ page })
				.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
				.analyze()
		).violations
	).toEqual([]);
	await page.getByRole('button', { name: 'Toggle Theme' }).click();
	await expect(page.locator('html')).toHaveClass(/light/);
	await page.reload();
	await expect(page.locator('html')).toHaveClass(/light/);
	await expect(page.locator('html')).toHaveCSS('color-scheme', /^(?:only light|light only)$/);
	await page.evaluate(() => document.fonts.ready);
	expect(
		(
			await new AxeBuilder({ page })
				.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
				.analyze()
		).violations
	).toEqual([]);
});

test('API reference controls and code remain accessible in both themes', async ({ page }) => {
	// Four full-page accessibility scans and a reload take about 25 seconds.
	test.slow();
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/docs/reference/openai-compatible/createChatCompletion');
	for (const theme of ['dark', 'light']) {
		await expect(page.locator('html')).toHaveClass(new RegExp(theme));
		await waitForHydration(page);
		await page.evaluate(() => document.fonts.ready);
		for (const playground of [false, true]) {
			if (playground) {
				await openPlayground(page);
				await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
			}
			expect(
				(
					await new AxeBuilder({ page })
						.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
						.analyze()
				).violations
			).toEqual([]);
		}
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		if (theme === 'dark') {
			await page.getByRole('button', { name: 'Toggle Theme' }).click();
			await expect(page.locator('html')).toHaveClass(/light/);
			await page.reload();
		}
	}
});

test('static search finds guides and API reference, with keyboard navigation', async ({ page }) => {
	await page.goto('/docs');
	const search = await openSearch(page);
	await search.fill('Quickstart');
	await expect(
		page
			.getByRole('dialog')
			.getByRole('option', { name: /Quickstart/ })
			.first()
	).toBeVisible();
	await search.fill('Compatibility notes');
	await expect(
		page
			.getByRole('dialog')
			.getByRole('option', { name: /Compatibility notes/ })
			.first()
	).toBeVisible();
	const result = page
		.getByRole('dialog')
		.getByRole('option', { name: /Compatibility notes/ })
		.first();
	expect(
		(
			await new AxeBuilder({ page })
				.withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
				.analyze()
		).violations
	).toEqual([]);
	await result.click();
	await expect(page).toHaveURL(/\/docs\/reference\/provider-behavior/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Compatibility notes');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await page.keyboard.press('Control+k');
	await search.fill('Quickstart');
	const firstResult = page.getByRole('dialog').getByRole('option').first();
	await expect(firstResult).toContainText('Quickstart');
	await expect(firstResult).toHaveAttribute('aria-selected', 'true');
	await page.keyboard.press('ArrowDown');
	await expect(firstResult).toHaveAttribute('aria-selected', 'false');
	await page.keyboard.press('ArrowUp');
	await expect(firstResult).toHaveAttribute('aria-selected', 'true');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/docs\/quickstart(?:#.*)?$/);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quickstart');
});

test('search puts the page whose title was typed before pages that mention it', async ({
	page
}) => {
	await page.goto('/docs');
	const search = await openSearch(page);
	const first = page.getByRole('dialog').getByRole('option').first();
	for (const title of ['Limits', 'Reasoning', 'Anthropic', 'Activity']) {
		await search.fill(title);
		await expect(first).toHaveText(new RegExp(`${title}$`));
	}
	// A section with the words in its heading comes before texts that hold them.
	await search.fill('spending limit');
	await expect(first).toHaveText(/Limits$/);
});

test('search says when its index could not load', async ({ page }) => {
	await page.setViewportSize({ width: 333, height: 504 });
	await page.route('**/api/search', (route) => route.abort());
	await page.goto('/docs');
	await (await openSearch(page)).fill('quickstart');
	const message = page.getByRole('dialog').getByRole('status');
	await expect(message).toHaveText(
		'Search could not load. Check your connection and reload the page to try again.'
	);
	// The whole message fits a phone.
	expect(await message.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
	await expect(page.getByRole('option')).toHaveCount(0);
});

test('search dismissal restores the opener and its next keyboard position', async ({ page }) => {
	await page.goto('/docs/policies/editing');
	await waitForGuide(page);
	const search = page.getByRole('combobox', { name: 'Search documentation' });
	const trigger = page.getByRole('button', { name: /^Search/ }).filter({ visible: true });
	const policyLink = page.getByRole('link', { name: 'Edit a policy', exact: true });
	for (const opener of [trigger, policyLink]) {
		await opener.focus();
		await page.keyboard.press('Tab');
		const next = await page.evaluateHandle(() => document.activeElement);
		for (const close of ['Escape', 'button']) {
			await opener.focus();
			if (opener === trigger && close === 'Escape') await opener.click();
			else await page.keyboard.press(opener === trigger ? 'Enter' : 'Control+k');
			await expect(search).toBeFocused();
			await expect(page.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
			await page.keyboard.press('Tab');
			await expect(page.getByRole('button', { name: 'Close Search' })).toBeFocused();
			await page.keyboard.press('Tab');
			await expect(search).toBeFocused();
			if (close === 'Escape') await page.keyboard.press('Escape');
			else await page.getByRole('button', { name: 'Close Search' }).click();
			await expect(page.getByRole('dialog')).toHaveCount(0);
			await expect(opener).toBeFocused();
			await page.keyboard.press('Tab');
			expect(await page.evaluate((target) => document.activeElement === target, next)).toBe(true);
		}
		await next.dispose();
	}
	// Opening without a focused control falls back to the search button in reach: the sidebar's, the
	// phone header's, and that of the panel which stands in for a collapsed sidebar.
	const button = page
		.locator(':is([data-search], [data-search-full]):not([inert] *)')
		.filter({ visible: true });
	for (const layout of ['sidebar', 'phone', 'collapsed']) {
		await page.setViewportSize({ width: layout === 'phone' ? 390 : 1440, height: 1000 });
		if (layout === 'collapsed')
			await page.locator('#nd-sidebar').getByRole('button', { name: 'Toggle Sidebar' }).click();
		await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
		await page.keyboard.press('Control+k');
		await expect(search).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(button).toBeFocused();
	}
});

test('copy controls copy their example and clear native scrollbars, and statuses stay distinct', async ({
	page,
	context
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto('/docs/reference/openai-compatible/createChatCompletion');
	await waitForHydration(page);
	// The clipboard is cleared first, so each copy is checked on its own.
	const copiedText = async (button: Locator) => {
		await page.evaluate(() => navigator.clipboard.writeText(''));
		await button.click();
		await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).not.toBe('');
		return await page.evaluate(() => navigator.clipboard.readText());
	};
	const color = (status: Locator) =>
		status.locator('[data-response-status]').evaluate((e) => getComputedStyle(e).color);
	const main = page.locator('.stogas-api-operation-main');
	expect(await color(main.getByRole('tab', { name: '200', exact: true }))).not.toBe(
		await color(main.getByRole('tab', { name: '402', exact: true }))
	);
	// The title bars hold the copy buttons, first of the request and then of the response.
	const examples = page.locator('.stogas-api-operation-examples');
	const copies = examples.getByRole('button', { name: /^Cop(?:y|ied) Text$/ });
	await expect(copies).toHaveCount(2);
	expect(await copiedText(copies.first())).toContain(`${LOCAL_API}/v1/chat/completions`);
	expect(JSON.parse(await copiedText(copies.last()))).toHaveProperty('choices');
	const status = examples.getByRole('combobox', { name: 'Response status' });
	await status.click();
	const error = page.getByRole('option', { name: '402', exact: true });
	expect(await color(page.getByRole('option', { name: '200', exact: true }))).not.toBe(
		await color(error)
	);
	await error.click();
	await expect(status).toHaveText('402');
	await expect(examples).toContainText('insufficient_balance');
	expect(await copiedText(copies.last())).toContain('insufficient_balance');

	// Without a title bar, the copy button stays in the scrollport of the code.
	await openPlayground(page);
	const dialog = page.getByRole('dialog');
	// Short examples must not reserve space for a scrollbar that is not there.
	await dialog.getByRole('tab', { name: '402', exact: true }).click();
	const shortExample = dialog.getByRole('tabpanel', { name: '402', exact: true });
	const shortCopy = shortExample.getByRole('button', { name: 'Copy Text', exact: true });
	await expect(async () => {
		const viewport = await shortExample.locator('.fd-scroll-container').evaluate((element) => ({
			right: element.getBoundingClientRect().left + element.clientWidth,
			scrolls: element.scrollHeight > element.clientHeight
		}));
		expect(viewport.scrolls).toBe(false);
		const button = await shortCopy.boundingBox();
		expect(button).not.toBeNull();
		expect(viewport.right - button!.x - button!.width).toBeCloseTo(8, 0);
	}).toPass({ timeout: 5000 });
	await page.addStyleTag({
		content:
			'.fd-scroll-container { scrollbar-gutter: stable; } .fd-scroll-container::-webkit-scrollbar { width: 24px; height: 24px; }'
	});
	for (const width of [1440, 320]) {
		await page.setViewportSize({ width, height: 1000 });
		// Narrow playgrounds show the request and the response one at a time.
		if (width === 320) await dialog.getByRole('tab', { name: 'Response', exact: true }).click();
		await dialog.getByRole('tab', { name: '200', exact: true }).click();
		const panel = dialog.getByRole('tabpanel', { name: '200', exact: true });
		const copy = panel.getByRole('button', { name: /^Cop(?:y|ied) Text$/ });
		const viewport = panel.locator('.fd-scroll-container');
		await expect(async () => {
			await expect(copy).toBeVisible();
			const bounds = await viewport.evaluate((element) => ({
				right: element.getBoundingClientRect().left + element.clientWidth,
				gutter: element.getBoundingClientRect().width - element.clientWidth,
				scrolls: element.scrollHeight > element.clientHeight
			}));
			expect(bounds.gutter).toBeGreaterThan(0);
			expect(bounds.scrolls).toBe(true);
			const button = await copy.boundingBox();
			expect(button).not.toBeNull();
			expect(bounds.right - button!.x - button!.width).toBeCloseTo(8, 0);
		}).toPass({ timeout: 5000 });
		await viewport.evaluate((element) => element.scrollTo({ top: 200, left: 100 }));
		const scrolledBounds = await viewport.boundingBox();
		const scrolledButton = await copy.boundingBox();
		expect(scrolledButton!.y).toBeGreaterThanOrEqual(scrolledBounds!.y + 8);
		const contentRight = await viewport.evaluate(
			(element) => element.getBoundingClientRect().left + element.clientWidth
		);
		expect(contentRight - scrolledButton!.x - scrolledButton!.width).toBeCloseTo(8, 0);
		expect(JSON.parse(await copiedText(copy))).toHaveProperty('choices');
	}
});

test("a guide's copy button covers the end of a long command", async ({ page }) => {
	await page.goto('/docs/receipts');
	const block = page.locator('figure').filter({ hasText: '--share proof.json' }).first();
	const [cover, frame] = await block.evaluate((figure) => {
		const button = figure.querySelector('button')!.parentElement!;
		return [button, figure].map((element) => {
			const { backgroundColor, borderRightWidth } = getComputedStyle(element);
			const right = element.getBoundingClientRect().right - parseFloat(borderRightWidth);
			return { color: backgroundColor, right };
		});
	});
	expect(cover!.color).toBe(frame!.color);
	expect(cover!.right).toBeCloseTo(frame!.right, 0);
});

test('single-property schemas omit filtering and nested filters fit narrow cards', async ({
	page
}) => {
	await page.goto('/docs/reference/openai-compatible/createChatCompletion');
	await waitForHydration(page);
	const main = page.locator('.stogas-api-operation-main');
	const status = main.getByRole('tab', { name: '402', exact: true });
	await status.click();
	await expect(status).toHaveAttribute('aria-selected', 'true');
	// The panel that the click replaces stays in the page, inert, until its transition ends.
	const response = main.locator('[role="tabpanel"]:not([inert])');
	await expect(response).toContainText('more credit');
	const filter = response.getByRole('textbox', { name: 'Filter Properties' });
	await expect(filter).toHaveCount(0);
	await response.getByRole('button', { name: 'object', exact: true }).click();
	await expect(response.locator('[aria-current="page"]')).toHaveText('error');
	for (const width of [1440, 320]) {
		await page.setViewportSize({ width, height: 1000 });
		await expect
			.poll(() =>
				filter.evaluate((element) => {
					const bounds = element.getBoundingClientRect();
					const card = element.closest('.rounded-xl')!.getBoundingClientRect();
					return bounds.left >= card.left && bounds.right <= card.right;
				})
			)
			.toBe(true);
	}
	await filter.fill('message');
	await expect(
		response.getByRole('button', { name: 'Copy Link: message', exact: true })
	).toBeVisible();
	await expect(response.getByRole('button', { name: 'Copy Link: code', exact: true })).toHaveCount(
		0
	);
});

test('exported Docs reject cross-origin framing of the live playground', async ({
	page,
	baseURL
}) => {
	const path = '/docs/reference/openai-compatible/createChatCompletion';
	const response = await page.goto(path);
	expect(response?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
	expect(response?.headers()['x-frame-options']).toBe('DENY');
	await expect(page.getByRole('button', { name: 'Try in Playground', exact: true })).toBeVisible();
	const framedUrl = new URL(path, baseURL).href;
	const attacker = createServer((_request, response) => {
		response.setHeader('Content-Type', 'text/html');
		response.end(`<iframe title="Framed playground" src="${framedUrl}"></iframe>`);
	});
	try {
		await new Promise<void>((resolve) => attacker.listen(0, '127.0.0.1', resolve));
		const address = attacker.address();
		if (!address || typeof address === 'string') throw new Error('No frame-test port available');
		const blocked = page.waitForEvent('requestfailed', {
			predicate: (request) => request.url() === framedUrl
		});
		await page.goto(`http://127.0.0.1:${address.port}/`);
		expect((await blocked).failure()?.errorText).toBe('net::ERR_BLOCKED_BY_RESPONSE');
		await expect(
			page.frameLocator('iframe').getByRole('button', { name: 'Try in Playground', exact: true })
		).toHaveCount(0);
	} finally {
		attacker.closeAllConnections();
		await new Promise<void>((resolve, reject) =>
			attacker.close((error) => (error ? reject(error) : resolve()))
		);
	}
});

test('request editor blocks invalid drafts and sends exact nested JSON and decimals', async ({
	page
}) => {
	const requests: unknown[] = [];
	await page.route(`${LOCAL_API}/v1/chat/completions`, async (route) => {
		requests.push(route.request().postDataJSON());
		await route.fulfill({ contentType: 'application/json', body: '{"id":"test-response"}' });
	});
	await page.goto('/docs/reference/openai-compatible/createChatCompletion');
	await waitForHydration(page);
	await openPlayground(page);
	const editor = page.getByRole('dialog').getByRole('textbox', { name: 'Request JSON' });
	await expect(editor).toBeVisible();
	const body = {
		model: 'openai/gpt-5-mini',
		messages: [{ role: 'user', content: 'Hello' }],
		temperature: 0.123,
		metadata: { example: 'nested JSON' }
	};
	await editor.fill(JSON.stringify(body, null, 2));
	await editor.fill('{"model":');
	await page.getByRole('button', { name: 'Send', exact: true }).click();
	await expect(editor).toBeFocused();
	await expect(editor).toHaveAttribute('aria-invalid', 'true');
	expect(requests).toEqual([]);
	await editor.fill('[]');
	await expect(page.getByRole('status')).toContainText('Enter a JSON object');
	await editor.fill(JSON.stringify(body, null, 2));
	await page.getByRole('button', { name: 'Send', exact: true }).click();
	await expect.poll(() => requests).toEqual([body]);
	await expect(editor).toHaveValue(JSON.stringify(body, null, 2));
});

test.describe('touch accessibility', () => {
	test.use({ hasTouch: true });
	test('narrow layouts, reduced motion, and forced colors keep content reachable', async ({
		page
	}) => {
		await page.setViewportSize({ width: 320, height: 800 });
		await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
		for (const path of [
			'/docs',
			'/docs/policies/routing-fields',
			'/docs/reference/openai-compatible/createChatCompletion'
		]) {
			await page.goto(path);
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
			).toBe(true);
		}
		await waitForHydration(page);
		await openPlayground(page);
		await expect(page.getByRole('textbox', { name: 'Request JSON' })).toHaveCSS(
			'font-size',
			'16px'
		);
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await page.keyboard.press('Control+k');
		await expect(page.getByRole('combobox', { name: 'Search documentation' })).toBeFocused();
		await expect(page.getByRole('combobox', { name: 'Search documentation' })).toHaveCSS(
			'font-size',
			'16px'
		);
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);
	});
});

test('the logo cycles its colors in both themes and rests where the reader asks for it', async ({
	page
}) => {
	for (const theme of ['dark', 'light']) {
		await page.goto('/docs');
		await page.evaluate((theme) => localStorage.setItem('theme', theme), theme);
		await page.reload();
		await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`));
		const logo = page.getByText('stogas', { exact: true }).filter({ visible: true }).first();
		const hue = () =>
			logo.evaluate((element) => getComputedStyle(element).getPropertyValue('--holographic-hue'));
		// Set before the first paint, so a page load continues the cycle and does not start it again.
		await expect(page.locator('html')).toHaveAttribute('style', /--holographic-clock:\s*[\d.]+deg/);
		await expect(logo).toHaveCSS('background-image', /^linear-gradient/);
		const initial = await hue();
		await expect.poll(hue).not.toBe(initial);

		await page.emulateMedia({ reducedMotion: 'reduce' });
		await expect(logo).toHaveCSS('animation-name', 'none');
		await expect(logo).toHaveCSS('background-image', /^linear-gradient/);
		// The reader's own colors and paper leave gradients out, so the letters need a fill.
		for (const media of [{ forcedColors: 'active' }, { media: 'print' }] as const) {
			await page.emulateMedia(media);
			await expect(logo).toHaveCSS('background-image', 'none');
			await expect(logo).not.toHaveCSS('-webkit-text-fill-color', 'rgba(0, 0, 0, 0)');
			await page.emulateMedia({ forcedColors: null, media: null });
		}
		await page.emulateMedia({ reducedMotion: null });
	}
});

// Forced colors drop fills and shadows, so whatever only they drew needs an edge of its own.
test('forced colors keep an edge on filled controls and mark the current page', async ({
	page
}) => {
	await page.emulateMedia({ forcedColors: 'active' });
	await page.goto('/docs');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	const edge = (locator: Locator, pseudo: string | null = null) =>
		locator.evaluate((element, pseudo) => {
			const style = getComputedStyle(element, pseudo);
			return {
				border: `${style.borderTopWidth} ${style.borderTopStyle}`,
				outline: `${style.outlineWidth} ${style.outlineStyle}`
			};
		}, pseudo);
	const current = page.locator('#nd-sidebar a[aria-current="page"]').first();
	expect((await edge(current)).outline).toBe('1px solid');
	const copy = page.getByRole('button', { name: 'Copy Markdown' });
	expect((await edge(copy)).border).toBe('1px solid');
	expect((await edge(page.locator('.fd-step').first(), '::before')).border).toBe('1px solid');
	// A heading's own link is no card, so it takes no box.
	expect((await edge(page.locator('h2 > a[data-card]').first())).border).toMatch(/^0px/);
	// The outline's bar marks the sections in view, so their links take no box.
	const outline = page.locator('#nd-toc');
	expect((await edge(outline.locator('a[data-active="true"]').first())).outline).toMatch(/none$/);
	const strokes = await outline.evaluate((element) => {
		const probe = document.body.appendChild(document.createElement('span'));
		probe.style.color = 'Highlight';
		const highlight = getComputedStyle(probe).color;
		probe.remove();
		return {
			bar: getComputedStyle(element.querySelector('path.stroke-fd-primary')!).stroke,
			highlight
		};
	});
	expect(strokes.bar).toBe(strokes.highlight);
	// Both sidebar toggles share Fumadocs' button classes, so one stands for both.
	const toggle = page.getByRole('button', { name: 'Toggle Sidebar' }).first();
	await toggle.focus();
	expect(await toggle.evaluate((element) => element.matches(':focus-visible'))).toBe(true);
	expect((await edge(toggle)).outline).toBe('2px solid');
});

test('keeps English routes and search when the browser prefers another language', async ({
	browser
}) => {
	const context = await browser.newContext({ locale: 'fr-FR' });
	try {
		const page = await context.newPage();
		await page.goto('/docs');
		await expect(page).toHaveURL(/\/docs$/);
		await expect(page.locator('html')).toHaveAttribute('lang', 'en');
		await expect(page.getByRole('link', { name: 'Skip to content' })).toHaveCount(1);
		await expect(page.getByRole('button', { name: /language/i })).toHaveCount(0);
		await (await openSearch(page)).fill('billing');
		await expect(
			page
				.getByRole('dialog')
				.getByRole('option', { name: /billing/i })
				.first()
		).toBeVisible();
	} finally {
		await context.close();
	}
});

test('SDK folder opens its overview and lists the language guides', async ({ page }) => {
	await page.goto('/docs');
	const sidebar = page.locator('#nd-sidebar');
	await sidebar.getByRole('link', { name: 'SDKs', exact: true }).click();
	await expect(page).toHaveURL(/\/docs\/sdk-overview$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('SDKs');
	await sidebar.getByRole('link', { name: 'JavaScript and TypeScript', exact: true }).click();
	await expect(page).toHaveURL(/\/docs\/javascript$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('JavaScript and TypeScript');
});

// Fumadocs sets each of these rows in a place of its own, so an upgrade can move one of them.
test('the rows of the sidebar stand on one grid', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	for (const path of ['/docs', '/docs/reference']) {
		await page.goto(path);
		const rows = await page.locator('#nd-sidebar').evaluate((sidebar) => {
			const left = (node: Node) => {
				const range = document.createRange();
				range.selectNodeContents(node);
				return range.getBoundingClientRect().left;
			};
			const text = (row: Element) => {
				const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
				while (walker.nextNode())
					if (walker.currentNode.nodeValue?.trim()) return walker.currentNode;
				throw new Error('The row has no text.');
			};
			const header = sidebar.firstElementChild!;
			const footer = sidebar.lastElementChild!;
			const fields = [...header.querySelectorAll(':scope > button')];
			const links = [...sidebar.querySelectorAll('a[href^="/docs"]')].filter(
				// The links inside a folder stand further in.
				(link) => link.querySelector('svg') && !link.closest('[data-closed], [data-open]')
			);
			const footerLinks = [...footer.querySelectorAll('a:not([aria-label])')];
			const labelled = [...fields, ...links, ...footerLinks];
			return {
				icons: [...labelled, footer.querySelector('a[aria-label]')!].map(
					(row) => row.querySelector('svg')!.getBoundingClientRect().left
				),
				names: [header.querySelector('a')!, sidebar.querySelector('p.mb-1, p:not(button p)')!].map(
					(row) => left(text(row))
				),
				labels: labelled.map((row) => left(text(row))),
				heights: labelled.map((row) => row.getBoundingClientRect().height)
			};
		});
		expect(rows.labels.length, path).toBeGreaterThan(3);
		const spread = (values: number[]) => Math.max(...values) - Math.min(...values);
		expect(spread([...rows.icons, ...rows.names]), `${path}: icons`).toBeLessThanOrEqual(1.5);
		expect(spread(rows.labels), `${path}: labels`).toBeLessThanOrEqual(1.5);
		expect(spread(rows.heights), `${path}: heights`).toBeLessThanOrEqual(0.5);
	}
});

test('sidebar shows a draggable scrollbar only when its links overflow', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 700 });
	const sidebar = page.locator('#nd-sidebar');
	const scrollbar = sidebar.locator('[data-id$="-scrollbar"]');
	const thumb = scrollbar.locator('> *');
	const active = sidebar.locator('a[data-active="true"]');
	// Links end where the search field ends, with or without the scrollbar.
	const linkOverhang = async () => {
		const search = await sidebar.getByRole('button', { name: /^Search/ }).boundingBox();
		const link = await active.boundingBox();
		return Math.abs(search!.x + search!.width - (link!.x + link!.width));
	};
	await page.goto('/docs/policies');
	// It shows without the pointer over the sidebar.
	await page.mouse.move(720, 350);
	await expect(scrollbar).toHaveCSS('opacity', '1');
	await expect(active).toBeInViewport();
	expect(await linkOverhang()).toBeLessThanOrEqual(1);
	const start = (await thumb.boundingBox())!;
	const x = start.x + start.width / 2;
	await page.mouse.move(x, start.y + start.height / 2);
	await page.mouse.down();
	await page.mouse.move(x, start.y + start.height / 2 + 150, { steps: 8 });
	await page.mouse.up();
	await expect(active).not.toBeInViewport();
	expect((await thumb.boundingBox())!.y).toBeGreaterThan(start.y + 50);
	// A window that fits every link needs no scrollbar.
	await page.setViewportSize({ width: 1440, height: 6000 });
	await expect(scrollbar).toHaveCount(0);
	expect(await linkOverhang()).toBeLessThanOrEqual(1);
});
