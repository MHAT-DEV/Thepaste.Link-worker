import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it } from 'vitest';
import { PlatformStats } from '../src/components/PlatformStats';
import { createI18nInstance } from '../src/i18n/config';

interface TrackedElement {
	tag: 'dl' | 'div' | 'dt' | 'dd';
	children: TrackedElement[];
}

const TRACKED_TAG = /<(\/?)(dl|div|dt|dd)\b[^>]*>/g;

/**
 * Parses only the description-list tags this test cares about. Other markup
 * (spans, SVG icons) cannot change dl/div/dt/dd nesting, so it is ignored.
 */
function parseDescriptionList(html: string): TrackedElement {
	const root: TrackedElement = { tag: 'div', children: [] };
	const stack: TrackedElement[] = [root];
	let match: RegExpExecArray | null;

	while ((match = TRACKED_TAG.exec(html)) !== null) {
		const closing = match[1] === '/';
		const tag = match[2] as TrackedElement['tag'];
		if (closing) {
			const current = stack.pop();
			expect(current?.tag, `unexpected closing </${tag}>`).toBe(tag);
			continue;
		}
		const element: TrackedElement = { tag, children: [] };
		stack[stack.length - 1].children.push(element);
		stack.push(element);
	}

	expect(stack).toHaveLength(1);
	const list = root.children.find((child) => child.tag === 'dl');
	expect(list).toBeDefined();
	return list as TrackedElement;
}

async function renderStats(language: 'en' | 'th' = 'en'): Promise<string> {
	const i18n = createI18nInstance({ lng: language });
	await i18n.changeLanguage(language);
	return renderToString(
		createElement(I18nextProvider, { i18n }, createElement(PlatformStats)),
	);
}

describe('homepage platform statistics semantics', () => {
	it('keeps every dl child group limited to dt and dd', async () => {
		const html = await renderStats('en');
		const list = parseDescriptionList(html);

		expect(list.tag).toBe('dl');
		expect(list.children).toHaveLength(4);
		for (const group of list.children) {
			expect(group.tag).toBe('div');
			expect(group.children.map((child) => child.tag)).toEqual(['dt', 'dd']);
		}
	});

	it('renders the four statistic labels in dt and values in dd', async () => {
		const html = await renderStats('en');
		const termBlocks = [...html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>/g)].map(
			(match) => match[1],
		);
		expect(termBlocks).toHaveLength(4);
		expect(html.match(/<dd\b/g)).toHaveLength(4);
		for (const label of [
			'Short URLs created',
			'Bio profiles created',
			'Text shares created',
			'Registered members',
		]) {
			expect(termBlocks.some((block) => block.includes(label))).toBe(true);
		}
	});

	it('announces loading with aria-busy and screen-reader text instead of aria-label on a span', async () => {
		const html = await renderStats('en');
		expect(html).toContain('aria-busy="true"');
		expect(html.match(/Loading platform statistics/g)).toHaveLength(4);
		expect(html).not.toContain('aria-label="Loading platform statistics"');
	});

	it('keeps the semantic structure in Thai', async () => {
		const html = await renderStats('th');
		const list = parseDescriptionList(html);
		expect(list.children).toHaveLength(4);
		for (const group of list.children) {
			expect(group.children.map((child) => child.tag)).toEqual(['dt', 'dd']);
		}
		expect(html).toContain('ลิงก์สั้นที่สร้าง');
	});
});
