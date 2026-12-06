import { StogasLink } from '@/components/stogas-link';
import { getMessage } from '@/lib/i18n';
import { messages } from '@/lib/messages';
import { buttonVariants } from 'fumadocs-ui/components/ui/button';
import { Sparkles } from 'lucide-react';

/**
 * Opens the dashboard Playground with its agent on and this page attached, so that the reader's
 * question starts from the page. `path` is the page's path below /docs, or / for the first page.
 */
export function AskInPlayground({ path }: { path: string }) {
	return (
		<StogasLink
			href={`https://app.stogas.ai/playground?ref=${encodeURIComponent(`doc:${path}`)}`}
			className={buttonVariants({
				variant: 'secondary',
				size: 'sm',
				className: '[&_svg]:text-fd-muted-foreground gap-2 border-0 [&_svg]:size-3.5'
			})}
		>
			<Sparkles aria-hidden="true" />
			{getMessage(messages.askInPlayground)}
		</StogasLink>
	);
}
