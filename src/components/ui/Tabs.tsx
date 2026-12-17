import type { LucideIcon } from 'lucide-react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';

export interface TabItem {
	id: string;
	label: ReactNode;
	icon?: LucideIcon;
}

export interface TabListProps {
	items: readonly TabItem[];
	activeId: string;
	onSelect: (id: string) => void;
	/** Prefix for the tab/panel ids, shared with the panels the page renders. */
	idPrefix: string;
	label: string;
}

function focusTab(elementId: string) {
	const doc = (
		globalThis as unknown as {
			document?: { getElementById(id: string): { focus(): void } | null };
		}
	).document;
	doc?.getElementById(elementId)?.focus();
}

/**
 * Accessible tab strip: roving tabindex, Arrow/Home/End keys, and the same
 * tab ids the page uses for its panels. Presentation only; the page owns state.
 *
 * The active pill is a single element translated between equal-width slots, so
 * switching modes reads as one continuous movement instead of three repaints.
 */
export function TabList({ items, activeId, onSelect, idPrefix, label }: TabListProps) {
	const activeIndex = Math.max(
		0,
		items.findIndex((tab) => tab.id === activeId),
	);
	const indicatorStyle = {
		transform: `translateX(${activeIndex * 100}%)`,
	} as CSSProperties;

	const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
		const index = items.findIndex((tab) => tab.id === activeId);
		let nextIndex = index;
		if (event.key === 'ArrowRight') nextIndex = (index + 1) % items.length;
		else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + items.length) % items.length;
		else if (event.key === 'Home') nextIndex = 0;
		else if (event.key === 'End') nextIndex = items.length - 1;
		else return;
		event.preventDefault();
		const next = items[nextIndex];
		if (!next) return;
		onSelect(next.id);
		focusTab(`${idPrefix}-tab-${next.id}`);
	};

	return (
		<div
			role="tablist"
			aria-label={label}
			className="relative grid grid-cols-3 gap-0 rounded-pill border border-line bg-surface/60 p-1.5 shadow-[var(--shadow-inset)] backdrop-blur-xl"
		>
			<span
				aria-hidden="true"
				className="pointer-events-none absolute inset-y-1.5 left-1.5 w-[calc((100%-0.75rem)/3)] rounded-pill bg-brand shadow-[var(--shadow-glow)] transition-transform duration-[var(--motion-slow)] ease-[var(--ease-spring)] motion-reduce:transition-none"
				style={indicatorStyle}
			/>
			{items.map((tab) => {
				const selected = activeId === tab.id;
				const Icon = tab.icon;
				return (
					<button
						key={tab.id}
						id={`${idPrefix}-tab-${tab.id}`}
						type="button"
						role="tab"
						aria-selected={selected}
						aria-controls={`${idPrefix}-panel-${tab.id}`}
						tabIndex={selected ? 0 : -1}
						onClick={() => onSelect(tab.id)}
						onKeyDown={handleKeyDown}
						className={`relative z-10 inline-flex min-h-11 items-center justify-center gap-2 rounded-pill px-2 py-2 text-[0.8rem] font-semibold leading-tight transition-colors duration-[var(--motion-fast)] ease-out sm:px-4 sm:text-sm ${
							selected ? 'text-on-brand' : 'text-muted hover:text-ink'
						}`}
					>
						{Icon ? <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" /> : null}
						<span className="min-w-0">{tab.label}</span>
					</button>
				);
			})}
		</div>
	);
}
