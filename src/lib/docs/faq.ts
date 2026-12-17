import { slugifyDocsHeading } from './markdown';

export interface FaqEntry {
	id: string;
	question: string;
	answer: string;
}

export interface FaqSection {
	id: string;
	title: string;
	entries: readonly FaqEntry[];
}

/**
 * Parses the FAQ Markdown convention:
 * `##` starts a category, `###` starts a question, and following Markdown is
 * the answer body.
 */
export function parseFaqMarkdown(markdown: string): readonly FaqSection[] {
	const sections: FaqSection[] = [];
	let currentSection: { title: string; entries: Array<{ question: string; answerLines: string[] }> } | null = null;
	let currentEntry: { question: string; answerLines: string[] } | null = null;

	const finishEntry = () => {
		if (!currentEntry || !currentSection) return;
		const answer = currentEntry.answerLines.join('\n').trim();
		currentSection.entries.push({ question: currentEntry.question, answerLines: answer ? [answer] : [] });
		currentEntry = null;
	};
	const finishSection = () => {
		finishEntry();
		if (!currentSection) return;
		const usedIds = new Map<string, number>();
		const entries: FaqEntry[] = currentSection.entries.map((entry) => {
			const base = `faq-${slugifyDocsHeading(entry.question)}`;
			const count = (usedIds.get(base) ?? 0) + 1;
			usedIds.set(base, count);
			return {
				id: count === 1 ? base : `${base}-${count}`,
				question: entry.question,
				answer: entry.answerLines.join('\n').trim(),
			};
		});
		sections.push({
			id: `faq-category-${slugifyDocsHeading(currentSection.title)}`,
			title: currentSection.title,
			entries,
		});
		currentSection = null;
	};

	for (const rawLine of markdown.split(/\r?\n/)) {
		const line = rawLine;
		const categoryMatch = /^##\s+(.+?)\s*$/.exec(line);
		if (categoryMatch) {
			finishSection();
			currentSection = { title: categoryMatch[1], entries: [] };
			continue;
		}
		const questionMatch = /^###\s+(.+?)\s*$/.exec(line);
		if (questionMatch) {
			finishEntry();
			if (!currentSection) currentSection = { title: '', entries: [] };
			currentEntry = { question: questionMatch[1], answerLines: [] };
			continue;
		}
		if (currentEntry) currentEntry.answerLines.push(line);
	}
	finishSection();
	return sections;
}
