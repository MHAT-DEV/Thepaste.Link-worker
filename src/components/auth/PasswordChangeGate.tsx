import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../../lib/auth';

/**
 * Client-side companion to the Worker gate. The Worker remains authoritative;
 * this only puts the administrator on the dedicated form immediately.
 */
export function PasswordChangeGate({ children }: { children: ReactNode }) {
	const { status, user } = useAuth();
	const location = useLocation();

	if (
		status === 'authenticated' &&
		user?.mustChangePassword &&
		location.pathname !== '/change-password'
	) {
		return <Navigate to="/change-password" replace state={location.state} />;
	}

	return <>{children}</>;
}
