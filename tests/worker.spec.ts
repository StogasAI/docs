import { expect, test } from '@playwright/test';
import worker from '../worker';

const NETWORK = { country: 'DE', asn: 3320, asOrganization: 'Deutsche Telekom AG' };
const FROM_A_LINK = {
	'sec-fetch-dest': 'document',
	'sec-fetch-mode': 'navigate',
	'sec-fetch-site': 'cross-site',
	referer: 'https://www.example.com/'
};

type Env = Parameters<typeof worker.fetch>[1];
type Report = Parameters<NonNullable<Env['VISITS']>['count']>;

/**
 * Asks the Worker for a page of `status` and `contentType`, with a `VISITS` whose first `failures`
 * calls fail, or none for a deployment that counts nothing.
 */
async function ask(
	path: string,
	{
		headers = FROM_A_LINK,
		method = 'GET',
		status = 200,
		contentType = 'text/html; charset=utf-8',
		counts = true,
		failures = 0
	}: {
		headers?: Record<string, string>;
		method?: string;
		status?: number;
		contentType?: string;
		counts?: boolean;
		failures?: number;
	} = {}
) {
	const reports: Report[] = [];
	const after: Promise<unknown>[] = [];
	let calls = 0;
	const request = Object.assign(
		new Request(`https://docs.example.com${path}`, { headers, method }),
		// Cloudflare tells more of a visitor than the count needs.
		{ cf: { ...NETWORK, city: 'Berlin', latitude: '52.52', tlsVersion: 'TLSv1.3' } }
	);
	const response = await worker.fetch(
		request,
		{
			ASSETS: {
				fetch: async ({ url }) =>
					new Response(status === 304 || method === 'HEAD' ? null : 'page', {
						headers: {
							'cache-control': 'public, max-age=0, must-revalidate',
							'content-type': contentType
						},
						status: new URL(url).pathname === '/404' ? 200 : status
					})
			},
			...(counts && {
				VISITS: {
					count: async (...report: Report) => {
						if (calls++ < failures) throw new Error('The other Worker is being replaced');
						reports.push(report);
					}
				}
			})
		},
		{ waitUntil: (promise) => void after.push(promise) }
	);
	const reported = reports.length;
	await Promise.all(after);
	return { response, reports, reported, calls };
}

test.describe('the files of other builds', () => {
	const script = '/_next/static/chunks/former-4f2a.js';
	const serve = (path: string, method = 'GET', bound = true) => {
		const keys: string[] = [];
		const assets: string[] = [];
		const answer = worker.fetch(
			new Request(`https://docs.example.com${path}`, { headers: FROM_A_LINK, method }),
			{
				ASSETS: {
					fetch: async ({ url }) => {
						assets.push(url);
						return new Response('page');
					}
				},
				...(bound && {
					PAGE_FILES: {
						get: async (key: string) => {
							keys.push(key);
							if (!key.startsWith(`docs${script.slice(0, -2)}`)) return null;
							const httpMetadata = key.endsWith('.js') ? { contentType: 'text/javascript' } : {};
							return { body: new Blob(['former']).stream(), httpMetadata };
						}
					}
				})
			},
			{ waitUntil: () => {} }
		);
		return answer.then((response) => ({ response, keys, assets }));
	};

	test('an open page gets the files of its own build', async () => {
		const { response, keys, assets } = await serve(`${script}?dpl=1`);
		expect(response.status).toBe(200);
		expect(await response.text()).toBe('former');
		expect(response.headers.get('content-type')).toBe('text/javascript');
		expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
		expect(keys).toEqual([`docs${script}`]);
		// The static assets had no such file, or this code would not have run.
		expect(assets).toEqual([]);
		expect((await serve(script, 'HEAD')).response.status).toBe(200);
		// A file whose type nobody recorded never runs as a script.
		const untyped = await serve(script.replace(/js$/, 'xyz'));
		expect(untyped.response.headers.get('content-type')).toBe('application/octet-stream');
	});

	test('a file that no build has is missing, and no cache keeps that', async () => {
		for (const missing of [
			await serve('/_next/static/chunks/unknown.js'),
			await serve(script, 'GET', false),
			await serve(script, 'POST')
		]) {
			expect(missing.response.status).toBe(404);
			expect(missing.response.headers.get('cache-control')).toBe('no-store');
			expect(await missing.response.text()).toBe('');
		}
		expect((await serve(script, 'POST')).keys).toEqual([]);
	});

	test('the static assets pass on only what they do not have', async ({ page, request }) => {
		const missing = await request.get('/_next/static/chunks/unknown.js');
		expect(missing.status()).toBe(404);
		expect(missing.headers()['cache-control']).toBe('no-store');
		// Every other missing address shows the site's page for it, also to a browser that holds one.
		for (const path of ['/docs/unknown', '/og/docs/unknown.png', '/schemas/unknown.json']) {
			const answer = await request.get(path, { headers: { 'if-none-match': '*' } });
			expect(answer.status(), path).toBe(404);
			expect(answer.headers()['content-type']).toContain('text/html');
			expect(answer.headers()['cache-control']).toBe('public, max-age=0, must-revalidate');
			expect(await answer.text()).toContain('This page could not be found.');
		}
		await page.goto('/docs');
		const own = await page.locator('script[src^="/_next/static/"]').first().getAttribute('src');
		const file = await request.get(own!);
		expect(file.status()).toBe(200);
		expect(file.headers()['cache-control']).toContain('immutable');
	});
});

