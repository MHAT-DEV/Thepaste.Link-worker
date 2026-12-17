import type { ReactNode } from 'react';
import { displayTitleClass, eyebrowClass, pageTitleClass } from '../../lib/ui';

export interface PageHeaderProps {
	eyebrow: string;
	title: string;
	body?: ReactNode;
	id?: string;
	actions?: ReactNode;
	size?: 'page' | 'display';
	children?: ReactNode;
}

/**
 * Route-level header: one eyebrow, one title, optional supporting copy and
 * actions. Every page uses this shape so headings never drift in scale.
 */
export function PageHeader({
	eyebrow,
	title,
	body,
	id,
	actions,
	size = 'page',
	children,
}: PageHeaderProps) {
	return (
		<header className="max-w-[60rem]">
			<p className={eyebrowClass}>{eyebrow}</p>
			<div className="mt-4 flex flex-wrap items-start justify-between gap-4">
				<div className="min-w-0">
					<h1 id={id} className={size === 'display' ? displayTitleClass : pageTitleClass}>
						{title}
					</h1>
					{body ? (
						<p className="mt-3 max-w-[64ch] text-base leading-relaxed text-muted">{body}</p>
					) : null}
				</div>
				{actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
			</div>
			{children}
		</header>
	);
}
