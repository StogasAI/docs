/**
 * Serves the exported site. Only the addresses of pages, their Markdown and the lists for language
 * models run this code (`run_worker_first` in `wrangler.toml`), and every other file comes straight
 * from the static assets. A deployment that binds `VISITS` reports each such request to it after the
 * answer has gone, and a failure there never reaches the reader. The Worker behind `VISITS` answers
 * `/_visit` on the same host (`withVisitWhenShown`).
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
		const response = await env.ASSETS.fetch(request);
		if (!env.VISITS || request.method !== 'GET') return response;
		if (isForeignPrefetch(request)) return withVisitWhenShown(request, response);
		const page = { status: response.status, contentType: response.headers.get('content-type') };
		const { country, asn, asOrganization } = request.cf ?? {};
		ctx.waitUntil(report(env.VISITS, request, page, { country, asn, asOrganization }));
		return response;
	}
};

/**
 * Whether another site, or the address bar while its user types, loads a page ahead of time, as
 * Google's results do with their first two links, for a person who may never open it.
 */
function isForeignPrefetch({ headers }: Request) {
	const purpose = `${headers.get('sec-purpose')} ${headers.get('purpose')}`;
	return /prefetch|prerender/i.test(purpose) && !/^same-/.test(headers.get('sec-fetch-site') ?? '');
}

/**
 * A page that is loaded ahead of time, which counts once its reader opens it. A browser shows such a
 * page without another request, but asks for the speculation rules that a page names, and says then
 * whether the page is still hidden.
 */
function withVisitWhenShown(request: Request, response: Response) {
	const { pathname, search } = new URL(request.url);
	const load = new URLSearchParams({
		page: pathname + search,
		from: request.headers.get('referer') ?? ''
	});
	const ahead = new Response(response.body, response);
	ahead.headers.append('speculation-rules', `"/_visit?${load}"`);
	// A browser that keeps the page leaves the header out, which would count each reload.
	ahead.headers.append('cache-control', 'no-cache="speculation-rules"');
	return ahead;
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