test.describe('the Worker in front of the pages', () => {
	test('reports each request and its answer once the page is on its way', async () => {
		for (const [path, status, contentType] of [
			['/docs/quickstart?ref=github', 200, 'text/html; charset=utf-8'],
			['/docs/quickstart', 304, 'text/html; charset=utf-8'],
			['/docs/quickstart.md', 200, 'text/markdown; charset=utf-8'],
			['/llms.txt', 200, 'text/plain; charset=utf-8'],
			['/docs/quikstart', 404, 'text/html; charset=utf-8']
		] as const) {
			const { response, reports } = await ask(path, { status, contentType });
			expect(response.status).toBe(status);
			expect(reports).toHaveLength(1);
			const [[request, page, network]] = reports as [Report];
			expect(request.url).toBe(`https://docs.example.com${path}`);
			expect(request.headers.get('referer')).toBe(FROM_A_LINK.referer);
			expect(page).toEqual({ status, contentType });
			// Only what the count needs of the visitor's network, never their city.
			expect(network).toEqual(NETWORK);
		}
	});

	test('reports no other method and nothing where no count is bound', async () => {
		expect((await ask('/docs', { method: 'HEAD' })).calls).toBe(0);
		const uncounted = await ask('/docs', { counts: false });
		expect(uncounted.response.status).toBe(200);
		expect(await uncounted.response.text()).toBe('page');
	});

	test('reports again after a failure, and a report that keeps failing costs the reader nothing', async () => {
		const logged: unknown[] = [];
		const { error } = console;
		console.error = (...line: unknown[]) => void logged.push(...line);
		try {
			const passing = await ask('/docs', { failures: 2 });
			expect(passing).toMatchObject({ calls: 3, reported: 0 });
			expect(passing.reports).toHaveLength(1);
			expect(logged).toEqual([]);
			const lost = await ask('/docs', { failures: 10 });
			expect(lost.response.status).toBe(200);
			expect(await lost.response.text()).toBe('page');
			expect(lost.calls).toBe(3);
			// One line, without the address that the reader opened.
			expect(logged).toEqual([{ message: 'visit_unsent', event: 'visit_unsent', name: 'Error' }]);
		} finally {
			console.error = error;
		}
	});

	test('a page that is loaded ahead of time is reported when its reader opens it', async () => {
		const ahead = { ...FROM_A_LINK, 'sec-purpose': 'prefetch;anonymous-client-ip' };
		const whenShown = `"/_visit?${new URLSearchParams({
			page: '/docs?ref=a%3Eb,c%22',
			from: FROM_A_LINK.referer
		})}"`;
		for (const headers of [
			ahead,
			// The address bar, while its user types.
			{ ...ahead, 'sec-purpose': 'prefetch;prerender', 'sec-fetch-site': 'none' },
			{ ...FROM_A_LINK, purpose: 'prefetch' }
		]) {
			const { response, calls } = await ask('/docs?ref=a>b,c"', { headers });
			expect(response.status).toBe(200);
			expect(await response.text()).toBe('page');
			expect(response.headers.get('speculation-rules')).toBe(whenShown);
			// The browser may keep the page, but not a header that would count each reload.
			expect(response.headers.get('cache-control')).toBe(
				'public, max-age=0, must-revalidate, no-cache="speculation-rules"'
			);
			expect(calls).toBe(0);
		}
		// Not a page that the site itself loads ahead, one that is opened now, or where nothing counts.
		for (const options of [
			{ headers: { ...ahead, 'sec-fetch-site': 'same-origin' } },
			{ headers: FROM_A_LINK },
			{ headers: ahead, counts: false }
		]) {
			const { response } = await ask('/docs', options);
			expect(response.status).toBe(200);
			expect(response.headers.get('speculation-rules')).toBeNull();
			expect(response.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
		}
	});
});
