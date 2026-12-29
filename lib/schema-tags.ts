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

/**
 * Tells apart the forms of a choice that would all read `object`: by the field that has other
 * values in each, as `kind: "stored"`, or else by the fields that a form requires and the others
 * do not take, as `{ apiKey }`.
 */
const withNamedForms: Transform = (data, { schema }) => {
	const forms = formsOf(schema);
	if (data.type !== 'or' || forms?.length !== data.items.length) return data;
	const repeats = (name: string) => data.items.filter((item) => item.name === name).length > 1;
	const alike = forms.filter((_, index) => repeats(data.items[index]!.name));
	const tag = alike.flatMap(fieldsOf).find((field) => {
		const values = alike.map((form) => [...new Set(valuesOf(form, field))]);
		const all = values.flat();
		return values.every(({ length }) => length > 0) && new Set(all).size === all.length;
	});
	const nameOf = (form: Form) => {
		if (tag) {
			const values = [...new Set(valuesOf(form, tag))].map((value) => JSON.stringify(value));
			// The field itself lists them all, and a long name would push out the path to the form.
			return `${tag}: ${values.length > 2 ? `${values[0]} | …` : values.join(' | ')}`;
		}
		const others = alike.filter((other) => other !== form).flatMap(fieldsOf);
		const own = form.required?.filter((field: string) => !others.includes(field));
		return own?.length ? `{ ${own.join(', ')} }` : undefined;
	};
	return {
		...data,
		items: data.items.map((item, index) =>
			repeats(item.name) ? { ...item, name: nameOf(forms[index]!) ?? item.name } : item
		)
	};
};

export const schemaTransform: Transform = (data, context) =>
	withNamedForms(withoutRepeatedValue(data, context), context);
