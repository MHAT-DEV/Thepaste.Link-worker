import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { secondaryButtonClass } from '../../lib/ui';
import { PageHeader } from '../ui/PageHeader';

export function AppealShell({
	title,
	body,
	children,
	showBack = true,
}: {
	title: string;
	body: string;
	children: ReactNode;
	showBack?: boolean;
}) {
	const { t } = useTranslation();
	return (
		<section className="tp-page-enter mx-auto w-full max-w-[64rem] space-y-6 pb-20 pt-2 sm:pb-24">
			<PageHeader
				eyebrow={t('appeals.eyebrow')}
				title={title}
				body={body}
				actions={
					showBack ? (
						<Link to="/appeal" className={secondaryButtonClass}>
							<ArrowLeft className="size-4" aria-hidden="true" />
							{t('appeals.back')}
						</Link>
					) : undefined
				}
			/>
			<div className="tp-sheen rounded-panel border border-line bg-surface p-6 shadow-[var(--shadow-sheet)] sm:p-8">
				{children}
			</div>
		</section>
	);
}
