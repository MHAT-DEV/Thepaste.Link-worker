import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';

interface ConfirmDialogProps {
	open: boolean;
	title: string;
	body: string;
	confirmLabel: string;
	pendingLabel: string;
	cancelLabel: string;
	pending: boolean;
	onConfirm: () => void;
	onCancel: () => void;
}

/** Destructive confirmation built on the shared Dialog. */
export function ConfirmDialog({
	open,
	title,
	body,
	confirmLabel,
	pendingLabel,
	cancelLabel,
	pending,
	onConfirm,
	onCancel,
}: ConfirmDialogProps) {
	return (
		<Dialog
			open={open}
			title={title}
			onClose={onCancel}
			pending={pending}
			showClose={false}
			footer={
				<>
					<Button variant="secondary" onClick={onCancel} disabled={pending}>
						{cancelLabel}
					</Button>
					<Button variant="danger-solid" onClick={onConfirm} disabled={pending}>
						{pending ? pendingLabel : confirmLabel}
					</Button>
				</>
			}
		>
			<p>{body}</p>
		</Dialog>
	);
}
