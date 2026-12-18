import { DOCS_ARTICLES } from '../../src/content/docs/manifest';
import { SITE_ORIGIN, toCanonicalUrl } from '../../src/shared/seo';

export const LLMS_TXT_PATH = '/llms.txt';
export const ARD_MANIFEST_PATH = '/.well-known/ard.json';

const SITE_SUMMARY =
	'thePaste.link is a web platform for creating short URLs, sharing text and code, and building personal bio link pages. The interface is available in English and Thai at the same public URLs.';

interface PublicResource {
	path: string;
	title: string;
	description: string;
}

/** Curated public entry points. Never add account, dashboard, admin or user content. */
const SERVICE_RESOURCES: readonly PublicResource[] = [
	{
		path: '/',
		title: 'Homepage',
		description: 'Create short URLs, text shares, and Bio pages in one workspace.',
	},
	{
		path: '/docs/features/short-url',
		title: 'Short URL reference',
		description: 'Aliases, daily quotas, countdown interstitials, passwords, and link safety.',
	},
	{
		path: '/docs/features/text-sharing',
		title: 'Text Sharing reference',
		description: 'Formats, visibility, expiry, size limits, and safe rendering.',
	},
	{
		path: '/docs/features/bio-pages',
		title: 'Bio Pages reference',
		description: 'Profile pages, links, avatars, themes, publishing, and guest-page claims.',
	},
	{
		path: '/docs/features/feedback',
		title: 'Feedback Centre reference',
		description: 'Public feedback, status tracking, comments, voting, and moderation.',
	},
	{
		path: '/docs/security',
		title: 'Security and privacy',
		description: 'Safety checks, warnings, reporting, appeals, and account security.',
	},
	{
		path: '/docs/faq',
		title: 'FAQ',
		description: 'Accounts, quotas, passwords, warnings, privacy, and deleting content.',
	},
	{
		path: '/feedback',
		title: 'Feedback and support',
		description: 'Public feedback board and support entry point.',
	},
	{
		path: '/appeal',
		title: 'Appeals',
		description: 'Dispute resolution entry point for service users and domain owners.',
	},
];

function markdownLink(path: string, title: string, description?: string): string {
	const suffix = description ? `: ${description}` : '';
	return `- [${title}](${toCanonicalUrl(path)})${suffix}`;
}

/**
 * llms.txt is discovery guidance for language models and agents. It lists only
 * public pages and never acts as an access-control mechanism.
 */
export function renderLlmsTxt(): string {
	const lines: string[] = [
		'# thePaste.link',
		'',
		`> ${SITE_SUMMARY}`,
		'',
		`Base URL: ${SITE_ORIGIN}/`,
		'',
		'These resources are public. Private, unlisted, password-protected, account, dashboard, administrative, and internal API pages are intentionally omitted.',
		'',
		'## Website',
		'',
		...SERVICE_RESOURCES.map((resource) =>
			markdownLink(resource.path, resource.title, resource.description),
		),
		'',
		'## Documentation',
		'',
		'All documentation is public and share one URL per article; the site switches between English and Thai at runtime.',
		'',
		...DOCS_ARTICLES.map((article) =>
			markdownLink(article.path, article.title.en, article.description.en),
		),
		'',
		'## Services',
		'',
		'- Short URL: turn a long HTTP or HTTPS address into a short link with optional alias, expiry, and password protection. The countdown page and redirect safety checks remain in force.',
		'- Text Sharing: store and share plain text, formatted text, code, structured data, or Markdown with visibility and expiry controls.',
		'- Bio Pages: publish a personal profile with a curated set of links, an avatar, theme colours, and optional password protection.',
		'- Feedback Centre: report issues, follow status changes, comment, and vote on public feedback.',
		'- Appeals: submit and track disputes for service enforcement or domain-owner decisions.',
		'',
		'## API',
		'',
		`- [Public health check](${toCanonicalUrl('/api/health')}): unauthenticated service status.`,
		'- No general-purpose third-party creation API is documented. Account, dashboard, administrator, and internal endpoints are not listed here.',
		'',
		'## Policies and Security',
		'',
		markdownLink('/docs/security', 'Security and privacy guidance'),
		markdownLink('/appeal', 'Appeals and abuse-reporting entry point'),
		markdownLink('/feedback', 'Feedback and support'),
		markdownLink('/robots.txt', 'Crawler policy'),
		markdownLink('/sitemap.xml', 'Public sitemap'),
		'',
		'## Important Instructions',
		'',
		'- Use absolute canonical HTTPS URLs from this file.',
		'- Access only publicly available resources. Do not attempt authenticated, private, unlisted, password-protected, or administrative routes.',
		'- Respect robots.txt, rate limits, and the security guidance linked above.',
		'- llms.txt is discovery guidance, not an access-control mechanism, and it does not control crawler permissions or guarantee indexing.',
		'- Do not request or retain user content, credentials, tokens, or account data.',
		'',
	];

	return lines.join('\n');
}

interface ArdEntry {
	identifier: string;
	displayName: string;
	type: string;
	url: string;
	description: string;
	representativeQueries: string[];
	capabilities: string[];
	tags: string[];
}

interface ArdManifest {
	specVersion: string;
	host: {
		displayName: string;
		identifier: string;
		documentationUrl: string;
		logoUrl: string;
	};
	entries: ArdEntry[];
}

/**
 * ARD catalog for agentic resources actually published by this site. The only
 * agent-readable artifact is the llms.txt guide; there is no MCP server, A2A
 * agent, or registry endpoint to advertise.
 */
export const ARD_MANIFEST: ArdManifest = {
	specVersion: '1.0',
	host: {
		displayName: 'thePaste.link',
		identifier: toCanonicalUrl('/'),
		documentationUrl: toCanonicalUrl('/docs'),
		logoUrl: toCanonicalUrl('/favicon.svg'),
	},
	entries: [
		{
			identifier: 'urn:air:thepaste.link:resource:llms-txt',
			displayName: 'thePaste.link Agent Guide',
			type: 'application/agent-skills+md',
			url: toCanonicalUrl(LLMS_TXT_PATH),
			description:
				'Concise Markdown guide for AI agents to thePaste.link public services, documentation, discovery resources, and security policies.',
			representativeQueries: [
				'what is thePaste.link and what services does it offer',
				'how do I share text or create a short URL on thePaste.link',
				'where can I find thePaste.link documentation and security policy',
			],
			capabilities: ['site-discovery', 'documentation-navigation'],
			tags: ['documentation', 'agent-guide', 'url-shortener', 'text-sharing', 'bio-pages'],
		},
	],
};

export function renderArdManifest(): string {
	return `${JSON.stringify(ARD_MANIFEST, null, 2)}\n`;
}
