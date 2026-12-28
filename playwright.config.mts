import { defineConfig } from '@playwright/test';
import { randomInt } from 'node:crypto';
import { createServer } from 'node:net';

/**
 * A free port for the server, which opens it a moment later. It lies below the ports that Linux and
 * macOS give to outgoing connections, from 32768 up, because one of those could take it first.
 */
async function freePort(): Promise<number> {
	for (;;) {
		const port = randomInt(16_384, 32_768);
		const free = await new Promise<boolean>((resolve) => {
			const probe = createServer();
			probe.once('error', () => resolve(false));
			probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
		});
		if (free) return port;
	}
}

process.env.DOCS_BROWSER_ORIGIN ??= `http://127.0.0.1:${await freePort()}`;
const origin = process.env.DOCS_BROWSER_ORIGIN;
const port = new URL(origin).port;

export default defineConfig({
	testDir: './tests',
	fullyParallel: true,
	workers: 2,
	use: {
		baseURL: origin,
		browserName: 'chromium',
		viewport: { width: 1440, height: 1000 },
		colorScheme: 'light',
		trace: 'off',
		screenshot: 'off',
		video: 'off'
	},
	webServer: {
		command: `bunx wrangler dev --env local --port ${port} --inspector-port 0`,
		url: `${origin}/docs`,
		timeout: 30_000
	}
});
