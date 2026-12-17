import { LoaderCircle } from 'lucide-react';

export interface SpinnerProps {
	label?: string;
	className?: string;
}

/** Inline busy indicator. The visible icon is hidden; the label is announced. */
export function Spinner({ label, className }: SpinnerProps) {
	return (
		<span role="status" aria-live="polite" className="inline-flex items-center gap-2">
			<LoaderCircle
				className={['size-4 motion-safe:animate-spin', className].filter(Boolean).join(' ')}
				strokeWidth={2}
				aria-hidden="true"
			/>
			{label ? <span className="text-sm text-muted">{label}</span> : null}
		</span>
	);
}
