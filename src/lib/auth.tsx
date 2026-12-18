import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
	type ReactNode,
} from 'react';
import { API_ERROR_CODES, type ApiErrorParams } from '../shared/api';
import {
	type AuthLoginInput,
	type AuthPasswordChangeData,
	type AuthPasswordChangeInput,
	type AuthRegisterInput,
	type AuthSessionData,
	type AuthUser,
} from '../shared/auth';
import {
	ApiClientError,
	changePassword as changePasswordRequest,
	fetchCurrentUser,
	loginAccount,
	logoutAccount,
	normalizeApiError,
	registerAccount,
} from './api';

export type AuthStatus = 'loading' | 'error' | 'guest' | 'authenticated';

type AuthState =
	| { status: 'loading'; errorCode: null; errorParams?: undefined }
	| { status: 'error'; errorCode: string; errorParams?: ApiErrorParams }
	| { status: 'guest'; errorCode: null; errorParams?: undefined }
	| {
			status: 'authenticated';
			user: AuthUser;
			expiresAt: string;
			errorCode: null;
			errorParams?: undefined;
	  };

export interface AuthContextValue {
	status: AuthStatus;
	user: AuthUser | null;
	expiresAt: string | null;
	errorCode: string | null;
	errorParams?: ApiErrorParams;
	retry: () => void;
	signIn: (input: AuthLoginInput) => Promise<AuthSessionData>;
	signUp: (input: AuthRegisterInput) => Promise<AuthSessionData>;
	signOut: () => Promise<void>;
	changePassword: (input: AuthPasswordChangeInput) => Promise<AuthPasswordChangeData>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
	const [state, setState] = useState<AuthState>({ status: 'loading', errorCode: null });
	const [reloadKey, setReloadKey] = useState(0);

	const retry = useCallback(() => {
		setReloadKey((value) => value + 1);
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		setState({ status: 'loading', errorCode: null });

		fetchCurrentUser(controller.signal)
			.then((session) => {
				if (controller.signal.aborted) return;
				if (session) {
					setState({
						status: 'authenticated',
						user: session.user,
						expiresAt: session.expiresAt,
						errorCode: null,
					});
				} else {
					setState({ status: 'guest', errorCode: null });
				}
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				const normalized = normalizeApiError(error);
				if (normalized.code === API_ERROR_CODES.ACCOUNT_DISABLED) {
					setState({ status: 'guest', errorCode: null });
					return;
				}
				setState({
					status: 'error',
					errorCode: normalized.code,
					errorParams: normalized.params,
				});
			});

		return () => controller.abort();
	}, [reloadKey]);

	const signIn = useCallback(async (input: AuthLoginInput): Promise<AuthSessionData> => {
		const session = await loginAccount(input);
		setState({
			status: 'authenticated',
			user: session.user,
			expiresAt: session.expiresAt,
			errorCode: null,
		});
		return session;
	}, []);

	const signUp = useCallback(async (input: AuthRegisterInput): Promise<AuthSessionData> => {
		const session = await registerAccount(input);
		setState({
			status: 'authenticated',
			user: session.user,
			expiresAt: session.expiresAt,
			errorCode: null,
		});
		return session;
	}, []);

	const signOut = useCallback(async (): Promise<void> => {
		await logoutAccount();
		setState({ status: 'guest', errorCode: null });
	}, []);

	const changePassword = useCallback(
		async (input: AuthPasswordChangeInput): Promise<AuthPasswordChangeData> => {
			const result = await changePasswordRequest(input);
			setState((previous) => {
				if (previous.status !== 'authenticated') return previous;
				// The Worker revokes every session after a mandatory initial
				// password change, including this one.
				if (previous.user.mustChangePassword) {
					return { status: 'guest', errorCode: null };
				}
				return {
					...previous,
					user: { ...previous.user, passwordChangedAt: new Date().toISOString() },
				};
			});
			return result;
		},
		[],
	);

	const value = useMemo<AuthContextValue>(
		() => ({
			status: state.status,
			user: state.status === 'authenticated' ? state.user : null,
			expiresAt: state.status === 'authenticated' ? state.expiresAt : null,
			errorCode: state.errorCode,
			errorParams: state.errorParams,
			retry,
			signIn,
			signUp,
			signOut,
			changePassword,
		}),
		[state, retry, signIn, signUp, signOut, changePassword],
	);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
	const context = useContext(AuthContext);
	if (!context) {
		throw new Error('useAuth must be used within an AuthProvider.');
	}
	return context;
}

export { ApiClientError };
