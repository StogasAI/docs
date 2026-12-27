import { expect, test } from '@playwright/test';
import { generateSchemaUI } from '@fumadocs/json-schema/react';
import type { JsonSchema } from '@fumadocs/json-schema';
import { withoutRepeatedValue } from '../lib/schema-tags';

function render(root: JsonSchema) {
	const generated = generateSchemaUI({
		root,
		renderMarkdown: (text) => text,
		renderCodeblock: ({ code }) => code,
		transform: withoutRepeatedValue
	});
	return generated.refs[generated.$root];
}

test('a type that names its only value does not list that value again', () => {
	for (const value of [false, 0, '', null, 'v2']) {
		const field = render({ enum: [value] });
		expect(field.aliasName).toBe(JSON.stringify(value));
		expect(field.infoTags).toEqual([]);
	}
	expect(render({ type: 'string', enum: ['a', 'b'], default: 'a' }).infoTags).toMatchObject([
		{ id: 'default', value: '"a"' },
		{ id: 'enum', list: ['"a"', '"b"'] }
	]);
	// A type names no object, so its only value stays in the list.
	expect(render({ enum: [{ a: 1 }] }).infoTags).toMatchObject([{ id: 'enum' }]);
});
