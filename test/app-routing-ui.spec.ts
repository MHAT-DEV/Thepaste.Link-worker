import { createElement } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import App from '../src/App';
import { createI18nInstance } from '../src/i18n/config';

async function renderApp(path: string, language: 'en' | 'th' = 'en'): Promise<string> {
	const i18n = createI18nInstance({ lng: language });
	await i18n.changeLanguage(language);
	const stream = await renderToReadableStream(
		createElement(
			I18nextProvider,
			{ i18n },
			createElement(MemoryRouter, { initialEntries: [path] }, createElement(App)),
		),
	);
	return new Response(stream).text();
}

const NOT_FOUND_TITLE = 'This slip isn’t on the board.';

describe('App route-level code splitting', () => {
	it('renders the public home page eagerly', async () => {
		const html = await renderApp('/');
		expect(html).toContain('Create and share in one workspace.');
		expect(html).toContain('id="stats"');
		expect(html).not.toContain(NOT_FOUND_TITLE);
	});

	it('resolves a lazy public page after direct navigation', async () => {
		const html = await renderApp('/docs');
		expect(html).toContain('Documentation Centre');
		expect(html).not.toContain(NOT_FOUND_TITLE);
	});

	it('resolves a lazy auth page after direct navigation', async () => {
		const html = await renderApp('/login');
		expect(html).toContain('Welcome back to the board.');
		expect(html).not.toContain(NOT_FOUND_TITLE);
	});

	it('matches a direct dashboard URL and applies the auth guard instead of a 404', async () => {
		const html = await renderApp('/dashboard/links');
		expect(html).toContain('Checking your session…');
		expect(html).not.toContain(NOT_FOUND_TITLE);
	});

	it('keeps unknown paths on the not-found page', async () => {
		const html = await renderApp('/definitely-not-a-route');
		expect(html).toContain(NOT_FOUND_TITLE);
	});
});
