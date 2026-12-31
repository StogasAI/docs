import { expect, test } from '@playwright/test';
import { generateSchemaUI } from '@fumadocs/json-schema/react';
import type { JsonSchema } from '@fumadocs/json-schema';
import { schemaTransform } from '../lib/schema-tags';

function render(root: JsonSchema) {
	const generated = generateSchemaUI({
		root,
		renderMarkdown: (text) => text,
		renderCodeblock: ({ code }) => code,
		transform: schemaTransform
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

test('a schema without a type reads as any value', () => {
	expect(render({ description: 'The input of the call.' })).toMatchObject({ aliasName: 'any' });
	expect(render({ type: 'string' })).toMatchObject({ aliasName: 'string' });
});

test('the forms of a choice are told apart by the field or the values that only they have', () => {
	const form = (properties: Record<string, JsonSchema>, required = Object.keys(properties)) =>
		({ type: 'object', properties, required }) satisfies JsonSchema;
	const names = (root: JsonSchema) => {
		const choice = render(root);
		return choice.type === 'or' ? choice.items.map(({ name }) => name) : undefined;
	};
	const name = { type: 'string' } as const;
	const key = form({ kind: { const: 'key' }, name, provider: { enum: ['a', 'b'] } });
	const app = form({ kind: { const: 'key' }, name, provider: { const: 'c' } });
	const sealed = form({ kind: { const: 'sealed' }, name });

	expect(names({ oneOf: [key, sealed] })).toEqual(['kind: "key"', 'kind: "sealed"']);
	expect(names({ oneOf: [key, app] })).toEqual(['provider: "a" | "b"', 'provider: "c"']);
	const many = form({ kind: { const: 'key' }, provider: { enum: ['a', 'b', 'd'] } });
	expect(names({ oneOf: [many, app] })).toEqual(['provider: "a" | …', 'provider: "c"']);
	// A form can be a choice itself, whose forms share the value.
	expect(names({ oneOf: [{ oneOf: [key, app] }, { oneOf: [sealed, sealed] }] })).toEqual([
		'kind: "key"',
		'kind: "sealed"'
	]);
	expect(
		names({ anyOf: [form({ view: { const: true } }), form({ view: { const: false } })] })
	).toEqual(['view: true', 'view: false']);
	// No field has other values in each: what a form requires and the others do not take.
	const plain = { type: 'string' } as const;
	expect(
		names({
			anyOf: [
				form({ apiKey: plain }),
				form({ id: plain, secret: plain, tenant: plain }, ['id', 'tenant'])
			]
		})
	).toEqual(['{ apiKey }', '{ id, tenant }']);
	expect(names({ anyOf: [form({ a: plain }, []), form({ encrypted: plain })] })).toEqual([
		'object',
		'{ encrypted }'
	]);
	// A choice whose forms already read differently stays as it is.
	expect(names({ anyOf: [key, { type: 'null' }] })).toEqual(['object', 'null']);
	expect(names({ anyOf: [{ ...key, title: 'Key' }, sealed] })).toEqual(['Key', 'object']);
	expect(names({ oneOf: [form({ a: plain }), form({ a: plain })] })).toEqual(['object', 'object']);
	// Texts by their format or their values. What a pattern describes has no short name.
	const text = (keywords: JsonSchema) => ({ type: 'string', ...(keywords as object) }) as const;
	expect(names({ anyOf: [text({ format: 'ipv4' }), text({ format: 'ipv6' })] })).toEqual([
		'string<ipv4>',
		'string<ipv6>'
	]);
	expect(
		names({
			anyOf: [text({ enum: ['a', 'b'] }), text({ enum: ['c', 'd', 'e'] }), text({ pattern: '^f' })]
		})
	).toEqual(['"a" | "b"', '"c" | …', 'string']);
	// Each type has names of its own beside another that repeats.
	expect(
		names({ anyOf: [text({ format: 'ipv4' }), key, text({ format: 'ipv6' }), sealed] })
	).toEqual(['string<ipv4>', 'kind: "key"', 'string<ipv6>', 'kind: "sealed"']);
});
