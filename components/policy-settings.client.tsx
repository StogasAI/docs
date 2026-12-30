'use client';

import { Schema } from './api/schema';
import { InlineCode } from './inline-code';
import { schemaTransform } from '@/lib/schema-tags';
import type { JsonSchema } from '@fumadocs/json-schema';

export function PolicySettingsClient({
	root,
	name,
	rootId
}: {
	root: JsonSchema;
	name: string;
	rootId: string;
}) {
	return (
		<Schema
			root={root}
			client={{ rootId, name, as: 'body' }}
			transform={schemaTransform}
			renderMarkdown={(text) => (
				<p>
					<InlineCode>{text}</InlineCode>
				</p>
			)}
			renderCodeblock={({ code }) => (
				<pre>
					<code>{code}</code>
				</pre>
			)}
		/>
	);
}
