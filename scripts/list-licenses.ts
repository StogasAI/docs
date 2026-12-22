// Lists the packages whose code the browser gets, with the notices that their licenses ask every
// copy to carry. Turbopack drops a package's own notice and writes no list, so this reads the
// packages from the source maps of `next build`, and then removes the maps.
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

type SourceMap = { sources?: string[]; sections?: { map: SourceMap }[] };

const LIST = '/docs/licenses.txt';
const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const chunks = join(app, 'out/_next/static/chunks');
// Turbopack names a source by its path from the `root` that next.config.mjs sets.
const root = resolve(app, '../..');
const PACKAGE_FOLDER =
	/^turbopack:\/\/\/\[project\]\/(.*\/node_modules\/(?:next\/dist\/compiled\/)?(?:@[^/]+\/)?[^/]+)\//;

const sourcesOf = ({ sections = [], sources = [] }: SourceMap): string[] => [
	...sources,
	...sections.flatMap(({ map }) => sourcesOf(map))
];

// The styles and fonts come from these, which no map of a script names.
const folders = new Set(
	['tailwindcss', '@fontsource-variable/inter', '@fontsource-variable/geist-mono'].map((name) =>
		join(app, 'node_modules', name)
	)
);
for (const name of readdirSync(chunks)) {
	const path = join(chunks, name);
	if (name.endsWith('.map')) {
		for (const source of sourcesOf(JSON.parse(readFileSync(path, 'utf8')) as SourceMap)) {
			const [, folder] = PACKAGE_FOLDER.exec(source) ?? [];
			if (folder) folders.add(join(root, folder));
		}
		rmSync(path);
	} else {
		// Next.js ships its polyfills for old browsers already built, without a map.
		const code = readFileSync(path, 'utf8');
		const comment = `\n/* The licenses of the packages in this file: ${LIST} */\n`;
		writeFileSync(path, code.replace(/\n\/[/*]# sourceMappingURL=\S+$/, comment));
	}
}

type Manifest = {
	author?: string | { name: string };
	license?: string;
	name: string;
	repository?: string | { url: string };
	version?: string;
};
const notices = new Map<string, string>();
for (const folder of folders) {
	// A package's own source map can name a folder beside it that the package does not ship.
	if (!existsSync(join(folder, 'package.json'))) continue;
	const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as Manifest;
	const { author, license, repository, version } = manifest;
	const name = version
		? `${manifest.name} - ${version}`
		: `${basename(folder)}, which next contains`;
	const file = readdirSync(folder).find((entry) => /^licen[cs]e(\.\w+)?$/i.test(entry));
	const maker = typeof author === 'object' ? author.name : author;
	const source = typeof repository === 'object' ? repository.url : repository;
	if (!file && !(license && maker && source))
		throw new Error(`${name} states no license, author or source.`);
	notices.set(
		`## ${name}${license ? ` (${license})` : ''}`,
		file
			? readFileSync(join(folder, file), 'utf8').trim()
			: `By ${maker}, from ${source}. The package holds no text of its license.`
	);
}
const sorted = [...notices].sort(([a], [b]) => (a < b ? -1 : 1));
// NOTICE has the license of the components that came from Fumadocs, whose packages hold no text.
writeFileSync(
	join(app, 'out', LIST),
	[
		`# Licenses\n\n${readFileSync(join(app, 'NOTICE'), 'utf8').trim()}`,
		'The browser also gets code or files of the packages below.',
		...sorted.map(([title, text]) => `${title}\n\n${text}`)
	].join('\n\n') + '\n'
);
console.log(`Listed the licenses of ${sorted.length} packages.`);
