import type { HTMLAttributes } from 'react';
import { badgeClass, type BadgeTone } from '../../lib/ui';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
	tone?: BadgeTone;
}

/** Compact status/label chip. Tones are semantic, never page-specific. */
export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
	return <span className={badgeClass(tone, className)} {...props} />;
}
