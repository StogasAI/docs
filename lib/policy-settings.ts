/** What the published schema says only to editors, and what the reference shows another way. */
const EDITOR_KEYWORDS = new Set([
	'markdownDescription',
	'markdownEnumDescriptions',
	'x-stogas-docs',
	'x-stogas-enumGroups'
]);

/**
 * A policy's schema as the reference shows it: its settings, each with the value that holds without
 * it. A setting that a key can encrypt also takes the encrypted form, the last one of its anyOf,
 * which Customer encryption documents.
 */
export function policySettings(schema: unknown): unknown {
	if (Array.isArray(schema)) return schema.map(policySettings);
	if (!schema || typeof schema !== 'object') return schema;
	const { anyOf, ...rest } = schema as Record<string, unknown>;
	if (Array.isArray(anyOf) && anyOf.length === 2 && isEncryptedForm(anyOf[1]))
		return { ...(policySettings(anyOf[0]) as object), ...(policySettings(rest) as object) };
	return Object.fromEntries(
		Object.entries(schema)
			.filter(([key]) => !EDITOR_KEYWORDS.has(key))
			.map(([key, value]) => [key === 'x-stogas-default' ? 'default' : key, policySettings(value)])
	);
}

function isEncryptedForm(schema: unknown): boolean {
	return (schema as { $ref?: string } | null)?.$ref === '#/$defs/encrypted';
}
