import { dereference, type Schema, validate } from '@cfworker/json-schema';
import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Json = { [key: string]: Json };

const content = join(__dirname, '../content');
const reference = readFileSync(join(content, 'openapi/stogas.json'), 'utf8');
const api: Json = JSON.parse(reference);
// Without its examples, because the validator takes an `id` in one for the name of a schema.
const schemas: Json = JSON.parse(reference, (key, value) =>
	/^examples?$/.test(key) ? undefined : value
);
const known = dereference(schemas as Schema);

const problems = (value: unknown, schema: Schema) =>
	validate(value as Parameters<typeof validate>[0], schema, '2020-12', known, false).errors.map(
		({ error, instanceLocation }) => `${instanceLocation} ${error}`
	);

/** Each example in the reference, with the schema of what it shows. */
function* referenceExamples(
	at: Json,
	schema: Json,
	path = '#'
): Generator<[string, unknown, Schema]> {
	if (typeof at !== 'object' || at === null) return;
	if ('example' in at) yield [path, at.example, schema.schema ?? schema];
	if (Array.isArray(at.examples)) for (const value of at.examples) yield [path, value, schema];
	else if (at.schema)
		for (const [name, example] of Object.entries<Json>(at.examples ?? {}))
			yield [`${path}/${name}`, example.value, schema.schema];
	for (const [key, value] of Object.entries(at))
		if (!/^examples?$/.test(key)) yield* referenceExamples(value, schema[key], `${path}/${key}`);
}

test('every example in the API reference has the shape that it illustrates', () => {
	const examples = [...referenceExamples(api, schemas)];
	expect(examples.length).toBeGreaterThan(30);
	for (const [path, value, schema] of examples) expect(problems(value, schema), path).toEqual([]);
});

/** The value of a JSON example, with a key for each placeholder, or nothing for a shortened one. */
function readExample(code: string): Json | undefined {
	const json = code
		.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (token) =>
			token.startsWith('"') ? token.replace(/^"YOUR_\w+"$/, `"${'A'.repeat(43)}"`) : ''
		)
		.trim();
	try {
		// An excerpt can be one member of a request, such as its `input`.
		return JSON.parse(json.startsWith('"') ? `{${json}}` : json);
	} catch (error) {
		if (/\.\.\.|…/.test(json)) return undefined;
		throw new Error(`Unreadable example:\n${code}`, { cause: error });
	}
}

const requestSchemas: Record<string, Schema> = {
	'Chat Completions': schemas.components.schemas.ChatCompletionRequest,
	Messages: schemas.components.schemas.MessagesRequest,
	Responses: schemas.components.schemas.ResponsesRequest
};

test('every request on a page is one that the API reference allows', () => {
	let requests = 0;
	for (const name of readdirSync(join(content, 'docs'), { recursive: true, encoding: 'utf8' })) {
		if (!name.endsWith('.mdx')) continue;
		const page = readFileSync(join(content, 'docs', name), 'utf8');
		for (const [, , title = '', code = ''] of page.matchAll(
			/^([ \t]*)```jsonc?([^\n]*)\n([\s\S]*?)\n\1```/gm
		)) {
			const value = readExample(code);
			if (!value) continue;
			const named = /="(Chat Completions|Responses|Messages)\b(?! usage)/.exec(title)?.[1];
			const input = 'input' in value && ('model' in value || Array.isArray(value.input));
			if (!named && !input && !('messages' in value)) continue;
			// An excerpt can be a message or an input item too, and leaves the rest out.
			const format = named ?? (input ? 'Responses' : 'Chat Completions');
			const request = {
				model: 'provider:anthropic',
				...(format === 'Messages' && { max_tokens: 1024 }),
				...(format === 'Responses'
					? { input: 'Hello' }
					: { messages: [{ role: 'user', content: 'Hello' }] }),
				...('role' in value ? { messages: [value] } : 'type' in value ? { input: [value] } : value)
			};
			requests++;
			expect(problems(request, requestSchemas[format]!), `${name}:${title}\n${code}`).toEqual([]);
		}
	}
	expect(requests).toBeGreaterThan(60);
});
