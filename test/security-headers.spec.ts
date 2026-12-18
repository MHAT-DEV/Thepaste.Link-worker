import { describe, expect, it } from 'vitest';
import { createSecurityHeaders, STRICT_TRANSPORT_SECURITY } from '../worker/http/security';
import headersFile from '../public/_headers?raw';

const CLOUDFLARE_INSIGHTS_SCRIPT = 'https://static.cloudflareinsights.com';
const CLOUDFLARE_INSIGHTS_RUM = 'https://cloudflareinsights.com';

function htmlCsp(): string {
	return createSecurityHeaders('html').get('Content-Security-Policy') ?? '';
}

function staticAssetHeader(name: string): string {
	const line = headersFile
		.split(/\r?\n/)
		.find((entry) => entry.trimStart().startsWith(`${name}:`));
	expect(line).toBeDefined();
	const value = line as string;
	return value.slice(value.indexOf(':') + 1).trim();
}

function staticAssetCsp(): string {
	return staticAssetHeader('Content-Security-Policy');
}

describe('production CSP', () => {
	it('keeps self-only defaults and allows only the Cloudflare Analytics beacon hosts', () => {
		const csp = htmlCsp();
		expect(csp).toContain("default-src 'self'");
		expect(csp).toContain("script-src 'self';");
		expect(csp).toContain(
			`script-src-elem 'self' ${CLOUDFLARE_INSIGHTS_SCRIPT};`,
		);
		expect(csp).toContain(`connect-src 'self' ${CLOUDFLARE_INSIGHTS_RUM};`);
		expect(csp).toContain("object-src 'none'");
		expect(csp).toContain("frame-ancestors 'none'");
	});

	it('never falls back to unsafe inline/eval or wildcard hosts', () => {
		const csp = htmlCsp();
		expect(csp).not.toContain('unsafe-inline');
		expect(csp).not.toContain('unsafe-eval');
		expect(csp).not.toContain('*');
		expect(csp).not.toContain('http://');
	});

	it('keeps API and plain-text responses locked down', () => {
		const api = createSecurityHeaders('api').get('Content-Security-Policy') ?? '';
		expect(api).toBe("default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
		const plain = createSecurityHeaders('plain').get('Content-Security-Policy') ?? '';
		expect(plain).toContain("default-src 'none'");
		expect(plain).not.toContain(CLOUDFLARE_INSIGHTS_SCRIPT);
	});

	it('enables Trusted Types for script sinks without opening a default policy', () => {
		const csp = htmlCsp();
		expect(csp).toContain("require-trusted-types-for 'script';");
		expect(csp).toContain('trusted-types thepaste-jsonld;');
		expect(csp).not.toMatch(/trusted-types[^;]*\*/);
		expect(csp).not.toContain('trusted-types default');
		expect(csp).not.toContain("trusted-types 'allow-duplicates'");
	});

	it('keeps the static asset _headers CSP identical to the Worker HTML CSP', () => {
		expect(staticAssetCsp()).toBe(htmlCsp());
	});
});

describe('HSTS rollout', () => {
	it('keeps the one-year apex-only policy until subdomains are audited', () => {
		expect(STRICT_TRANSPORT_SECURITY).toBe('max-age=31536000');
		expect(STRICT_TRANSPORT_SECURITY).not.toContain('includeSubDomains');
		expect(STRICT_TRANSPORT_SECURITY).not.toContain('preload');

		const workerHeader = createSecurityHeaders('html').get('Strict-Transport-Security');
		expect(workerHeader).toBe(STRICT_TRANSPORT_SECURITY);
		expect(staticAssetHeader('Strict-Transport-Security')).toBe(STRICT_TRANSPORT_SECURITY);
	});

	it('applies one HSTS policy to every response profile', () => {
		for (const profile of ['api', 'html', 'plain', 'image', 'redirect'] as const) {
			expect(createSecurityHeaders(profile).get('Strict-Transport-Security')).toBe(
				STRICT_TRANSPORT_SECURITY,
			);
		}
	});
});
