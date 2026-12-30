import policy from '@/content/schemas/policy-v1.json';
import { policySettings } from '@/lib/policy-settings';

const rule = policy.properties.rules.additionalProperties;
const sections = {
	document: policy,
	routing: policy.properties.routing,
	// A rule also takes sections of the policy, which its schema refers to and their pages document.
	rule: {
		...rule,
		properties: Object.fromEntries(
			Object.entries(rule.properties).filter(([, setting]) => !('$ref' in setting))
		)
	},
	delegation: policy.properties.delegation,
	input: policy.properties.input,
	output: policy.properties.output,
	timeouts: policy.properties.timeouts,
	// A value that can be encrypted takes its settings, the first form, or an envelope.
	exportDestination:
		policy.properties.export.anyOf[0]!.properties!.destinations.anyOf[0]!.items!.anyOf[0]!,
	screeningService:
		policy.properties.screening.anyOf[0]!.properties!.services.anyOf[0]!.items!.anyOf[0]!,
	limit: policy.properties.limits.additionalProperties,
	limitPeriod: policy.properties.limits.additionalProperties.properties.per,
	accessPeriod: policy.properties.access.properties.schedule.properties.allow.items,
	literalRule: policy.properties.redaction.anyOf[0]!.properties!.literals.anyOf[0]!.items!.anyOf[0]!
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
	exportDestination: 'export.destinations[]',
	screeningService: 'screening.services[]',
	limit: 'limits.<name>',
	limitPeriod: 'limits.<name>.per',
	accessPeriod: 'access.schedule.allow[] and access.schedule.deny[]',
	literalRule: 'redaction.literals[]'
};

export function policySections() {
	return Object.entries(policy.properties).map(([name, field]) => {
		// A section that can be encrypted has its type in its first form.
		const { type } = policySettings(field) as { type: string };
		return {
			name,
			type,
			description: field.description,
			href: `/docs/${field['x-stogas-docs']}`
		};
	});
}

export function policySection(section: PolicySection) {
	if (!Object.hasOwn(sections, section)) throw new Error(`Unknown policy section: ${section}`);
	return policySettings(sections[section]);
}

// Use the same definitions in the page, Copy Markdown, search and llms-full.txt.
export function policySectionMarkdown(section: PolicySection) {
	if (section === 'document') {
		const rows = policySections().map(
			({ name, type, description, href }) =>
				`| [\`${name}\`](${href}) | \`${type}\` | ${description.replaceAll('|', '\\|')} |`
		);
		return `\n| Section | Type | Description |\n| --- | --- | --- |\n${rows.join('\n')}\n`;
	}
	return `\n\`\`\`json\n${JSON.stringify(policySection(section), null, 2)}\n\`\`\`\n`;
}
