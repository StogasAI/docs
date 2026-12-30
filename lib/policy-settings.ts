/** What the published schema says only to editors, and what the reference shows another way. */
const EDITOR_KEYWORDS = new Set([
	'markdownDescription',
	'markdownEnumDescriptions',
	'x-stogas-docs',
	'x-stogas-enumGroups'
]);

/**
 * A policy's schema as the reference shows it: its settings, each with the value that holds without
 * it. A value inside a plugin that a key can encrypt also takes an encrypted envelope, the last form
 * of its anyOf, which Customer encryption documents.
 */
export function policySettings(schema: unknown): unknown {
	if (Array.isArray(schema)) return schema.map(policySettings);
	if (!schema || typeof schema !== 'object') return schema;
	const { anyOf, ...rest } = schema as Record<string, unknown>;
	if (Array.isArray(anyOf) && anyOf.length === 2 && isEnvelope(anyOf[1]))
		return { ...(policySettings(anyOf[0]) as object), ...(policySettings(rest) as object) };
	return Object.fromEntries(
		Object.entries(schema)
			.filter(([key]) => !EDITOR_KEYWORDS.has(key))
			.map(([key, value]) => [key === 'x-stogas-default' ? 'default' : key, policySettings(value)])
	);
}

function isEnvelope(schema: unknown): boolean {
	const properties = (schema as { properties?: object } | null)?.properties;
	return !!properties && Object.keys(properties).length === 1 && 'encrypted' in properties;
}
