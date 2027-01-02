'use client';

import type { ComponentProps } from 'react';

export function StogasLogo(props: ComponentProps<'a'>) {
	// The landing page is served outside the docs app, so use full-page navigation.
	return (
		<a {...props}>
			{/* Dark letters on a light ground look thinner than light letters on a dark one, so the
			    light theme draws the name heavier and both read as one weight. */}
			<span className="holographic-accent-text text-xl font-[660] tracking-tight select-none dark:font-semibold">
				stogas
			</span>
		</a>
	);
}
