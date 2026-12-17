import { useEffect, useMemo, useState } from 'react';

interface TypewriterProps {
	phrases: readonly string[];
	className?: string;
	typingMs?: number;
	deletingMs?: number;
	holdMs?: number;
}

interface TimersLike {
	setTimeout(handler: () => void, timeout: number): number;
	clearTimeout(id: number): void;
}

interface MotionWindowLike {
	matchMedia?: (query: string) => {
		matches: boolean;
		addEventListener?: (type: string, listener: () => void) => void;
		removeEventListener?: (type: string, listener: () => void) => void;
	};
}

function getWindow(): (MotionWindowLike & TimersLike) | undefined {
	return (globalThis as unknown as { window?: MotionWindowLike & TimersLike }).window;
}

function prefersReducedMotion(): boolean {
	const media = getWindow()?.matchMedia?.('(prefers-reduced-motion: reduce)');
	return media?.matches === true;
}

/**
 * Cycles through phrases with a typewriter effect. With reduced motion it
 * renders the first phrase in full and never animates.
 */
export function Typewriter({
	phrases,
	className,
	typingMs = 55,
	deletingMs = 28,
	holdMs = 1600,
}: TypewriterProps) {
	const safePhrases = useMemo(
		() => (phrases.length > 0 ? phrases : ['']),
		[phrases],
	);
	const [reduced, setReduced] = useState(prefersReducedMotion);
	const [phraseIndex, setPhraseIndex] = useState(0);
	const [text, setText] = useState('');
	const [deleting, setDeleting] = useState(false);

	useEffect(() => {
		const media = getWindow()?.matchMedia?.('(prefers-reduced-motion: reduce)');
		if (!media) return;
		const sync = () => setReduced(media.matches);
		media.addEventListener?.('change', sync);
		return () => media.removeEventListener?.('change', sync);
	}, []);

	useEffect(() => {
		if (reduced) return;
		const win = getWindow();
		if (!win) return;
		const full = safePhrases[phraseIndex] ?? '';
		if (!deleting && text === full) {
			const hold = win.setTimeout(() => setDeleting(true), holdMs);
			return () => win.clearTimeout(hold);
		}
		if (deleting && text === '') {
			setDeleting(false);
			setPhraseIndex((index) => (index + 1) % safePhrases.length);
			return;
		}
		const next = deleting ? full.slice(0, text.length - 1) : full.slice(0, text.length + 1);
		const delay = deleting ? deletingMs : typingMs;
		const timer = win.setTimeout(() => setText(next), delay);
		return () => win.clearTimeout(timer);
	}, [safePhrases, phraseIndex, text, deleting, reduced, typingMs, deletingMs, holdMs]);

	const visible = reduced ? (safePhrases[0] ?? '') : text;

	return (
		<span className={className} aria-live="off">
			{visible}
			{!reduced ? (
				<span className="typewriter-caret" aria-hidden="true">
					_
				</span>
			) : null}
		</span>
	);
}
