import policy from '@/content/schemas/policy-v1.json';
import { policySettings } from '@/lib/policy-settings';

const sections = {
	document: policy,
	routing: policy.properties.routing,
	rule: policy.properties.rules.additionalProperties,
	delegation: policy.properties.delegation,
	input: policy.properties.input,
	output: policy.properties.output,
	timeouts: policy.properties.timeouts,
	// A value that can be encrypted takes its settings, the first form, or an envelope.
	exportDestination:
		policy.properties.plugins.properties.export.anyOf[0]!.properties.destinations!.anyOf[0]!.items!
			.anyOf[0]!,
	screeningService:
		policy.properties.plugins.properties.screening.anyOf[0]!.properties.services!.anyOf[0]!.items!
			.anyOf[0]!,
	limit: policy.properties.limits.additionalProperties,
	limitPeriod: policy.properties.limits.additionalProperties.properties.per,
	accessPeriod: policy.properties.access.properties.schedule.properties.allow.items,
	literalRule:
		policy.properties.plugins.properties.redaction.anyOf[0]!.properties.literals!.anyOf[0]!.items!
			.anyOf[0]!
};
export type PolicySection = keyof typeof sections;

export const policySectionNames: Record<PolicySection, string> = {
	document: 'Policy document',
	routing: 'routing',
	rule: 'rules.<name>',
	delegation: 'delegation',
	input: 'input',
	output: 'output',
	timeouts: 'timeouts',
	exportDestination: 'plugins.export.destinations[]',
	screeningService: 'plugins.screening.services[]',
	limit: 'limits.<name>',
	limitPeriod: 'limits.<name>.per',
	accessPeriod: 'access.schedule.allow[] and access.schedule.deny[]',
	literalRule: 'plugins.redaction.literals[]'
};

export function policyDocumentFields() {
	return Object.entries(policy.properties).map(([name, field]) => ({
		name,
		type: field.type,
		description: field.description,
		href: `/docs/${field['x-stogas-docs']}`
	}));
}

export function policySection(section: PolicySection) {
	if (!Object.hasOwn(sections, section)) throw new Error(`Unknown policy section: ${section}`);
	return policySettings(sections[section]);
}

// Use the same definitions in the page, Copy Markdown, search and llms-full.txt.
export function policySectionMarkdown(section: PolicySection) {
	if (section === 'document') {
		const rows = policyDocumentFields().map(
			({ name, type, description, href }) =>
				`| [\`${name}\`](${href}) | \`${type}\` | ${description.replaceAll('|', '\\|')} |`
		);
		return `\n| Field | Type | Description |\n| --- | --- | --- |\n${rows.join('\n')}\n`;
	}
	return `\n\`\`\`json\n${JSON.stringify(policySection(section), null, 2)}\n\`\`\`\n`;
}
