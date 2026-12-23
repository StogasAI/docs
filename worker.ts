/**
 * Serves the exported site. Only the addresses of pages, their Markdown and the lists for language
 * models run this code (`run_worker_first` in `wrangler.toml`), and every other file comes straight
 * from the static assets. A deployment that binds `VISITS` reports each such request to it after the
 * answer has gone, and a failure there never reaches the reader.
 */
type Page = { status: number; contentType: string | null };
/** What Cloudflare knows of where a request came from. */
type Network = { country?: string; asn?: number; asOrganization?: string };
type Visits = { count(request: Request, page: Page, network: Network): Promise<void> };

type Env = {
	ASSETS: { fetch(request: Request): Promise<Response> };
	VISITS?: Visits;
};

const ATTEMPTS = 3;

export default {
	async fetch(
		request: Request & { cf?: Network },
		env: Env,
		ctx: { waitUntil(promise: Promise<unknown>): void }
	) {
		if (env.VISITS && isForeignPrefetch(request)) {
			// No browser shows or keeps this answer: it asks again once the person opens the page.
			return new Response(null, { status: 403, headers: { 'cache-control': 'no-store' } });
		}
		const response = await env.ASSETS.fetch(request);
		if (env.VISITS && request.method === 'GET') {
			const page = { status: response.status, contentType: response.headers.get('content-type') };
			const { country, asn, asOrganization } = request.cf ?? {};
			ctx.waitUntil(report(env.VISITS, request, page, { country, asn, asOrganization }));
		}
		return response;
	}
};

/**
 * Whether another site, or the browser while its user still types, loads a page ahead of time, as
 * Google's results do with their first two links. A browser shows such a page without another
 * request, so nothing would tell a person who came from one who did not.
 */
function isForeignPrefetch({ headers }: Request) {
	const purpose = `${headers.get('sec-purpose')} ${headers.get('purpose')}`;
	return /prefetch|prerender/i.test(purpose) && !/^same-/.test(headers.get('sec-fetch-site') ?? '');
}

/** Reports a request again after a failure, such as while a deployment replaces the other Worker. */
async function report(visits: Visits, request: Request, page: Page, network: Network) {
	for (let attempt = 1; ; attempt++) {
		try {
			return await visits.count(request, page, network);
		} catch (error) {
			if (attempt === ATTEMPTS) {
				return console.error({
					message: 'visit_unsent',
					event: 'visit_unsent',
					name: error instanceof Error ? error.name : typeof error
				});
			}
			await new Promise((resolve) => setTimeout(resolve, attempt * 1_000));
		}
	}
}
