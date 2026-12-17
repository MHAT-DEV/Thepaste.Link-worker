import type { ButtonHTMLAttributes } from 'react';
import { buttonClass, type ButtonSize, type ButtonVariant } from '../../lib/ui';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: ButtonVariant;
	size?: ButtonSize;
}

/** Standard button. Variants and sizes come from the design system tokens. */
export function Button({
	variant = 'primary',
	size = 'md',
	className,
	type = 'button',
	...props
}: ButtonProps) {
	return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}
