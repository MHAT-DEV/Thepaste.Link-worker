import type { ReactNode } from 'react';
import { Alert } from '../ui/Alert';

/** Backwards-compatible wrapper over the shared Alert component. */
export function FormBanner({
	tone,
	children,
}: {
	tone: 'error' | 'success';
	children: ReactNode;
}) {
	return <Alert tone={tone}>{children}</Alert>;
}
