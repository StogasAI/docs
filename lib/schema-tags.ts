import type { JsonSchema } from '@fumadocs/json-schema';
import type { GenerateSchemaUIOptions } from '@fumadocs/json-schema/react';

type Transform = NonNullable<GenerateSchemaUIOptions['transform']>;
type Form = Exclude<JsonSchema, boolean>;

/** Leaves out the list of a field's values where its type already names the only one, as `"v2"`. */
const withoutRepeatedValue: Transform = (data, { schema }) =>
	typeof schema === 'object' &&
	schema.enum?.length === 1 &&
	data.typeName === JSON.stringify(schema.enum[0])
		? { ...data, infoTags: data.infoTags?.filter(({ id }) => id !== 'enum') }
		: data;

const formsOf = (schema: JsonSchema) =>
	typeof schema === 'object' ? ((schema.oneOf ?? schema.anyOf) as Form[] | undefined) : undefined;

/** The fields of a form, or of the forms inside it. */
const fieldsOf = (form: Form): string[] =>
	formsOf(form)?.flatMap(fieldsOf) ?? Object.keys(form.properties ?? {});

/** The values that a form lists for a field. None when it, or a form inside it, lists none. */
function valuesOf(form: Form, field: string): unknown[] {
	const inside = formsOf(form)?.map((nested) => valuesOf(nested, field));
	if (inside) return inside.some((values) => values.length === 0) ? [] : inside.flat();
	const schema = form.properties?.[field];
	if (typeof schema !== 'object') return [];
	return schema.const === undefined ? (schema.enum ?? []) : [schema.const];
}

/** The values, or the first of many: a long name would push out the path to the form. */
function listed(values: Iterable<unknown>) {
	const names = Array.from(new Set(values), (value) => JSON.stringify(value));
	return names.length > 2 ? `${names[0]} | …` : names.join(' | ');
}

/**
 * Tells a form apart from others of the same type: by its format, as `string<ipv4>`, or its values.
 * An object by the field that has other values in each, as `kind: "stored"`, or else by the fields
 * that it requires and the others do not take, as `{ apiKey }`.
 */
function nameOf(form: Form, alike: Form[]) {
	if (form.format) return `${form.type}<${form.format}>`;
	if (form.enum) return listed(form.enum);
	const tag = alike.flatMap(fieldsOf).find((field) => {
		const values = alike.map((form) => [...new Set(valuesOf(form, field))]);
		const all = values.flat();
		return values.every(({ length }) => length > 0) && new Set(all).size === all.length;
	});
	if (tag) return `${tag}: ${listed(valuesOf(form, tag))}`;
	const others = alike.filter((other) => other !== form).flatMap(fieldsOf);
	const own = form.required?.filter((field: string) => !others.includes(field));
	return own?.length ? `{ ${own.join(', ')} }` : undefined;
}

/** Names the forms of a choice that would all read the same, such as `object | object`. */
const withNamedForms: Transform = (data, { schema }) => {
	const forms = formsOf(schema);
	if (data.type !== 'or' || forms?.length !== data.items.length) return data;
	return {
		...data,
		items: data.items.map((item, index) => {
			const alike = forms.filter((_, other) => data.items[other]!.name === item.name);
			return alike.length > 1 ? { ...item, name: nameOf(forms[index]!, alike) ?? item.name } : item;
		})
	};
};

/** A schema that states no type takes any value. */
const withAnyValue: Transform = (data) =>
	data.typeName === 'unknown' ? { ...data, typeName: 'any', aliasName: 'any' } : data;

export const schemaTransform: Transform = (data, context) =>
	withAnyValue(withNamedForms(withoutRepeatedValue(data, context), context), context);
