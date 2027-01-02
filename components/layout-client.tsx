'use client';

import { useTranslations } from '@fuma-translate/react';
import { messages } from '@/lib/messages';

import { DocsLayout, type DocsLayoutProps } from 'fumadocs-ui/layouts/docs';
import type { Root } from 'fumadocs-core/page-tree';
import { LayoutDashboard, Home } from 'lucide-react';
import type { ReactNode } from 'react';
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { ThemeSwitch } from 'fumadocs-ui/layouts/shared/slots/theme-switch';
import { StogasLink } from './stogas-link';

// Inline GitHub mark SVG (brand icon, not in lucide-react)
function GithubIcon({ className }: { className?: string }) {
	return (
		<svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
		</svg>
	);
}

interface LayoutClientProps {
	children: ReactNode;
	tree: Root;
	baseOptions: BaseLayoutProps;
}

// A section's icon stands in its title, in the size of every other icon, so its name starts where the
// links' names do.
const sectionTabs: DocsLayoutProps['tabs'] = {
	transform: ({ icon, title, ...tab }) => ({
		...tab,
		title: (
			<span className="flex items-center gap-2 [&_svg]:size-4">
				{icon}
				{title}
			</span>
		)
	})
};

const footerLinkClass =
	'text-fd-muted-foreground hover:bg-fd-accent/50 hover:text-fd-accent-foreground/80 flex items-center gap-2 rounded-lg p-2 text-sm transition-colors';

export default function LayoutClient({ children, tree, baseOptions }: LayoutClientProps) {
	const t = useTranslations();
	return (
		<DocsLayout
			tree={tree}
			slots={{
				themeSwitch: false,
				languageSelect: false
			}}
			{...baseOptions}
			tabs={sectionTabs}
			sidebar={{
				defaultOpenLevel: 1,
				footer: (
					<div className="flex flex-col gap-0.5">
						<StogasLink href="https://stogas.ai/" className={footerLinkClass}>
							<Home aria-hidden="true" className="size-4 shrink-0" />
							{t(messages.landing)}
						</StogasLink>
						<StogasLink href="https://app.stogas.ai/" className={footerLinkClass}>
							<LayoutDashboard aria-hidden="true" className="size-4 shrink-0" />
							{t(messages.dashboard)}
						</StogasLink>
						{/* Fumadocs draws its own row of these above the footer, and ours ends it. */}
						<div className="bg-fd-secondary/50 text-fd-muted-foreground mt-1.5 flex h-9 items-center rounded-lg border">
							<a
								href="https://github.com/StogasAI/docs"
								target="_blank"
								rel="noreferrer noopener"
								aria-label={t(messages.githubDocumentation)}
								className="hover:text-fd-accent-foreground hover:bg-fd-accent inline-flex size-7.5 items-center justify-center rounded-md transition-colors"
							>
								<GithubIcon className="size-4" />
							</a>
							<ThemeSwitch className="ms-auto rounded-none border-y-0 border-e-0 px-1 py-0 *:rounded-md" />
						</div>
					</div>
				)
			}}
		>
			{children}
		</DocsLayout>
	);
}
