import type { MetadataRoute } from 'next';
import { apiSource, source } from '@/lib/source';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
	const pages = [...source.getPages(), ...apiSource.getPages()].map(({ url }) => url);
	return [...new Set(['/docs', ...pages])].map((path) => ({ url: `https://stogas.ai${path}` }));
}
