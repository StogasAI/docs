import { getMessage } from './lib/i18n';
import { messages } from './lib/messages';
import { defineConfig } from 'fumadocs-mdx/config';
import { rehypeCodeFromHighlighter } from 'fumadocs-core/mdx-plugins/rehype-code.core';
import { routingFieldsMarkdown, type RoutingFieldGroup } from './lib/routing-fields';
import { contentHighlighter } from './lib/content-highlight';
import { replaceSource } from 'fumadocs-core/mdx-plugins/stringifier';
import { policySectionMarkdown, type PolicySection } from './lib/policy-reference';

type MarkdownFile = Parameters<typeof replaceSource>[0];
type MarkdownNode = Parameters<typeof replaceSource>[1];

/** Writes the Markdown export of components whose rendered content is not in the authored source. */
function remarkComponentMarkdown() {
	return (tree: MarkdownNode, file: MarkdownFile) => {
		const visit = (node: MarkdownNode) => {
			if ('children' in node) node.children.forEach(visit);
			if (node.type !== 'mdxJsxFlowElement' && node.type !== 'mdxJsxTextElement') return;
			const attributes = Object.fromEntries(
				node.attributes.flatMap((attribute) =>
					attribute.type === 'mdxJsxAttribute' && typeof attribute.value === 'string'
						? [[attribute.name, attribute.value]]
						: []
				)
			);
			if (node.name === 'RoutingFields' && attributes.group)
				replaceSource(file, node, routingFieldsMarkdown(attributes.group as RoutingFieldGroup));
			if (node.name === 'PolicySettings' && attributes.section)
				replaceSource(file, node, policySectionMarkdown(attributes.section as PolicySection));
			// A card becomes one list item, so the cards of a group form a Markdown list of links.
			if (node.name === 'Card') {
				const title = attributes.title ?? getMessage(messages.learnMore);
				const link = attributes.href
					? `[${title}](${new URL(attributes.href, 'https://stogas.ai')})`
					: title;
				replaceSource(file, node, (s) => {
					const description = [attributes.description, s.inner(node)]
						.filter(Boolean)
						.join(' ')
						.replace(/\s+/g, ' ')
						.trim();
					return `- ${link}${description ? `: ${description}` : ''}`;
				});
			}
		};
		visit(tree);
	};
}

export default defineConfig({
	mdxOptions: {
		remarkPlugins: [remarkComponentMarkdown],
		rehypeCodeOptions: false,
		rehypePlugins: (plugins) => [
			() =>
				rehypeCodeFromHighlighter(({ transformers }) =>
					contentHighlighter.override({ transformers })
				),
			...plugins
		]
	}
});
