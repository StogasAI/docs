import { i18n, getMessage } from '@/lib/i18n';
import { messages } from '@/lib/messages';
import { DocsProvider } from '@/components/docs-provider';
import './global.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
	metadataBase: new URL('https://stogas.ai'),
	title: {
		default: 'Stogas Docs',
		template: '%s · Stogas Docs'
	},
	description: getMessage(messages.description),
	other: { 'is-agentic-site-type': 'content' },
	icons: {
		icon: [
			{ url: '/app-icon.svg', type: 'image/svg+xml' },
			{ url: '/favicon.png', type: 'image/png', sizes: '128x128' }
		],
		apple: [{ url: '/app-icon-192.png', sizes: '192x192', type: 'image/png' }]
	}
};

export default function Layout({ children }: LayoutProps<'/'>) {
	return (
		<html lang={i18n.defaultLanguage} dir="ltr" className="dark" suppressHydrationWarning>
			<head>
				{/* Native light/dark themes must not be recolored while the page loads. */}
				<meta name="darkreader-lock" />
				<meta name="color-scheme" content="dark light only" />
				{/* The wordmark starts from the hue that the clock gives, so a page load continues its
				    40-second cycle and a visit starts at a different hue each time. An inline script
				    sets it before the first paint. */}
				<script
					dangerouslySetInnerHTML={{
						__html:
							"document.documentElement.style.setProperty('--holographic-clock',`${(((Date.now()-performance.now())%40000)/40000)*360}deg`)"
					}}
				/>
			</head>
			<body className="flex min-h-screen flex-col">
				<DocsProvider>{children}</DocsProvider>
			</body>
		</html>
	);
}
