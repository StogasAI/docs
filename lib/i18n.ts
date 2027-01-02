import { defineI18n } from 'fumadocs-core/i18n';
import { uiTranslations } from 'fumadocs-ui/i18n';
import { openapiTranslations } from 'fumadocs-openapi/i18n';
import { messages } from './messages';

export const i18n = defineI18n({
	defaultLanguage: 'en',
	languages: ['en'],
	hideLocale: 'default-locale',
	parser: 'dot'
});

export type Locale = (typeof i18n.languages)[number];

export const translations = i18n
	.translations()
	.extend(uiTranslations())
	.extend(openapiTranslations())
	.extend({ keys: Object.values(messages) })
	.add({
		en: {
			'Collapse Sidebar(sidebar)(aria-label)': 'Toggle Sidebar',
			'Search failed(search dialog)':
				'Search could not load. Check your connection and reload the page to try again.',
			'Skip to Content(skip link)': 'Skip to content',
			// The Playground is the dashboard's page, which each page of Docs opens in.
			'Try in Playground(playground)': 'Try it'
		}
	});

// Server metadata and exports use the same registered messages as the UI provider.
export function getMessage(
	message: (typeof messages)[keyof typeof messages],
	locale: string = i18n.defaultLanguage
): string {
	return (
		translations.get(locale)?.[message] ??
		translations.get(i18n.defaultLanguage)[message] ??
		message
	);
}
