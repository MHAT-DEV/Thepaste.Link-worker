import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

const FEEDBACK_STORAGE_KEY = 'thepaste:docs-feedback';

type FeedbackChoice = 'helpful' | 'not-helpful';

interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

function getStorage(): StorageLike | undefined {
	return (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
}

function readStoredFeedback(): Record<string, FeedbackChoice> {
	const storage = getStorage();
	if (!storage) return {};
	try {
		const raw = storage.getItem(FEEDBACK_STORAGE_KEY);
		if (!raw) return {};
		const parsed: unknown = JSON.parse(raw);
		return typeof parsed === 'object' && parsed !== null
			? (parsed as Record<string, FeedbackChoice>)
			: {};
	} catch {
		return {};
	}
}

export function ArticleFeedback({ articleId, language }: { articleId: string; language: string }) {
	const { t } = useTranslation();
	const storageKey = `${language}:${articleId}`;
	const [choice, setChoice] = useState<FeedbackChoice | null>(null);

	useEffect(() => {
		const stored = readStoredFeedback();
		const value = stored[storageKey];
		if (value === 'helpful' || value === 'not-helpful') setChoice(value);
	}, [storageKey]);

	const choose = (next: FeedbackChoice) => {
		setChoice(next);
		const storage = getStorage();
		if (!storage) return;
		try {
			const stored = readStoredFeedback();
			stored[storageKey] = next;
			storage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(stored));
		} catch {
			// Local feedback is optional; failure never blocks reading the article.
		}
	};

	return (
		<section className="docs-feedback" aria-labelledby="docs-feedback-heading">
			<h2 id="docs-feedback-heading" className="text-base font-bold text-ink">
				{t('docs.feedback.title')}
			</h2>
			<p className="mt-1 text-sm text-muted">{t('docs.feedback.body')}</p>
			<div className="mt-3 flex flex-wrap items-center gap-2">
				<button
					type="button"
					onClick={() => choose('helpful')}
					aria-pressed={choice === 'helpful'}
					className={`docs-feedback-button ${choice === 'helpful' ? 'is-active' : ''}`}
				>
					<ThumbsUp className="size-4" aria-hidden="true" />
					{t('docs.feedback.helpful')}
				</button>
				<button
					type="button"
					onClick={() => choose('not-helpful')}
					aria-pressed={choice === 'not-helpful'}
					className={`docs-feedback-button ${choice === 'not-helpful' ? 'is-active' : ''}`}
				>
					<ThumbsDown className="size-4" aria-hidden="true" />
					{t('docs.feedback.notHelpful')}
				</button>
				{choice ? (
					<p role="status" className="text-sm font-medium text-ink">
						{t('docs.feedback.thanks')}
					</p>
				) : null}
			</div>
		</section>
	);
}
