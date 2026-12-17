import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { copyTextToClipboard } from '../../lib/clipboard';
import { buttonClass } from '../../lib/ui';

interface CopyButtonProps {
	value: string;
	label: string;
	copiedLabel: string;
	errorLabel: string;
	onError?: () => void;
	className?: string;
}

export function CopyButton({
	value,
	label,
	copiedLabel,
	errorLabel,
	onError,
	className,
}: CopyButtonProps) {
	const [copied, setCopied] = useState(false);
	const [failed, setFailed] = useState(false);

	const handleCopy = async () => {
		const ok = await copyTextToClipboard(value);
		if (!ok) {
			setCopied(false);
			setFailed(true);
			onError?.();
			return;
		}
		setFailed(false);
		setCopied(true);
		const scope = globalThis as unknown as {
			setTimeout?: (handler: () => void, timeout: number) => unknown;
		};
		scope.setTimeout?.(() => setCopied(false), 2000);
	};

	return (
		<span className="inline-flex flex-col items-start gap-1">
			<button
				type="button"
				onClick={() => void handleCopy()}
				aria-label={failed ? `${label} — ${errorLabel}` : label}
				className={[
					className ?? buttonClass('secondary', 'sm', 'min-h-10'),
					copied ? 'border-success/40 text-success' : '',
				]
					.filter(Boolean)
					.join(' ')}
			>
				<span key={copied ? 'copied' : 'copy'} className="tp-icon-pop" aria-hidden="true">
					{copied ? (
						<Check className="size-4" strokeWidth={2} />
					) : (
						<Copy className="size-4" strokeWidth={1.75} />
					)}
				</span>
				<span aria-live="polite">{copied ? copiedLabel : label}</span>
			</button>
			{failed ? <span className="text-xs font-medium text-danger">{errorLabel}</span> : null}
		</span>
	);
}
