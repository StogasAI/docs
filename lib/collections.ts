import { defineDocs } from 'fumadocs-mdx/macro';
import type { LLMsOptions } from 'fumadocs-core/mdx-plugins/remark-llms';

// Runtime output would keep each component as JSX and drop what `source.config.ts` writes in its
// place.
const markdownOptions: LLMsOptions = {
	output: 'string',
	headingIds: false,
	filterElement: (node) =>
		(node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') &&
		['Cards', 'Steps', 'Step', 'Callout'].includes(node.name ?? '')
			? 'children-only'
			: true
};

export const docs = defineDocs({
	dir: 'content/docs',
	docs: { async: false, postprocess: { includeProcessedMarkdown: markdownOptions } }
});

export const reference = defineDocs({
	dir: 'content/reference',
	docs: { async: false, postprocess: { includeProcessedMarkdown: markdownOptions } }
});
