import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { translateApiError } from '../../i18n/apiErrors';
import {
	fetchAdminUsers,
	normalizeApiError,
	updateAdminMembership,
} from '../../lib/api';
import { buttonClass, fieldClass } from '../../lib/ui';
import type {
	AdminMembershipAction,
	AdminUserListData,
	AdminUserSummary,
} from '../../shared/admin';
import { MembershipBadge } from '../auth/MembershipBadge';
import { Alert } from '../ui/Alert';
import { Spinner } from '../ui/Spinner';

type UsersState =
	| { status: 'loading' }
	| { status: 'ready'; data: AdminUserListData }
	| { status: 'error'; code: string; params?: Record<string, string | number> };

interface PendingChange {
	user: AdminUserSummary;
	action: AdminMembershipAction;
}

export function UserRoleManager() {
	const { t } = useTranslation();
	const [usersState, setUsersState] = useState<UsersState>({ status: 'loading' });
	const [searchInput, setSearchInput] = useState('');
	const [usersQuery, setUsersQuery] = useState('');
	const [pending, setPending] = useState<PendingChange | null>(null);
	const [changing, setChanging] = useState<string | null>(null);
	const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(
		null,
	);

	useEffect(() => {
		const controller = new AbortController();
		setUsersState({ status: 'loading' });
		fetchAdminUsers(usersQuery, controller.signal)
			.then((data) => {
				if (!controller.signal.aborted) setUsersState({ status: 'ready', data });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				const normalized = normalizeApiError(error);
				setUsersState({ status: 'error', code: normalized.code, params: normalized.params });
			});
		return () => controller.abort();
	}, [usersQuery]);

	const handleSearch = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setUsersQuery(searchInput.trim());
	};

	const handleConfirm = async () => {
		if (!pending) return;
		const { user, action } = pending;
		setChanging(user.id);
		setNotice(null);
		try {
			const result = await updateAdminMembership(user.id, action);
			setUsersState((previous) =>
				previous.status === 'ready'
					? {
							status: 'ready',
							data: {
								...previous.data,
								users: previous.data.users.map((entry) =>
									entry.id === user.id
										? { ...entry, membership: result.membership }
										: entry,
								),
							},
						}
					: previous,
			);
			setNotice({
				tone: 'success',
				text: t(
					action === 'promote' ? 'admin.users.promoted' : 'admin.users.demoted',
					{ username: user.username },
				),
			});
			setPending(null);
		} catch (error) {
			const normalized = normalizeApiError(error);
			setNotice({
				tone: 'error',
				text: translateApiError(t, normalized.code, normalized.params),
			});
		} finally {
			setChanging(null);
		}
	};

	return (
		<div>
			<form onSubmit={handleSearch} className="flex flex-wrap gap-2" role="search">
				<label htmlFor="admin-user-search" className="sr-only">
					{t('admin.users.searchLabel')}
				</label>
				<input
					id="admin-user-search"
					type="search"
					value={searchInput}
					onChange={(event) =>
						setSearchInput(
							(event.target as unknown as { value: string }).value,
						)
					}
					placeholder={t('admin.users.searchPlaceholder')}
					className={`${fieldClass} max-w-md flex-1`}
					maxLength={100}
				/>
				<button type="submit" className={buttonClass('secondary', 'md')}>
					{t('admin.users.search')}
				</button>
			</form>

			{notice ? (
				<p
					role={notice.tone === 'error' ? 'alert' : 'status'}
					className={`mt-4 text-sm font-medium ${notice.tone === 'error' ? 'text-danger' : 'text-success'}`}
				>
					{notice.text}
				</p>
			) : null}

			{usersState.status === 'loading' ? (
				<div className="mt-6">
					<Spinner label={t('admin.users.loading')} />
				</div>
			) : usersState.status === 'error' ? (
				<Alert tone="error">
					{translateApiError(t, usersState.code, usersState.params)}
				</Alert>
			) : usersState.data.users.length === 0 ? (
				<p className="mt-5 text-sm text-muted">{t('admin.users.empty')}</p>
			) : (
				<ul className="mt-5 divide-y divide-line" role="list">
					{usersState.data.users.map((user) => {
						const protectedUser = user.isSelf || user.membership === 'admin';
						const confirming = pending?.user.id === user.id ? pending.action : null;
						return (
							<li key={user.id} className="py-4">
								<div className="flex flex-wrap items-center justify-between gap-3">
									<div className="min-w-0">
										<div className="flex flex-wrap items-center gap-2">
											<span className="truncate font-mono text-sm font-semibold text-ink">
												@{user.username}
											</span>
											<MembershipBadge membership={user.membership} />
											{user.isSelf ? (
												<span className="text-xs text-muted">
													{t('admin.users.you')}
												</span>
											) : null}
										</div>
										<p className="mt-1 truncate text-xs text-muted">{user.email}</p>
									</div>
									{!protectedUser ? (
										<div className="flex flex-wrap gap-2">
											{user.membership === 'free' ? (
												<button
													type="button"
													onClick={() => setPending({ user, action: 'promote' })}
													disabled={changing !== null}
													className={buttonClass('secondary', 'sm')}
												>
													{t('admin.users.promote')}
												</button>
											) : (
												<button
													type="button"
													onClick={() => setPending({ user, action: 'demote' })}
													disabled={changing !== null}
													className={buttonClass('danger', 'sm')}
												>
													{t('admin.users.demote')}
												</button>
											)}
										</div>
									) : null}
								</div>
								{confirming ? (
									<div className="mt-3 rounded-card border border-line bg-sunken/60 p-3">
										<p className="text-sm text-ink">
											{t(
												confirming === 'promote'
													? 'admin.users.confirmPromote'
													: 'admin.users.confirmDemote',
												{ username: user.username },
											)}
										</p>
										<div className="mt-3 flex flex-wrap gap-2">
											<button
												type="button"
												onClick={() => void handleConfirm()}
												disabled={changing !== null}
												className={buttonClass(
													confirming === 'promote' ? 'primary' : 'danger-solid',
													'sm',
												)}
											>
												{changing === user.id
													? t('admin.users.applying')
													: t('admin.users.confirm')}
											</button>
											<button
												type="button"
												onClick={() => setPending(null)}
												disabled={changing !== null}
												className={buttonClass('ghost', 'sm')}
											>
												{t('admin.users.cancel')}
											</button>
										</div>
									</div>
								) : null}
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
