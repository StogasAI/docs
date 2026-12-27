'use client';

import { Schema } from './api/schema';
import { codeUsages } from '@/lib/openapi-code-usage';
import { createOpenAPIPageBase } from 'fumadocs-openapi/ui/base';
import type { OpenAPIPageProps_Spec } from 'fumadocs-openapi/ui';
import { openapiHighlighter } from '@/lib/api-highlight';
import { withoutRepeatedValue } from '@/lib/schema-tags';
import { OpenAPIRequestBody } from './openapi-request-body';
import { OpenAPICodeBlock } from './openapi-code-block';
import { useStogasOrigin } from './stogas-link';
import { useMemo } from 'react';

const PRODUCTION = { api: 'https://api.stogas.ai', app: 'https://app.stogas.ai' };

/**
 * The document with the gateway and the dashboard of the page's own environment as its servers,
 * so that the playground and the request samples of staging Docs call staging.
 */
function withServers<Payload extends OpenAPIPageProps_Spec['payload']>(
	payload: Payload,
	origins: typeof PRODUCTION
): Payload {
	if (origins.api === PRODUCTION.api) return payload;
	return JSON.parse(
		JSON.stringify(payload)
			.replaceAll(PRODUCTION.api, origins.api)
			.replaceAll(PRODUCTION.app, origins.app)
	) as Payload;
}

const options = {
	highlighter: openapiHighlighter,
	codeUsages,
	generateTypeScriptDefinitions: false,
	components: { CodeBlock: OpenAPICodeBlock, SchemaUI: Schema },
	schemaUI: { transform: withoutRepeatedValue },
	content: {
		renderOperationLayout: (slots) => (
			<div className="stogas-api-operation-layout">
				<div className="stogas-api-operation-main">
					{slots.header}
					{slots.apiPlayground}
					{slots.description}
					{slots.authSchemes}
					{slots.parameters}
					{slots.body}
					{slots.responses}
					{slots.callbacks}
				</div>
				<div className="stogas-api-operation-examples">{slots.apiExample}</div>
			</div>
		)
	}
} satisfies Parameters<typeof createOpenAPIPageBase>[0];

const PlaygroundPage = createOpenAPIPageBase({
	...options,
	playground: {
		enabled: true,
		renderBodyField: () => <OpenAPIRequestBody />,
		fetchOptions: {
			requestTimeout: 45
		}
	}
});

// Without a playground, the page shows the method and path where the playground would be.
const ReferencePage = createOpenAPIPageBase({ ...options, playground: { enabled: false } });

export function OpenAPIPageClient({
	playground,
	...props
}: OpenAPIPageProps_Spec & { playground: boolean }) {
	const Page = playground ? PlaygroundPage : ReferencePage;
	const api = useStogasOrigin('api');
	const app = useStogasOrigin('app');
	const payload = useMemo(
		() => withServers(props.payload, { api, app }),
		[props.payload, api, app]
	);
	// The playground reads its server once, so a page that learns its environment starts again.
	return <Page key={api} {...props} payload={payload} />;
}
