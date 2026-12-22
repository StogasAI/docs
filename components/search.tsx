'use client';

import { useTranslations } from '@fuma-translate/react';
import { messages } from '@/lib/messages';

import { type StaticOptions, useStaticSearch } from 'fumadocs-core/search/client/orama-static';
import { useI18n } from 'fumadocs-ui/contexts/i18n';
import { useLayoutEffect, useRef } from 'react';
import {
	SearchDialog,
	SearchDialogClose,
	SearchDialogContent,
	SearchDialogHeader,
	SearchDialogIcon,
	SearchDialogInput,
	SearchDialogList,
	SearchDialogListItem,
	SearchDialogOverlay,
	type SharedProps
} from 'fumadocs-ui/components/dialog/search';

// A word in the title of a page or a section says what it is about, so it counts more than one in a
// text. Without the weights, "Limits" finds four other pages first.
const weights: Record<string, number> = { page: 4, heading: 2 };
type Hit = [id: unknown, score: number, entry: Record<string, unknown>];
const weigh = ([, score, { type }]: Hit) => score * (weights[String(type)] ?? 1);
const ranking: StaticOptions['search'] = { sortBy: (a: Hit, b: Hit) => weigh(b) - weigh(a) };

export default function DocsSearchDialog(props: SharedProps) {
	const t = useTranslations();
	const search = useStaticSearch({ locale: useI18n().locale, search: ranking });
	const navigating = useRef(false);
	const fallback = useRef<HTMLElement | null>(null);

	// The shortcut also opens the dialog while nothing has focus. Closing it then moves focus to the
	// visible search button, because the document would lose the reader's place.
	useLayoutEffect(() => {
		if (!props.open) return;
		navigating.current = false;
		fallback.current = null;
		if (document.activeElement !== document.body) return;
		const buttons = document.querySelectorAll<HTMLElement>(
			':is([data-search], [data-search-full]):not([inert] *)'
		);
		fallback.current = Array.from(buttons).find((button) => button.checkVisibility()) ?? null;
	}, [props.open]);

	return (
		<SearchDialog
			{...props}
			{...search}
			onSelect={() => {
				navigating.current = true;
			}}
		>
			<SearchDialogOverlay className="backdrop-blur-none" />
			<SearchDialogContent
				aria-modal="true"
				// A chosen result takes the reader to its section, so focus stays out of the way.
				finalFocus={() => !navigating.current && (fallback.current ?? true)}
			>
				<SearchDialogHeader>
					<SearchDialogIcon aria-hidden="true" />
					<SearchDialogInput aria-label={t(messages.searchDocumentation)} />
					<SearchDialogClose />
				</SearchDialogHeader>
				<SearchDialogList
					className="[&>[role=status]]:whitespace-normal"
					Item={(props) => (
						<SearchDialogListItem
							{...props}
							// Excerpts take two lines. The rows of a table have limits of their own.
							className={
								props.item.type === 'text' && !props.table
									? '[&>div:last-child]:line-clamp-2'
									: undefined
							}
						/>
					)}
				/>
			</SearchDialogContent>
		</SearchDialog>
	);
}
