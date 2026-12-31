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
				fetch: async () =>
					new Response(status === 304 || method === 'HEAD' ? null : 'page', {
						headers: {
							'cache-control': 'public, max-age=0, must-revalidate',
							'content-type': contentType
						},
						status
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
