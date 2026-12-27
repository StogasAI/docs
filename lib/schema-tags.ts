import type { GenerateSchemaUIOptions } from '@fumadocs/json-schema/react';

/** Leaves out the list of a field's values where its type already names the only one, as `"v2"`. */
export const withoutRepeatedValue: NonNullable<GenerateSchemaUIOptions['transform']> = (
	data,
	{ schema }
) =>
	typeof schema === 'object' &&
	schema.enum?.length === 1 &&
	data.typeName === JSON.stringify(schema.enum[0])
		? { ...data, infoTags: data.infoTags?.filter(({ id }) => id !== 'enum') }
		: data;
