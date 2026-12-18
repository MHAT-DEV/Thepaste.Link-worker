import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import { SITE_ORIGIN } from '../src/shared/seo';
import {
	ARD_MANIFEST,
	ARD_MANIFEST_PATH,
	LLMS_TXT_PATH,
	renderArdManifest,
	renderLlmsTxt,
} from '../worker/discovery/catalog';

const MARKDOWN_LINK = /\[[^\]]+\]\((https:\/\/[^)\s]+)\)/g;

describe('llms.txt', () => {
	it('serves UTF-8 Markdown with one H1 and canonical HTTPS links', async () => {
		const response = await SELF.fetch(`${SITE_ORIGIN}${LLMS_TXT_PATH}`);
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
		expect(response.headers.get('cache-control')).toContain('max-age=3600');
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');

		const body = await response.text();
		expect(body).toBe(renderLlmsTxt());
		expect(body.startsWith('# thePaste.link\n')).toBe(true);
		expect((body.match(/^# /gm) ?? []).length).toBe(1);
		expect(body).toContain('> thePaste.link is a web platform');
		expect(body).not.toMatch(/<!doctype html|<html|<div id="root"|window\.__/i);
		expect(body).not.toMatch(
			/https:\/\/thepaste\.link\/(?:admin|dashboard|login|register|change-password|links|pastes|bio)(?:[/)\s]|$)/,
		);
		expect(body).not.toContain('__Host-');

		const links = [...body.matchAll(MARKDOWN_LINK)].map((match) => match[1]);
		expect(links.length).toBeGreaterThan(5);
		for (const link of links) {
			expect(link).toMatch(/^https:\/\/thepaste\.link\//);
		}
	});

	it('supports HEAD and rejects other methods', async () => {
		const get = await SELF.fetch(`${SITE_ORIGIN}${LLMS_TXT_PATH}`);
		const head = await SELF.fetch(`${SITE_ORIGIN}${LLMS_TXT_PATH}`, { method: 'HEAD' });
		expect(head.status).toBe(200);
		expect(head.headers.get('content-length')).toBe(get.headers.get('content-length'));
		expect(await head.text()).toBe('');

		const post = await SELF.fetch(`${SITE_ORIGIN}${LLMS_TXT_PATH}`, { method: 'POST' });
		expect(post.status).toBe(405);
		expect(post.headers.get('allow')).toBe('GET, HEAD');
	});
});

describe('ARD manifest', () => {
	it('serves valid JSON with the documented manifest and entry shape', async () => {
		const response = await SELF.fetch(`${SITE_ORIGIN}${ARD_MANIFEST_PATH}`);
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
		expect(response.headers.get('cache-control')).toContain('max-age=3600');
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');

		const body = await response.text();
		expect(body).toBe(renderArdManifest());
		expect(body.trimStart().startsWith('{')).toBe(true);
		expect(body).not.toMatch(/<!doctype html|<html|<div id="root"/i);
		const manifest = JSON.parse(body) as Record<string, unknown>;
		expect(manifest).toEqual(ARD_MANIFEST);
		expect(manifest.specVersion).toBe('1.0');

		const host = manifest.host as Record<string, unknown>;
		expect(typeof host.displayName).toBe('string');
		expect(host.documentationUrl).toBe(`${SITE_ORIGIN}/docs`);

		const entries = manifest.entries as Array<Record<string, unknown>>;
		expect(entries.length).toBeGreaterThan(0);
		for (const entry of entries) {
			expect(entry.identifier).toMatch(/^urn:air:thepaste\.link:[a-z0-9/.:-]+$/);
			expect(typeof entry.displayName).toBe('string');
			expect(typeof entry.type).toBe('string');
			expect(entry.type).toMatch(/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i);
			expect('url' in entry).toBe(true);
			expect('data' in entry).toBe(false);
			expect(String(entry.url)).toMatch(/^https:\/\/thepaste\.link\//);
			expect(Array.isArray(entry.representativeQueries)).toBe(true);
			const queries = entry.representativeQueries as unknown[];
			expect(queries.length).toBeGreaterThanOrEqual(2);
			expect(queries.length).toBeLessThanOrEqual(5);
			expect(queries.every((query) => typeof query === 'string')).toBe(true);
		}
	});

	it('references only publicly reachable resources', async () => {
		const entry = ARD_MANIFEST.entries[0]!;
		const guide = await SELF.fetch(entry.url, { method: 'GET' });
		expect(guide.status).toBe(200);
		expect(guide.headers.get('content-type')).toContain('text/plain');
		for (const url of [
			ARD_MANIFEST.host.identifier,
			ARD_MANIFEST.host.documentationUrl,
			ARD_MANIFEST.host.logoUrl,
			entry.url,
		]) {
			expect(url).toMatch(/^https:\/\/thepaste\.link\//);
		}
	});

	it('supports HEAD and rejects other methods', async () => {
		const head = await SELF.fetch(`${SITE_ORIGIN}${ARD_MANIFEST_PATH}`, { method: 'HEAD' });
		expect(head.status).toBe(200);
		expect(await head.text()).toBe('');
		const post = await SELF.fetch(`${SITE_ORIGIN}${ARD_MANIFEST_PATH}`, { method: 'POST' });
		expect(post.status).toBe(405);
	});
});

describe('discovery routing', () => {
	it('returns plain 404 for unknown discovery resources instead of the SPA', async () => {
		for (const path of ['/.well-known/unknown.json', '/llms.txt/extra']) {
			const response = await SELF.fetch(`${SITE_ORIGIN}${path}`);
			expect(response.status, path).toBe(404);
			expect(response.headers.get('content-type'), path).toContain('text/plain');
			expect(await response.text(), path).not.toContain('<html');
		}
	});

	it('advertises ARD from robots.txt and the public HTML document', async () => {
		const robots = await SELF.fetch(`${SITE_ORIGIN}/robots.txt`);
		expect(await robots.text()).toContain(
			`Agentmap: ${SITE_ORIGIN}${ARD_MANIFEST_PATH}`,
		);

		expect(indexHtml).toContain(
			`<link rel="ard" href="${SITE_ORIGIN}${ARD_MANIFEST_PATH}" />`,
		);
	});
});
