import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { iconButtonClass } from '../../lib/ui';

export interface DialogProps {
	open: boolean;
	title: string;
	children?: ReactNode;
	footer?: ReactNode;
	onClose: () => void;
	/** Blocks Escape/backdrop dismissal while a request is in flight. */
	pending?: boolean;
	/** Hide the header close button when the footer already offers Cancel. */
	showClose?: boolean;
	width?: 'sm' | 'md' | 'lg';
	/** Accessible label for the close button. */
	closeLabel?: string;
}

const WIDTHS = {
	sm: 'max-w-[32rem]',
	md: 'max-w-[42rem]',
	lg: 'max-w-[52rem]',
} as const;

interface KeyEventLike {
	key: string;
	shiftKey?: boolean;
	preventDefault(): void;
}

interface DocumentLike {
	activeElement?: unknown;
	addEventListener?: (type: string, listener: (event: KeyEventLike) => void) => void;
	removeEventListener?: (type: string, listener: (event: KeyEventLike) => void) => void;
}

interface FocusableList {
	focus?: () => void;
	querySelectorAll?: (selector: string) => ArrayLike<{ focus?: () => void }>;
}

const FOCUSABLE_SELECTOR =
	'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

/**
 * Modal dialog with initial focus, Escape/backdrop dismissal, a Tab focus
 * loop, and focus restored to the trigger on close.
 */
export function Dialog({
	open,
	title,
	children,
	footer,
	onClose,
	pending = false,
	showClose = true,
	width = 'sm',
	closeLabel = 'Close',
}: DialogProps) {
	const titleId = useId();
	const bodyId = useId();
	const dialogRef = useRef<HTMLDivElement | null>(null);
	const returnFocusRef = useRef<unknown>(null);
	const onCloseRef = useRef(onClose);

	useEffect(() => {
		onCloseRef.current = onClose;
	});

	useEffect(() => {
		if (!open) return;
		const scope = globalThis as unknown as {
			document?: DocumentLike & { body?: { style?: { overflow?: string } } };
		};
		const doc = scope.document;
		returnFocusRef.current = doc?.activeElement ?? null;
		const previousOverflow = doc?.body?.style?.overflow;
		if (doc?.body?.style) doc.body.style.overflow = 'hidden';
		(dialogRef.current as unknown as FocusableList | null)?.focus?.();
		return () => {
			if (doc?.body?.style) doc.body.style.overflow = previousOverflow ?? '';
			(returnFocusRef.current as { focus?: () => void } | null)?.focus?.();
		};
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const doc = (globalThis as unknown as { document?: DocumentLike }).document;
		const handleKeyDown = (event: KeyEventLike) => {
			if (event.key === 'Escape' && !pending) {
				event.preventDefault();
				onCloseRef.current();
				return;
			}
			if (event.key !== 'Tab') return;
			const dialog = dialogRef.current as unknown as FocusableList | null;
			const nodes = dialog?.querySelectorAll?.(FOCUSABLE_SELECTOR);
			const focusable = nodes ? Array.from(nodes) : [];
			if (focusable.length === 0) {
				event.preventDefault();
				return;
			}
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			const active = doc?.activeElement;
			if (event.shiftKey && active === first) {
				event.preventDefault();
				last?.focus?.();
			} else if (!event.shiftKey && active === last) {
				event.preventDefault();
				first?.focus?.();
			}
		};
		doc?.addEventListener?.('keydown', handleKeyDown);
		return () => doc?.removeEventListener?.('keydown', handleKeyDown);
	}, [open, pending]);

	if (!open) return null;

	return (
		<div
			className="tp-overlay-enter fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-overlay p-4 backdrop-blur-md sm:items-center sm:p-6"
			onMouseDown={(event) => {
				if (event.target === event.currentTarget && !pending) onClose();
			}}
		>
			<div
				ref={dialogRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={bodyId}
				tabIndex={-1}
				className={`tp-dialog-enter glass-strong relative w-full ${WIDTHS[width]} rounded-panel p-6 pt-7 focus-visible:outline-none sm:p-8`}
			>
				<div className="flex items-start justify-between gap-4">
					<h2
						id={titleId}
						className="text-xl font-semibold tracking-[-0.025em] text-ink sm:text-2xl"
					>
						{title}
					</h2>
					{showClose ? (
						<button
							type="button"
							onClick={onClose}
							disabled={pending}
							aria-label={closeLabel}
							className={`${iconButtonClass} -mr-1 -mt-1`}
						>
							<X className="size-4" aria-hidden="true" />
						</button>
					) : null}
				</div>
				<div id={bodyId} className="mt-3 text-sm leading-relaxed text-muted">
					{children}
				</div>
				{footer ? <div className="mt-6 flex flex-wrap justify-end gap-2.5">{footer}</div> : null}
			</div>
		</div>
	);
}
