import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { BRAND_SUFFIX, BRAND_WORD } from '../shared/app';

/**
 * Brand lockup: a layered-sheet glyph (paper pasted on paper, lit from the
 * corner) plus the wordmark. The suffix stays part of the name, not a badge.
 */
export function BrandMark() {
	const { t } = useTranslation();

	return (
		<Link
			to="/"
			aria-label={t('brand.homeLabel')}
			className="group inline-flex items-center gap-2.5 text-ink"
		>
			<span
				aria-hidden="true"
				className="relative flex size-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface/70 text-brand shadow-[var(--shadow-control)] backdrop-blur-md transition-[box-shadow,transform] duration-[var(--motion-fast)] ease-out group-hover:-translate-y-0.5 group-hover:shadow-[var(--shadow-glow)] motion-reduce:transform-none"
			>
				<svg viewBox="0 0 24 24" className="size-5" fill="none">
					<rect
						x="3.5"
						y="5.5"
						width="11"
						height="14"
						rx="2.5"
						fill="currentColor"
						opacity="0.22"
					/>
					<rect
						x="8"
						y="3.5"
						width="12.5"
						height="15"
						rx="3"
						fill="var(--surface)"
						stroke="currentColor"
						strokeWidth="1.5"
					/>
					<path
						d="M12 8.25h4.5M12 11.5h4.5M12 14.75h2.75"
						stroke="currentColor"
						strokeWidth="1.5"
						strokeLinecap="round"
					/>
					<circle cx="19" cy="18" r="2.5" fill="var(--accent)" />
				</svg>
			</span>
			<span className="inline-flex items-baseline text-[1.3rem] font-semibold leading-none tracking-[-0.04em]">
				<span>{BRAND_WORD}</span>
				<span className="text-brand">{BRAND_SUFFIX}</span>
			</span>
		</Link>
	);
}
