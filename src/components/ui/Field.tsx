import type {
	InputHTMLAttributes,
	ReactNode,
	SelectHTMLAttributes,
	TextareaHTMLAttributes,
} from 'react';
import {
	fieldClass,
	fieldErrorClass,
	fieldHintClass,
	labelClass,
	selectClass,
	textareaClass,
} from '../../lib/ui';

export interface FieldProps {
	label: string;
	htmlFor: string;
	hint?: ReactNode;
	error?: ReactNode;
	/** Extra content aligned to the right of the hint row (byte counters, limits). */
	counter?: ReactNode;
	children: ReactNode;
	className?: string;
}

/** Label + control + hint/error, with the ids wired for assistive technology. */
export function Field({
	label,
	htmlFor,
	hint,
	error,
	counter,
	children,
	className,
}: FieldProps) {
	const hintId = hint ? `${htmlFor}-hint` : undefined;
	const errorId = error ? `${htmlFor}-error` : undefined;
	return (
		<div className={className}>
			<label htmlFor={htmlFor} className={labelClass}>
				{label}
			</label>
			<div className="mt-2">{children}</div>
			{hint || counter ? (
				<div className="mt-1.5 flex flex-wrap items-start justify-between gap-2">
					{hint ? (
						<p id={hintId} className={fieldHintClass}>
							{hint}
						</p>
					) : (
						<span />
					)}
					{counter}
				</div>
			) : null}
			{error ? (
				<p id={errorId} role="alert" className={`mt-1.5 ${fieldErrorClass}`}>
					{error}
				</p>
			) : null}
		</div>
	);
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
	return <input className={[fieldClass, className].filter(Boolean).join(' ')} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
	return <textarea className={[textareaClass, className].filter(Boolean).join(' ')} {...props} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
	return <select className={[selectClass, className].filter(Boolean).join(' ')} {...props} />;
}

/** Field-level error without a surrounding Field (inline edit rows, API lists). */
export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
	return (
		<p id={id} role="alert" className={fieldErrorClass}>
			{children}
		</p>
	);
}
