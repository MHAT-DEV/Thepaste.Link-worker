import type { ElementType, HTMLAttributes } from 'react';
import { panelClass, sheetClass, tapedSheetClass } from '../../lib/ui';

export type PanelVariant = 'flat' | 'card' | 'sheet';

export interface PanelProps extends HTMLAttributes<HTMLElement> {
	as?: 'div' | 'section' | 'article' | 'aside';
	variant?: PanelVariant;
}

const VARIANTS: Record<PanelVariant, string> = {
	flat: panelClass,
	card: sheetClass,
	sheet: tapedSheetClass,
};

/** Paper surface. One of three elevations, never an ad-hoc border/shadow pair. */
export function Panel({
	as = 'div',
	variant = 'flat',
	className,
	...props
}: PanelProps) {
	const Tag = as as ElementType;
	return <Tag className={[VARIANTS[variant], className].filter(Boolean).join(' ')} {...props} />;
}
