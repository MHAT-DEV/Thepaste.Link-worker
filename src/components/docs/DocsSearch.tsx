import { Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { searchDocs } from '../../lib/docs/search';

interface WindowLike {
	addEventListener(type: string, listener: (event: ShortcutEvent) => void): void;
	removeEventListener(type: string, listener: (event: ShortcutEvent) => void): void;
}

interface ShortcutEvent {
	key: string;
	ctrlKey: boolean;
	metaKey: boolean;
	preventDefault(): void;
}

function getWindow(): WindowLike | undefined {
	return (globalThis as unknown as { window?: WindowLike }).window;
}

interface FocusableInput {
	focus(): void;
	blur(): void;
}

interface DocsSearchProps {
	variant?: 'hero' | 'compact';
}

export function DocsSearch({ variant = 'hero' }: DocsSearchProps) {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const inputRef = useRef<FocusableInput | null>(null);
	const listId = useId();
	const [query, setQuery] = useState('');
	const [activeIndex, setActiveIndex] = useState(-1);
	const language = i18n.resolvedLanguage ?? i18n.language ?? 'th';
	const trimmed = query.trim();
	const results = useMemo(
		() => (trimmed ? searchDocs(query, language, { limit: variant === 'hero' ? 12 : 8 }) : []),
		[query, language, trimmed, variant],
	);

	useEffect(() => {
		setActiveIndex(-1);
	}, [query, language]);

	useEffect(() => {
		const browserWindow = getWindow();
		if (!browserWindow) return;
		const handleShortcut = (event: ShortcutEvent) => {
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
				event.preventDefault();
				inputRef.current?.focus();
			}
		};
		browserWindow.addEventListener('keydown', handleShortcut);
		return () => browserWindow.removeEventListener('keydown', handleShortcut);
	}, []);

	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === 'ArrowDown' && results.length > 0) {
			event.preventDefault();
			setActiveIndex((current) => (current + 1) % results.length);
			return;
		}
		if (event.key === 'ArrowUp' && results.length > 0) {
			event.preventDefault();
			setActiveIndex((current) => (current <= 0 ? results.length - 1 : current - 1));
			return;
		}
		if (event.key === 'Enter' && activeIndex >= 0 && results[activeIndex]) {
			event.preventDefault();
			const target = results[activeIndex].route;
			setQuery('');
			setActiveIndex(-1);
			navigate(target);
			return;
		}
		if (event.key === 'Escape') {
			if (query.length > 0) {
				event.preventDefault();
				setQuery('');
				setActiveIndex(-1);
			} else {
				inputRef.current?.blur();
			}
		}
	};

	const activeResult = activeIndex >= 0 ? results[activeIndex] : undefined;
	const activeOptionId = activeResult ? `${listId}-option-${activeIndex}` : undefined;

	return (
		<div className={`docs-search docs-search-${variant}`} role="search" aria-label={t('docs.search.label')}>
			<label htmlFor={`${listId}-input`} className="docs-search-label">
				{t('docs.search.label')}
			</label>
			<div className="relative">
				<Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
				<input
					ref={(element) => {
						inputRef.current = element as unknown as FocusableInput | null;
					}}
					id={`${listId}-input`}
					type="search"
					value={query}
					onChange={(event) =>
						setQuery((event.target as unknown as { value: string }).value)
					}
					onKeyDown={handleKeyDown}
					placeholder={t('docs.search.placeholder')}
					className="docs-search-input"
					autoComplete="off"
					spellCheck={false}
					role="combobox"
					aria-expanded={trimmed.length > 0 && results.length > 0}
					aria-controls={trimmed.length > 0 && results.length > 0 ? listId : undefined}
					aria-autocomplete="list"
					aria-activedescendant={activeOptionId}
				/>
				<span className="docs-search-shortcut" aria-hidden="true">
					Ctrl K
				</span>
			</div>
			<p className="docs-search-hint">{t('docs.search.hint')}</p>

			{trimmed.length === 0 ? (
				<p className="docs-search-empty" role="status">
					{t('docs.search.empty', { example: t('docs.search.example') })}
				</p>
			) : results.length === 0 ? (
				<div className="docs-search-empty" role="status">
					<p className="font-semibold text-ink">{t('docs.search.noResultsTitle')}</p>
					<p className="mt-1 text-sm text-muted">
						{t('docs.search.noResultsBody', { query: trimmed })}
					</p>
				</div>
			) : (
				<>
					<p className="docs-search-count" role="status" aria-live="polite">
						{t('docs.search.resultCount', { count: results.length })}
					</p>
					<ul id={listId} role="listbox" aria-label={t('docs.search.resultsLabel')} className="docs-search-results">
						{results.map((result, index) => (
							<li
								key={result.id}
								id={`${listId}-option-${index}`}
								role="option"
								aria-selected={index === activeIndex}
								className={`docs-search-result ${index === activeIndex ? 'is-active' : ''}`}
							>
								<Link
									to={result.route}
									onClick={() => {
										setQuery('');
										setActiveIndex(-1);
									}}
									className="block"
								>
									<span className="docs-search-result-category">{result.categoryTitle}</span>
									<span className="docs-search-result-title">{result.title}</span>
									<span className="docs-search-result-excerpt">{result.excerpt}</span>
								</Link>
							</li>
						))}
					</ul>
				</>
			)}
		</div>
	);
}
