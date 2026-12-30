import type { JsonSchema } from '@fumadocs/json-schema';
import {
	policySection,
	policySectionNames,
	policySections,
	type PolicySection
} from '@/lib/policy-reference';
import { PolicySettingsClient } from './policy-settings.client';
import { FieldTable } from './field-table';
import { InlineCode } from './inline-code';

export function PolicySettings({ section }: { section: PolicySection }) {
	if (section === 'document')
		return (
			<FieldTable
				heading="Section"
				label="Sections of a policy"
				fields={policySections().map(({ description, ...field }) => ({
					...field,
					description: <InlineCode>{description}</InlineCode>
				}))}
			/>
		);
	return (
		<PolicySettingsClient
			root={policySection(section) as JsonSchema}
			name={policySectionNames[section]}
			rootId={`policy-settings.${section}`}
		/>
	);
}
