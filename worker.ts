/**
 * Serves the exported site. Only page addresses run this code (`run_worker_first` in
 * `wrangler.toml`), and every other file comes straight from the static assets. A deployment that
 * binds `VISITS` reports each page view to it after the page has gone, and a failure there never
 * reaches the reader.
 */
type Page = { status: number; contentType: string | null };

type Env = {
	ASSETS: { fetch(request: Request): Promise<Response> };
	VISITS?: { count(request: Request, page: Page, country: string | undefined): Promise<void> };
};

export default {
	async fetch(
		request: Request & { cf?: { country?: string } },
		env: Env,
		ctx: { waitUntil(promise: Promise<unknown>): void }
	) {
		const response = await env.ASSETS.fetch(request);
		if (env.VISITS && request.method === 'GET') {
			const page = { status: response.status, contentType: response.headers.get('content-type') };
			ctx.waitUntil(
				env.VISITS.count(request, page, request.cf?.country).catch((error: unknown) =>
					console.error({
						event: 'visit_unsent',
						errorType: error instanceof Error ? error.name : typeof error,
						severity: 'warning'
					})
				)
			);
		}
		return response;
	}
};
