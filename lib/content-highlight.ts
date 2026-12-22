import { createShikiHighlighter } from 'fumadocs-core/highlight/shiki';
import { createHighlighter } from 'shiki';
import { codeThemes } from './highlight';
import { queryLanguage } from './query-language';

/** Highlights the code of guides while they build. Shiki reads our grammar of routing expressions. */
export const contentHighlighter = createShikiHighlighter(
	() => createHighlighter({ themes: [], langs: [queryLanguage] }),
	{ themes: codeThemes, defaultColor: false }
);
