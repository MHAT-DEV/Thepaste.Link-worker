import type { ReactNode } from 'react';
import { alertClass, type AlertTone } from '../../lib/ui';

export interface AlertProps {
	tone: AlertTone;
	title?: ReactNode;
	children: ReactNode;
	className?: string;
}

/**
 * Bordered status strip. Errors announce as `alert`; every other tone is a
 * polite status so screen readers hear the update without interrupting.
 */
export function Alert({ tone, title, children, className }: AlertProps) {
	const role = tone === 'error' ? 'alert' : 'status';
	return (
		<div
			role={role}
			aria-live={tone === 'error' ? undefined : 'polite'}
			className={[alertClass(tone), className].filter(Boolean).join(' ')}
		>
			{title ? <p className="font-semibold">{title}</p> : null}
			{children}
		</div>
	);
}
