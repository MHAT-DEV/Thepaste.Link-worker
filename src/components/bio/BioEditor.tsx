import {
	ArrowLeft,
	ChevronDown,
	ChevronUp,
	Eye,
	EyeOff,
	Image as ImageIcon,
	KeyRound,
	Copy,
	Pencil,
	Plus,
	RotateCw,
	Save,
	Trash2,
	Upload,
	X,
} from 'lucide-react';
import {
	useContext,
	useEffect,
	useRef,
	useState,
	type ChangeEvent,
	type FormEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { translateApiError, translateValidationIssue } from '../../i18n/apiErrors';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../shared/password';
import {
	claimBioPage,
	createBioLink,
	createBioPage,
	deleteBioAvatar,
	deleteBioLink,
	deleteBioPage,
	fetchBioLinks,
	fetchBioPages,
	normalizeApiError,
	updateBioLink,
	updateBioPage,
	uploadBioAvatar,
} from '../../lib/api';
import { AuthContext } from '../../lib/auth';
import {
	buildPublicBioPreview,
	checkAvatarFile,
	moveBioLink,
	sortedBioLinks,
	validateBioLinkDraft,
	validateBioPageDraft,
	validateBioUsernameDraft,
	withThemePreset,
	type BioLinkDraft,
	type BioPageDraft,
} from '../../lib/bio';
import {
	API_ERROR_CODES,
	type ApiErrorParams,
	type ValidationIssue,
} from '../../shared/api';
import {
	BIO_AVATAR_MAX_BYTES,
	BIO_AVATAR_TYPES,
	BIO_LINK_ICON_IDS,
	BIO_LINK_TITLE_MAX_LENGTH,
	BIO_LINK_URL_MAX_LENGTH,
	BIO_LINKS_MAX,
	BIO_PAGE_DESCRIPTION_MAX_LENGTH,
	getBioPageLimit,
	BIO_PAGE_TITLE_MAX_LENGTH,
	type BioAvatarMode,
	type BioLinkData,
	type BioLinkIconId,
	type BioPageData,
	type BioThemeConfig,
	type BioThemeId,
	type PublicBioPageData,
} from '../../shared/bio';
import { FormBanner } from '../auth/FormBanner';
import { primaryActionClass } from '../auth/AuthLayout';
import {
	dangerButtonClass,
	eyebrowClass,
	fieldClass as inputClass,
	iconButtonClass,
	secondaryButtonClass,
} from '../../lib/ui';
import { ConfirmDialog } from '../links/ConfirmDialog';
import { SharePanel } from '../share/SharePanel';
import { ItemAnalyticsPanel } from '../analytics/ItemAnalyticsPanel';
import { StatusSheet } from '../ui/StatusSheet';
import { BioIcon, BioPreview } from './BioPreview';
import { BioThemeControls, type ColorKind } from './BioThemeControls';

export interface BioEditorInitialData {
	page: BioPageData;
	links: BioLinkData[];
}

interface BioEditorProps {
	/** Optional prefilled real data for tests and previews. Production mounts fetch from the API. */
	initialData?: BioEditorInitialData;
}

type LoadState =
	| { status: 'loading' }
	| { status: 'error'; code: string; params?: ApiErrorParams }
	| { status: 'empty' }
	| { status: 'ready' };

interface Notice {
	tone: 'success' | 'error';
	text: string;
}

function pageToDraft(page: BioPageData): BioPageDraft {
	return {
		title: page.title,
		description: page.description,
		theme: page.theme,
		background: page.background,
		textColor: page.textColor,
		accentColor: page.accentColor,
	};
}

function initialDraft(): BioPageDraft {
	return {
		title: '',
		description: '',
		...withThemePreset('minimal'),
	};
}

function fieldErrorText(
	t: ReturnType<typeof useTranslation>['t'],
	issues: readonly ValidationIssue[],
	path: string,
): string | undefined {
	const issue = issues.find((entry) => entry.path === path);
	return issue ? translateValidationIssue(t, issue) : undefined;
}

export function BioEditor({ initialData }: BioEditorProps) {
	const { t } = useTranslation();
	const auth = useContext(AuthContext);
	const isMember = auth?.status === 'authenticated';
	const showGuestCreateFields = !isMember;
	const hasInitialData = initialData !== undefined;

	const [loadState, setLoadState] = useState<LoadState>(
		hasInitialData ? { status: 'ready' } : { status: 'loading' },
	);
	const [reloadKey, setReloadKey] = useState(0);
	const [pages, setPages] = useState<BioPageData[]>(initialData ? [initialData.page] : []);
	const [pageLimit, setPageLimit] = useState<number | null>(
		getBioPageLimit(isMember ? 'member' : 'guest', auth?.user?.membership ?? 'free'),
	);
	const showCreateUsernameField = !isMember || pages.length > 0;
	const [createModalOpen, setCreateModalOpen] = useState(false);
	const createDialogRef = useRef<HTMLDivElement | null>(null);
	const createTriggerRef = useRef<HTMLButtonElement | null>(null);
	const [pageSwitching, setPageSwitching] = useState(false);
	const [page, setPage] = useState<BioPageData | null>(initialData?.page ?? null);
	const [avatarMode, setAvatarMode] = useState<BioAvatarMode>(
		initialData?.page.avatarMode ?? 'custom',
	);
	const [passwordDraft, setPasswordDraft] = useState('');
	const [passwordBusy, setPasswordBusy] = useState(false);
	const [passwordError, setPasswordError] = useState<string | null>(null);
	const [links, setLinks] = useState<BioLinkData[]>(
		initialData ? sortedBioLinks(initialData.links) : [],
	);
	const [draft, setDraft] = useState<BioPageDraft>(
		initialData ? pageToDraft(initialData.page) : initialDraft(),
	);
	const [pageIssues, setPageIssues] = useState<ValidationIssue[]>([]);
	const [notice, setNotice] = useState<Notice | null>(null);
	const [saving, setSaving] = useState(false);

	const [avatarBusy, setAvatarBusy] = useState(false);
	const [avatarError, setAvatarError] = useState<string | null>(null);
	const [avatarPreviewFailed, setAvatarPreviewFailed] = useState(false);

	const [deleteOpen, setDeleteOpen] = useState(false);
	const [deletePending, setDeletePending] = useState(false);

	// Create-page state (shown when the principal has no bio page yet).
	const [createTitle, setCreateTitle] = useState('');
	const [createUsername, setCreateUsername] = useState('');
	const [createDescription, setCreateDescription] = useState('');
	const [createPassword, setCreatePassword] = useState('');
	const [createStyle, setCreateStyle] = useState<BioThemeConfig>(() =>
		withThemePreset('minimal'),
	);
	const [createIssues, setCreateIssues] = useState<ValidationIssue[]>([]);
	const [creating, setCreating] = useState(false);
	const [createError, setCreateError] = useState<string | null>(null);

	// Explicit guest-to-member claim state.
	const [claiming, setClaiming] = useState(false);
	const [claimError, setClaimError] = useState<string | null>(null);

	// Add-link state.
	const [newLink, setNewLink] = useState<BioLinkDraft>({
		title: '',
		destinationUrl: '',
		icon: 'link',
		isActive: true,
	});
	const [newLinkIssues, setNewLinkIssues] = useState<ValidationIssue[]>([]);
	const [newLinkError, setNewLinkError] = useState<string | null>(null);
	const [addingLink, setAddingLink] = useState(false);

	// Edit-link state.
	const [editingId, setEditingId] = useState<string | null>(null);
	const [editDraft, setEditDraft] = useState<BioLinkDraft | null>(null);
	const [editIssues, setEditIssues] = useState<ValidationIssue[]>([]);
	const [editError, setEditError] = useState<string | null>(null);
	const [linkBusyId, setLinkBusyId] = useState<string | null>(null);

	// Delete-link state.
	const [deleteLinkTarget, setDeleteLinkTarget] = useState<BioLinkData | null>(null);
	const [deleteLinkPending, setDeleteLinkPending] = useState(false);

	const closeCreateModal = () => {
		if (creating) return;
		setCreateModalOpen(false);
		setCreateIssues([]);
		setCreateError(null);
		const trigger = createTriggerRef.current as unknown as { focus?: () => void } | null;
		trigger?.focus?.();
	};

	useEffect(() => {
		if (!createModalOpen) return;
		const scope = globalThis as unknown as {
			addEventListener?: (type: string, listener: (event: { key: string }) => void) => void;
			removeEventListener?: (
				type: string,
				listener: (event: { key: string }) => void,
			) => void;
		};
		const handleKeyDown = (event: { key: string }) => {
			if (event.key === 'Escape' && !creating) {
				setCreateModalOpen(false);
				setCreateIssues([]);
				setCreateError(null);
				const trigger = createTriggerRef.current as unknown as { focus?: () => void } | null;
				trigger?.focus?.();
			}
		};
		scope.addEventListener?.('keydown', handleKeyDown);
		const dialog = createDialogRef.current as unknown as { focus?: () => void } | null;
		dialog?.focus?.();
		return () => scope.removeEventListener?.('keydown', handleKeyDown);
	}, [createModalOpen, creating]);

	useEffect(() => {
		if (hasInitialData) return;
		const controller = new AbortController();
		setLoadState({ status: 'loading' });

		const load = async () => {
			try {
				const loaded = await fetchBioPages(controller.signal);
				if (controller.signal.aborted) return;
				setPages(loaded.pages);
				setPageLimit(loaded.limit);
				const first = loaded.pages[0];
				if (!first) {
					setPage(null);
					setDraft(initialDraft());
					setLinks([]);
					setLoadState({ status: 'empty' });
					return;
				}
				const loadedLinks = await fetchBioLinks(first.id, controller.signal);
				if (controller.signal.aborted) return;
				setPage(first);
				setDraft(pageToDraft(first));
				setAvatarMode(first.avatarMode);
				setLinks(sortedBioLinks(loadedLinks.links));
				setPageIssues([]);
				setLoadState({ status: 'ready' });
			} catch (error) {
				if (controller.signal.aborted) return;
				const normalized = normalizeApiError(error);
				if (normalized.code === API_ERROR_CODES.BIO_NOT_FOUND) {
					setPage(null);
					setDraft(initialDraft());
					setLinks([]);
					setLoadState({ status: 'empty' });
					return;
				}
				setLoadState({
					status: 'error',
					code: normalized.code,
					params: normalized.params,
				});
			}
		};

		void load();
		return () => controller.abort();
	}, [reloadKey, hasInitialData]);

	useEffect(() => {
		setAvatarPreviewFailed(false);
	}, [page?.avatarUrl]);

	const translateError = (error: unknown): string => {
		const normalized = normalizeApiError(error);
		if (normalized.code === API_ERROR_CODES.VALIDATION_FAILED && normalized.issues?.[0]) {
			return translateValidationIssue(t, normalized.issues[0]);
		}
		return translateApiError(t, normalized.code, normalized.params);
	};

	const updateDraftField = (field: 'title' | 'description', value: string) => {
		setDraft((current) => ({ ...current, [field]: value }));
		setPageIssues((current) => current.filter((issue) => issue.path !== field));
		setNotice(null);
	};

	const handleThemeChange = (theme: BioThemeId) => {
		setDraft((current) => ({ ...current, ...withThemePreset(theme) }));
		setNotice(null);
	};

	const handleColorChange = (kind: ColorKind, value: string) => {
		setDraft((current) => ({ ...current, [kind]: value }));
		setNotice(null);
	};

	const handleCreateStyleThemeChange = (theme: BioThemeId) => {
		setCreateStyle(withThemePreset(theme));
		setNotice(null);
	};

	const handleCreateStyleColorChange = (kind: ColorKind, value: string) => {
		setCreateStyle((current) => ({ ...current, [kind]: value }));
		setNotice(null);
	};

	const handleCreatePage = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setNotice(null);
		setCreateError(null);
		setClaimError(null);
		const createDraft: BioPageDraft = {
			title: createTitle,
			description: createDescription,
			...createStyle,
		};
		const issues = [
			...validateBioPageDraft(createDraft),
			...(showCreateUsernameField ? validateBioUsernameDraft(createUsername) : []),
			...(createPassword.length > 0 && createPassword.length < PASSWORD_MIN_LENGTH
				? [{ path: 'password', code: 'TOO_SHORT', params: { min: PASSWORD_MIN_LENGTH } }]
				: []),
		];
		setCreateIssues(issues);
		if (issues.length > 0) return;

		setCreating(true);
		try {
			const created = await createBioPage({
				title: createDraft.title.trim(),
				description: createDraft.description.trim(),
				...(showCreateUsernameField
					? { username: createUsername.trim().toLowerCase() }
					: {}),
				...(createPassword.length > 0 ? { password: createPassword } : {}),
				...createStyle,
			});
			setCreatePassword('');
			setCreateTitle('');
			setCreateUsername('');
			setCreateDescription('');
			setCreateStyle(withThemePreset('minimal'));
			setCreateIssues([]);
			setCreateError(null);
			setPages((current) => [...current, created]);
			setPage(created);
			setDraft(pageToDraft(created));
			setAvatarMode(created.avatarMode);
			setLinks([]);
			setPageIssues([]);
			setCreateModalOpen(false);
			setLoadState({ status: 'ready' });
			setNotice({ tone: 'success', text: t('bio.editor.createSuccess') });
		} catch (error) {
			const normalized = normalizeApiError(error);
			if (
				normalized.code === API_ERROR_CODES.VALIDATION_FAILED &&
				normalized.issues &&
				normalized.issues.length > 0
			) {
				setCreateIssues(normalized.issues);
			} else {
				setCreateError(translateApiError(t, normalized.code, normalized.params));
			}
		} finally {
			setCreating(false);
		}
	};

	const handleClaimPage = async () => {
		setNotice(null);
		setClaimError(null);
		setClaiming(true);
		try {
			const claimed = await claimBioPage();
			const loadedLinks = await fetchBioLinks(claimed.id);
			setPages([claimed]);
			setPage(claimed);
			setDraft(pageToDraft(claimed));
			setAvatarMode(claimed.avatarMode);
			setLinks(sortedBioLinks(loadedLinks.links));
			setPageIssues([]);
			setLoadState({ status: 'ready' });
			setNotice({ tone: 'success', text: t('bio.editor.claim.success') });
		} catch (error) {
			setClaimError(translateError(error));
		} finally {
			setClaiming(false);
		}
	};

	const handleSavePage = async (nextPublished?: boolean) => {
		if (!page) return;
		setNotice(null);
		const issues = validateBioPageDraft(draft);
		setPageIssues(issues);
		if (issues.length > 0) return;

		setSaving(true);
		try {
			const updated = await updateBioPage(page.id, {
				title: draft.title.trim(),
				description: draft.description.trim(),
				theme: draft.theme,
				background: draft.background,
				textColor: draft.textColor,
				accentColor: draft.accentColor,
				...(nextPublished !== undefined ? { isPublished: nextPublished } : {}),
			});
			setPages((current) =>
				current.map((entry) => (entry.id === updated.id ? updated : entry)),
			);
			setPage(updated);
			setDraft(pageToDraft(updated));
			setPageIssues([]);
			setNotice({
				tone: 'success',
				text: t(
					nextPublished === undefined
						? 'bio.editor.savedSuccess'
						: nextPublished
							? 'bio.editor.publishedSuccess'
							: 'bio.editor.unpublishedSuccess',
				),
			});
		} catch (error) {
			const normalized = normalizeApiError(error);
			if (
				normalized.code === API_ERROR_CODES.VALIDATION_FAILED &&
				normalized.issues &&
				normalized.issues.length > 0
			) {
				setPageIssues(normalized.issues);
			} else {
				setNotice({
					tone: 'error',
					text: translateApiError(t, normalized.code, normalized.params),
				});
			}
		} finally {
			setSaving(false);
		}
	};

	const handleConfirmDeletePage = async () => {
		if (!page) return;
		setDeletePending(true);
		setNotice(null);
		try {
			await deleteBioPage(page.id);
			setDeleteOpen(false);
			const remaining = pages.filter((entry) => entry.id !== page.id);
			setPages(remaining);
			const next = remaining[0] ?? null;
			if (next) {
				const loadedLinks = await fetchBioLinks(next.id);
				setPage(next);
				setDraft(pageToDraft(next));
				setAvatarMode(next.avatarMode);
				setLinks(sortedBioLinks(loadedLinks.links));
				setLoadState({ status: 'ready' });
			} else {
				setPage(null);
				setLinks([]);
				setDraft(initialDraft());
				setCreateTitle('');
				setCreateUsername('');
				setCreateDescription('');
				setCreatePassword('');
				setCreateStyle(withThemePreset('minimal'));
				setCreateIssues([]);
				setCreateError(null);
				setClaimError(null);
				setLoadState({ status: 'empty' });
			}
			setNotice({ tone: 'success', text: t('bio.editor.deleteSuccess') });
		} catch (error) {
			setDeleteOpen(false);
			setNotice({ tone: 'error', text: translateError(error) });
		} finally {
			setDeletePending(false);
		}
	};

	const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
		const input = event.currentTarget as unknown as {
			files?: ArrayLike<{ type: string; size: number }> | null;
			value: string;
		};
		const file = input.files?.[0];
		input.value = '';
		if (!file || !page) return;
		setAvatarError(null);
		setNotice(null);

		const check = checkAvatarFile(file, BIO_AVATAR_MAX_BYTES, BIO_AVATAR_TYPES);
		if (!check.ok) {
			setAvatarError(
				check.kind === 'type'
					? t('bio.editor.avatar.invalidType')
					: t('bio.editor.avatar.tooLarge', {
							maxMb: BIO_AVATAR_MAX_BYTES / (1024 * 1024),
						}),
			);
			return;
		}

		setAvatarBusy(true);
		try {
			const updated = await uploadBioAvatar(page.id, file as unknown as Blob);
			setPages((current) =>
				current.map((entry) => (entry.id === updated.id ? updated : entry)),
			);
			setPage(updated);
			setAvatarMode(updated.avatarMode);
			setNotice({ tone: 'success', text: t('bio.editor.avatar.uploadSuccess') });
		} catch (error) {
			const normalized = normalizeApiError(error);
			if (normalized.code === API_ERROR_CODES.VALIDATION_FAILED && normalized.issues?.[0]) {
				setAvatarError(translateValidationIssue(t, normalized.issues[0]));
			} else {
				setAvatarError(translateApiError(t, normalized.code, normalized.params));
			}
		} finally {
			setAvatarBusy(false);
		}
	};

	const handleRemoveAvatar = async () => {
		if (!page || avatarBusy) return;
		setAvatarError(null);
		setNotice(null);
		setAvatarBusy(true);
		try {
			const updated = await deleteBioAvatar(page.id);
			setPages((current) =>
				current.map((entry) => (entry.id === updated.id ? updated : entry)),
			);
			setPage(updated);
			setAvatarMode(updated.avatarMode);
			setNotice({ tone: 'success', text: t('bio.editor.avatar.removeSuccess') });
		} catch (error) {
			setAvatarError(translateError(error));
		} finally {
			setAvatarBusy(false);
		}
	};

	const handleSelectPage = async (target: BioPageData) => {
		if (pageSwitching || target.id === page?.id) return;
		setPageSwitching(true);
		setNotice(null);
		try {
			const loadedLinks = await fetchBioLinks(target.id);
			setPage(target);
			setDraft(pageToDraft(target));
			setAvatarMode(target.avatarMode);
			setAvatarPreviewFailed(false);
			setLinks(sortedBioLinks(loadedLinks.links));
			setPageIssues([]);
			setEditingId(null);
			setEditDraft(null);
			setNewLinkError(null);
			setNewLinkIssues([]);
		} catch (error) {
			setNotice({ tone: 'error', text: translateError(error) });
		} finally {
			setPageSwitching(false);
		}
	};

	const handleAvatarModeChange = async (mode: BioAvatarMode) => {
		if (!page || avatarBusy || mode === avatarMode) return;
		setAvatarBusy(true);
		setAvatarError(null);
		setNotice(null);
		try {
			const updated = await updateBioPage(page.id, { avatarMode: mode });
			setPages((current) =>
				current.map((entry) => (entry.id === updated.id ? updated : entry)),
			);
			setPage(updated);
			setAvatarMode(updated.avatarMode);
			setAvatarPreviewFailed(false);
			setNotice({
				tone: 'success',
				text: t(
					mode === 'account'
						? 'bio.editor.avatar.modeAccountSuccess'
						: 'bio.editor.avatar.modeCustomSuccess',
				),
			});
		} catch (error) {
			setAvatarError(translateError(error));
		} finally {
			setAvatarBusy(false);
		}
	};

	const handleSavePassword = async () => {
		if (!page || passwordBusy || passwordDraft.length === 0) return;
		setPasswordBusy(true);
		setPasswordError(null);
		setNotice(null);
		try {
			const updated = await updateBioPage(page.id, { password: passwordDraft });
			setPages((current) =>
				current.map((entry) => (entry.id === updated.id ? updated : entry)),
			);
			setPage(updated);
			setPasswordDraft('');
			setNotice({ tone: 'success', text: t('bio.editor.password.setSuccess') });
		} catch (error) {
			setPasswordError(translateError(error));
		} finally {
			setPasswordBusy(false);
		}
	};

	const handleRemovePassword = async () => {
		if (!page || passwordBusy) return;
		setPasswordBusy(true);
		setPasswordError(null);
		setNotice(null);
		try {
			const updated = await updateBioPage(page.id, { clearPassword: true });
			setPages((current) =>
				current.map((entry) => (entry.id === updated.id ? updated : entry)),
			);
			setPage(updated);
			setPasswordDraft('');
			setNotice({ tone: 'success', text: t('bio.editor.password.removeSuccess') });
		} catch (error) {
			setPasswordError(translateError(error));
		} finally {
			setPasswordBusy(false);
		}
	};

	const replaceLink = (updated: BioLinkData) => {
		setLinks((current) =>
			sortedBioLinks(current.map((link) => (link.id === updated.id ? updated : link))),
		);
	};

	const handleAddLink = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setNotice(null);
		setNewLinkError(null);
		const issues = validateBioLinkDraft(newLink);
		setNewLinkIssues(issues);
		if (issues.length > 0) return;

		if (!canAddMoreLinks) {
			setNewLinkError(t('bio.editor.links.limitReached', { max: BIO_LINKS_MAX }));
			return;
		}

		setAddingLink(true);
		try {
			if (!page) throw new Error('No bio page selected');
			const created = await createBioLink(page.id, {
				title: newLink.title.trim(),
				destinationUrl: newLink.destinationUrl.trim(),
				icon: newLink.icon,
				isActive: newLink.isActive,
			});
			setLinks((current) => sortedBioLinks([...current, created]));
			setNewLink({ title: '', destinationUrl: '', icon: 'link', isActive: true });
			setNewLinkIssues([]);
			setNotice({ tone: 'success', text: t('bio.editor.links.addSuccess') });
		} catch (error) {
			const normalized = normalizeApiError(error);
			if (
				normalized.code === API_ERROR_CODES.VALIDATION_FAILED &&
				normalized.issues &&
				normalized.issues.length > 0
			) {
				setNewLinkIssues(normalized.issues);
				if (normalized.issues.some((issue) => issue.path === 'links')) {
					setNewLinkError(translateValidationIssue(t, normalized.issues[0]));
				}
			} else {
				setNewLinkError(translateApiError(t, normalized.code, normalized.params));
			}
		} finally {
			setAddingLink(false);
		}
	};

	const startEditingLink = (link: BioLinkData) => {
		setEditingId(link.id);
		setEditDraft({
			title: link.title,
			destinationUrl: link.destinationUrl,
			icon: link.icon,
			isActive: link.isActive,
		});
		setEditIssues([]);
		setEditError(null);
		setNotice(null);
	};

	const cancelEditingLink = () => {
		setEditingId(null);
		setEditDraft(null);
		setEditIssues([]);
		setEditError(null);
	};

	const handleSaveEdit = async (event: FormEvent<HTMLFormElement>, linkId: string) => {
		event.preventDefault();
		if (!editDraft) return;
		setNotice(null);
		setEditError(null);
		const issues = validateBioLinkDraft(editDraft);
		setEditIssues(issues);
		if (issues.length > 0) return;

		setLinkBusyId(linkId);
		try {
			if (!page) throw new Error('No bio page selected');
			const updated = await updateBioLink(page.id, linkId, {
				title: editDraft.title.trim(),
				destinationUrl: editDraft.destinationUrl.trim(),
				icon: editDraft.icon,
				isActive: editDraft.isActive,
			});
			replaceLink(updated);
			setEditingId(null);
			setEditDraft(null);
			setEditIssues([]);
			setNotice({ tone: 'success', text: t('bio.editor.links.editSuccess') });
		} catch (error) {
			const normalized = normalizeApiError(error);
			if (
				normalized.code === API_ERROR_CODES.VALIDATION_FAILED &&
				normalized.issues &&
				normalized.issues.length > 0
			) {
				setEditIssues(normalized.issues);
			} else {
				setEditError(translateApiError(t, normalized.code, normalized.params));
			}
		} finally {
			setLinkBusyId(null);
		}
	};

	const handleToggleLink = async (link: BioLinkData) => {
		if (!page) return;
		setNotice(null);
		setLinkBusyId(link.id);
		try {
			const updated = await updateBioLink(page.id, link.id, { isActive: !link.isActive });
			replaceLink(updated);
			setNotice({
				tone: 'success',
				text: t(updated.isActive ? 'bio.editor.links.enabledSuccess' : 'bio.editor.links.disabledSuccess'),
			});
		} catch (error) {
			setNotice({ tone: 'error', text: translateError(error) });
		} finally {
			setLinkBusyId(null);
		}
	};

	const handleMoveLink = async (link: BioLinkData, direction: 'up' | 'down') => {
		if (!page) return;
		const next = moveBioLink(sortedBioLinks(links), link.id, direction);
		if (!next) return;
		const targetIndex = next.findIndex((entry) => entry.id === link.id);
		if (targetIndex < 0) return;

		setNotice(null);
		setLinkBusyId(link.id);
		try {
			const updated = await updateBioLink(page.id, link.id, { sortOrder: targetIndex });
			setLinks(sortedBioLinks(next.map((entry) => (entry.id === updated.id ? updated : entry))));
			setNotice({ tone: 'success', text: t('bio.editor.links.reorderSuccess') });
		} catch (error) {
			setNotice({ tone: 'error', text: translateError(error) });
		} finally {
			setLinkBusyId(null);
		}
	};

	const handleConfirmDeleteLink = async () => {
		if (!deleteLinkTarget || !page) return;
		const target = deleteLinkTarget;
		setDeleteLinkPending(true);
		setNotice(null);
		try {
			await deleteBioLink(page.id, target.id);
			setLinks(
				sortedBioLinks(links.filter((link) => link.id !== target.id)).map((link, index) => ({
					...link,
					sortOrder: index,
				})),
			);
			setDeleteLinkTarget(null);
			setNotice({ tone: 'success', text: t('bio.editor.links.deleteSuccess') });
		} catch (error) {
			setDeleteLinkTarget(null);
			setNotice({ tone: 'error', text: translateError(error) });
		} finally {
			setDeleteLinkPending(false);
		}
	};

	if (loadState.status === 'loading') {
		return (
			<StatusSheet
				eyebrow={t('bio.editor.eyebrow')}
				title={t('bio.editor.loadingTitle')}
				body={t('bio.editor.loading')}
				loading
			/>
		);
	}

	if (loadState.status === 'error') {
		return (
			<StatusSheet
				eyebrow={t('bio.editor.eyebrow')}
				title={t('bio.editor.loadErrorTitle')}
				body={translateApiError(t, loadState.code, loadState.params)}
				tone="error"
				action={
					<>
						<button
							type="button"
							onClick={() => setReloadKey((value) => value + 1)}
							className={primaryActionClass}
						>
							<RotateCw className="size-4" aria-hidden="true" />
							{t('bio.editor.retry')}
						</button>
						<Link to={isMember ? '/dashboard' : '/bio/manage'} className={secondaryButtonClass}>
							<ArrowLeft className="size-4" aria-hidden="true" />
							{isMember
								? t('bio.editor.backToDashboard')
								: t('bio.editor.backToManagement')}
						</Link>
					</>
				}
			/>
		);
	}

	if (loadState.status === 'empty' || createModalOpen) {
		return (
			<section className="space-y-8 pb-20 sm:space-y-10 sm:pb-24 lg:pb-28">
				<header className="max-w-[56rem]">
					<p className={eyebrowClass}>
						{t('bio.editor.eyebrow')}
					</p>
					<h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.045em] text-ink sm:text-5xl">
						{t('bio.editor.emptyTitle')}
					</h1>
					<p className="mt-4 max-w-[56ch] text-lg leading-relaxed text-muted">
						{t('bio.editor.emptyBody')}
					</p>
					<div className="mt-6 flex flex-wrap items-center gap-3">
						<Link to={isMember ? '/dashboard' : '/bio/manage'} className={secondaryButtonClass}>
							<ArrowLeft className="size-4" aria-hidden="true" />
							{isMember
								? t('bio.editor.backToDashboard')
								: t('bio.editor.backToManagement')}
						</Link>
						<button
							ref={createTriggerRef}
							type="button"
							onClick={() => {
								setCreateIssues([]);
								setCreateError(null);
								setCreateModalOpen(true);
							}}
							disabled={creating || (pageLimit !== null && pages.length >= pageLimit)}
							className={`${primaryActionClass} min-h-11 disabled:cursor-not-allowed disabled:opacity-50`}
						>
							<Plus className="mr-2 size-4" aria-hidden="true" />
							{t('bio.editor.create.open')}
						</button>
					</div>
				</header>

				{notice ? <FormBanner tone={notice.tone}>{notice.text}</FormBanner> : null}

				{createModalOpen ? (
					<div
						className="tp-overlay-enter fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-overlay p-4 backdrop-blur-md sm:p-8"
						onMouseDown={(event) => {
							if (event.target === event.currentTarget) closeCreateModal();
						}}
					>
						<div
							ref={createDialogRef}
							role="dialog"
							aria-modal="true"
							aria-labelledby="bio-create-modal-title"
							tabIndex={-1}
							className="tp-dialog-enter glass-strong relative w-full max-w-[52rem] rounded-panel p-6 pt-8 shadow-[var(--shadow-dialog)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus sm:p-8"
						>
					<button
						type="button"
						onClick={closeCreateModal}
						disabled={creating}
						aria-label={t('bio.editor.create.close')}
						className={`${iconButtonClass} absolute right-4 top-4`}
					>
						<X className="size-4" aria-hidden="true" />
					</button>
					<p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand">
						{t('bio.editor.create.eyebrow')}
					</p>
					<h2
						id="bio-create-modal-title"
						className="mt-2 text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl"
					>
						{t('bio.editor.create.title')}
					</h2>
					<p className="mt-3 max-w-[56ch] text-sm leading-relaxed text-muted">
						{t('bio.editor.create.body')}
					</p>
					<p className="mt-2 font-mono text-xs text-muted">
						{t(
							showGuestCreateFields
								? 'bio.editor.create.guestUrlNote'
								: 'bio.editor.create.urlNote',
						)}
					</p>
					{showGuestCreateFields ? (
						<p className="mt-2 max-w-[56ch] text-sm leading-relaxed text-muted">
							{t('bio.editor.create.guestNote')}
						</p>
					) : null}

					<form
						noValidate
						aria-label={t('bio.editor.create.formLabel')}
						aria-busy={creating}
						onSubmit={(event) => void handleCreatePage(event)}
						className="mt-6 space-y-5"
					>
						{createError ? <FormBanner tone="error">{createError}</FormBanner> : null}

						{showCreateUsernameField ? (
							<div>
								<label
									htmlFor="bio-create-username"
									className="block text-sm font-semibold text-ink"
								>
									{t('bio.editor.create.usernameLabel')}
								</label>
								<input
									id="bio-create-username"
									type="text"
									value={createUsername}
									onChange={(event) => {
										setCreateUsername(
											(event.target as unknown as { value: string }).value,
										);
										setCreateIssues((current) =>
											current.filter((issue) => issue.path !== 'username'),
										);
										setCreateError(null);
									}}
									placeholder={t('bio.editor.create.usernamePlaceholder')}
									maxLength={24}
									autoCapitalize="none"
									autoCorrect="off"
									spellCheck={false}
									required
									disabled={creating}
									aria-invalid={
										fieldErrorText(t, createIssues, 'username') ? true : undefined
									}
									aria-describedby={
										fieldErrorText(t, createIssues, 'username')
											? 'bio-create-username-error'
											: 'bio-create-username-hint'
									}
									className={`mt-2 ${inputClass}`}
								/>
								<p id="bio-create-username-hint" className="mt-1 text-xs text-muted">
									{t('bio.editor.create.usernameHint')}
								</p>
								{fieldErrorText(t, createIssues, 'username') ? (
									<p
										id="bio-create-username-error"
										className="mt-1.5 text-sm font-medium text-danger"
									>
										{fieldErrorText(t, createIssues, 'username')}
									</p>
								) : null}
							</div>
						) : null}

						<div>
							<label htmlFor="bio-create-title" className="block text-sm font-semibold text-ink">
								{t('bio.editor.profile.titleLabel')}
							</label>
							<input
								id="bio-create-title"
								type="text"
								value={createTitle}
								onChange={(event) => {
									setCreateTitle((event.target as unknown as { value: string }).value);
									setCreateIssues((current) =>
										current.filter((issue) => issue.path !== 'title'),
									);
									setCreateError(null);
								}}
								placeholder={t('bio.editor.profile.titlePlaceholder')}
								maxLength={BIO_PAGE_TITLE_MAX_LENGTH}
								required
								disabled={creating}
								aria-invalid={
									fieldErrorText(t, createIssues, 'title') ? true : undefined
								}
								aria-describedby={
									fieldErrorText(t, createIssues, 'title') ? 'bio-create-title-error' : undefined
								}
								className={`mt-2 ${inputClass}`}
							/>
							{fieldErrorText(t, createIssues, 'title') ? (
								<p
									id="bio-create-title-error"
									className="mt-1.5 text-sm font-medium text-danger"
								>
									{fieldErrorText(t, createIssues, 'title')}
								</p>
							) : null}
						</div>

						<div>
							<label
								htmlFor="bio-create-description"
								className="block text-sm font-semibold text-ink"
							>
								{t('bio.editor.profile.descriptionLabel')}
							</label>
							<textarea
								id="bio-create-description"
								value={createDescription}
								onChange={(event) => {
									setCreateDescription(
										(event.target as unknown as { value: string }).value,
									);
									setCreateIssues((current) =>
										current.filter((issue) => issue.path !== 'description'),
									);
									setCreateError(null);
								}}
								placeholder={t('bio.editor.profile.descriptionPlaceholder')}
								rows={3}
								maxLength={BIO_PAGE_DESCRIPTION_MAX_LENGTH}
								disabled={creating}
								aria-invalid={
									fieldErrorText(t, createIssues, 'description') ? true : undefined
								}
								className={`mt-2 min-h-24 resize-y ${inputClass}`}
							/>
							<p className="mt-1 text-xs text-muted">
								{t('bio.editor.profile.descriptionCount', {
									count: createDescription.length,
									max: BIO_PAGE_DESCRIPTION_MAX_LENGTH,
								})}
							</p>
							{fieldErrorText(t, createIssues, 'description') ? (
								<p className="mt-1.5 text-sm font-medium text-danger">
									{fieldErrorText(t, createIssues, 'description')}
								</p>
							) : null}
						</div>

						<div>
							<label htmlFor="bio-create-password" className="block text-sm font-semibold text-ink">
								{t('bio.editor.password.createLabel')}
							</label>
							<input
								id="bio-create-password"
								type="password"
								autoComplete="new-password"
								value={createPassword}
								onChange={(event) => {
									setCreatePassword(
										(event.target as unknown as { value: string }).value,
									);
									setCreateIssues((current) =>
										current.filter((issue) => issue.path !== 'password'),
									);
									setCreateError(null);
								}}
								disabled={creating}
								minLength={PASSWORD_MIN_LENGTH}
								maxLength={PASSWORD_MAX_LENGTH}
								aria-describedby="bio-create-password-hint"
								aria-invalid={
									fieldErrorText(t, createIssues, 'password') ? true : undefined
								}
								className={`mt-2 ${inputClass}`}
							/>
							<p id="bio-create-password-hint" className="mt-1 text-xs text-muted">
								{t('bio.editor.password.createHint')}
							</p>
							{fieldErrorText(t, createIssues, 'password') ? (
								<p role="alert" className="mt-1.5 text-sm font-medium text-danger">
									{fieldErrorText(t, createIssues, 'password')}
								</p>
							) : null}
						</div>

						<BioThemeControls
							theme={createStyle.theme}
							background={createStyle.background}
							textColor={createStyle.textColor}
							accentColor={createStyle.accentColor}
							disabled={creating}
							onThemeChange={handleCreateStyleThemeChange}
							onColorChange={handleCreateStyleColorChange}
						/>

						<div className="flex flex-col gap-3 sm:flex-row sm:items-center">
							<button
								type="submit"
								disabled={creating}
								className={`${primaryActionClass} w-full sm:w-auto`}
							>
								<Plus className="mr-2 size-4" aria-hidden="true" />
								{creating ? t('bio.editor.create.submitting') : t('bio.editor.create.submit')}
							</button>
							<button
								type="button"
								onClick={closeCreateModal}
								disabled={creating}
								className={secondaryButtonClass}
							>
								{t('bio.editor.create.cancel')}
							</button>
						</div>
					</form>
						</div>
					</div>
				) : null}

				{isMember ? (
					<div className="relative max-w-[52rem] rounded-card border border-dashed border-line-strong bg-paper p-6 sm:p-8">
						<h2 className="text-xl font-bold tracking-[-0.03em] text-ink sm:text-2xl">
							{t('bio.editor.claim.title')}
						</h2>
						<p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-muted">
							{t('bio.editor.claim.body')}
						</p>
						{claimError ? (
							<div className="mt-4">
								<FormBanner tone="error">{claimError}</FormBanner>
							</div>
						) : null}
						<button
							type="button"
							onClick={() => void handleClaimPage()}
							disabled={claiming}
							className={`${secondaryButtonClass} mt-5`}
						>
							{claiming ? t('bio.editor.claim.claiming') : t('bio.editor.claim.action')}
						</button>
					</div>
				) : (
					<div className="max-w-[52rem] border-l-2 border-accent pl-3">
						<p className="text-sm leading-relaxed text-muted">
							{t('bio.editor.claim.guestNote')}
						</p>
						<Link
							to="/login"
							className="mt-2 inline-flex text-sm font-semibold text-ink underline underline-offset-4 hover:text-brand"
						>
							{t('bio.editor.claim.loginLink')}
						</Link>
					</div>
				)}
			</section>
		);
	}

	if (!page) return null;

	const orderedLinks = sortedBioLinks(links);
	const canAddMoreLinks = orderedLinks.length < BIO_LINKS_MAX;
	const isDirty =
		draft.title !== page.title ||
		draft.description !== page.description ||
		draft.theme !== page.theme ||
		draft.background !== page.background ||
		draft.textColor !== page.textColor ||
		draft.accentColor !== page.accentColor;

	const previewPage: PublicBioPageData = buildPublicBioPreview(
		{
			username: page.username,
			title: draft.title.trim().length > 0 ? draft.title.trim() : `@${page.username}`,
			description: draft.description.trim(),
			avatarUrl: page.avatarUrl,
			theme: draft.theme,
			background: draft.background,
			textColor: draft.textColor,
			accentColor: draft.accentColor,
		},
		orderedLinks,
	);

	const showAvatarThumb = page.avatarUrl !== null && !avatarPreviewFailed;
	const titleError = fieldErrorText(t, pageIssues, 'title');
	const descriptionError = fieldErrorText(t, pageIssues, 'description');
	const anyLinkBusy = linkBusyId !== null || deleteLinkPending;

	return (
		<section className="space-y-8 pb-20 sm:space-y-10 sm:pb-24 lg:pb-28">
			<header className="max-w-[60rem]">
				<p className={eyebrowClass}>
					{t('bio.editor.eyebrow')}
				</p>
				<div className="mt-5 flex flex-wrap items-start justify-between gap-4">
					<div>
						<h1 className="text-balance text-4xl font-bold leading-[1.05] tracking-[-0.045em] text-ink sm:text-5xl">
							{t('bio.editor.title')}
						</h1>
						<p className="mt-4 max-w-[56ch] text-lg leading-relaxed text-muted">
							{t('bio.editor.body')}
						</p>
					</div>
					<span
						className={`inline-flex items-center rounded-pill border border-line px-3 py-1 font-mono text-xs font-medium uppercase tracking-[0.12em] ${
							page.isPublished ? 'bg-success-soft text-success' : 'bg-brand-soft text-brand'
						}`}
					>
						{page.isPublished
							? t('bio.editor.status.published')
							: t('bio.editor.status.draft')}
					</span>
				</div>
				<div className="mt-6 flex flex-wrap items-center gap-3">
					<Link to={isMember ? '/dashboard' : '/bio/manage'} className={secondaryButtonClass}>
						<ArrowLeft className="size-4" aria-hidden="true" />
						{isMember
							? t('bio.editor.backToDashboard')
							: t('bio.editor.backToManagement')}
					</Link>
					<Link to={`/u/${encodeURIComponent(page.username)}`} className={secondaryButtonClass}>
						<Eye className="size-4" aria-hidden="true" />
						{t('bio.editor.viewPublic', { username: page.username })}
					</Link>
					<button
						type="button"
						className={secondaryButtonClass}
						onClick={() => {
							const clipboard = (
								navigator as unknown as {
									clipboard?: { writeText(text: string): Promise<void> };
								}
							).clipboard;
							const copy = clipboard?.writeText(page.profileUrl);
							if (!copy) {
								setNotice({ tone: 'error', text: t('bio.editor.copyError') });
								return;
							}
							void copy.then(
								() => setNotice({ tone: 'success', text: t('bio.editor.copySuccess') }),
								() => setNotice({ tone: 'error', text: t('bio.editor.copyError') }),
							);
						}}
					>
						<Copy className="size-4" aria-hidden="true" />
						{t('bio.editor.copyPublic')}
					</button>
					<span className="font-mono text-xs text-muted">/u/{page.username}</span>
					<SharePanel
						url={page.profileUrl}
						resourceType="bio"
						title={page.title || undefined}
						requiresPassword={page.passwordProtected}
						isPrivate={!page.isPublished}
					/>
					<ItemAnalyticsPanel contentType="bio" id={page.id} />
				</div>

				<section
					aria-labelledby="bio-pages-heading"
					className="mt-6 rounded-card border border-line bg-paper p-4 shadow-[var(--shadow-card)] sm:p-5"
				>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<h2
							id="bio-pages-heading"
							className="text-sm font-bold uppercase tracking-[0.12em] text-muted"
						>
							{t('bio.editor.pages.heading', {
								used: pages.length,
								limit: pageLimit ?? t('membership.unlimited'),
							})}
						</h2>
						<button
							type="button"
							onClick={() => {
								setCreateIssues([]);
								setCreateError(null);
								setCreateModalOpen(true);
							}}
							disabled={pageLimit !== null && pages.length >= pageLimit}
							className={`${secondaryButtonClass} disabled:cursor-not-allowed disabled:opacity-50`}
						>
							<Plus className="size-4" aria-hidden="true" />
							{t('bio.editor.pages.add')}
						</button>
					</div>
					<ul className="mt-4 flex flex-wrap gap-2" role="list">
						{pages.map((entry) => {
							const isCurrent = entry.id === page.id;
							return (
								<li key={entry.id}>
									<button
										type="button"
										aria-current={isCurrent ? 'page' : undefined}
										onClick={() => void handleSelectPage(entry)}
										disabled={pageSwitching || isCurrent}
										className={`flex min-h-11 items-center gap-2 rounded-control border border-line px-3 py-1.5 text-left transition-colors ${
											isCurrent
												? 'bg-brand text-on-brand'
												: 'bg-surface text-ink hover:bg-surface-2 disabled:opacity-60'
										}`}
									>
										{entry.passwordProtected ? (
											<KeyRound className="size-3.5" aria-hidden="true" />
										) : null}
										<span className="font-mono text-xs">/u/{entry.username}</span>
									</button>
								</li>
							);
						})}
					</ul>
					{pageLimit !== null && pages.length >= pageLimit ? (
						<p className="mt-3 text-sm text-muted">
							{t('bio.editor.pages.limitReached', { limit: pageLimit })}
						</p>
					) : null}
				</section>

				{!page.isPublished ? (
					<p className="mt-3 max-w-[60ch] border-l-2 border-accent pl-3 text-sm leading-relaxed text-muted">
						{t('bio.editor.draftNote')}
					</p>
				) : null}
			</header>

			{notice ? <FormBanner tone={notice.tone}>{notice.text}</FormBanner> : null}

			<div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start">
				<div className="space-y-8">
					<article className="tp-sheen relative overflow-hidden rounded-panel border border-line bg-surface p-5 pt-8 shadow-[var(--shadow-sheet)] sm:p-7">
						<p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand">
							{t('bio.editor.profile.eyebrow')}
						</p>
						<h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">
							{t('bio.editor.profile.title')}
						</h2>
						<p className="mt-3 text-sm leading-relaxed text-muted">
							{t('bio.editor.profile.body')}
						</p>

						<div className="mt-6 space-y-5">
							<div>
								<label htmlFor="bio-page-title" className="block text-sm font-semibold text-ink">
									{t('bio.editor.profile.titleLabel')}
								</label>
								<input
									id="bio-page-title"
									type="text"
									value={draft.title}
									onChange={(event) =>
										updateDraftField(
											'title',
											(event.target as unknown as { value: string }).value,
										)
									}
									placeholder={t('bio.editor.profile.titlePlaceholder')}
									maxLength={BIO_PAGE_TITLE_MAX_LENGTH}
									required
									disabled={saving}
									aria-invalid={titleError ? true : undefined}
									aria-describedby={titleError ? 'bio-page-title-error' : undefined}
									className={`mt-2 ${inputClass}`}
								/>
								{titleError ? (
									<p id="bio-page-title-error" className="mt-1.5 text-sm font-medium text-danger">
										{titleError}
									</p>
								) : null}
							</div>

							<div>
								<label
									htmlFor="bio-page-description"
									className="block text-sm font-semibold text-ink"
								>
									{t('bio.editor.profile.descriptionLabel')}
								</label>
								<textarea
									id="bio-page-description"
									value={draft.description}
									onChange={(event) =>
										updateDraftField(
											'description',
											(event.target as unknown as { value: string }).value,
										)
									}
									placeholder={t('bio.editor.profile.descriptionPlaceholder')}
									rows={3}
									maxLength={BIO_PAGE_DESCRIPTION_MAX_LENGTH}
									disabled={saving}
									aria-invalid={descriptionError ? true : undefined}
									aria-describedby={
										descriptionError ? 'bio-page-description-error' : 'bio-page-description-count'
									}
									className={`mt-2 min-h-24 resize-y ${inputClass}`}
								/>
								<p id="bio-page-description-count" className="mt-1 text-xs text-muted">
									{t('bio.editor.profile.descriptionCount', {
										count: draft.description.length,
										max: BIO_PAGE_DESCRIPTION_MAX_LENGTH,
									})}
								</p>
								{descriptionError ? (
									<p
										id="bio-page-description-error"
										className="mt-1.5 text-sm font-medium text-danger"
									>
										{descriptionError}
									</p>
								) : null}
							</div>

							<div className="border-t border-dashed border-line pt-5">
								<h3 className="text-sm font-semibold text-ink">
									{t('bio.editor.avatar.title')}
								</h3>
								<div className="mt-3 flex flex-wrap items-center gap-4">
									<div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-paper text-xl font-bold text-ink">
										{showAvatarThumb && page.avatarUrl ? (
											<img
												src={page.avatarUrl}
												alt={t('bio.editor.avatar.previewAlt')}
												width={64}
												height={64}
												loading="lazy"
												decoding="async"
												className="size-full object-cover"
												onError={() => setAvatarPreviewFailed(true)}
											/>
										) : (
											<ImageIcon className="size-6 text-muted" aria-hidden="true" />
										)}
									</div>
									<div className="flex flex-wrap items-center gap-2">
										<label
											htmlFor="bio-avatar-input"
											className={`${secondaryButtonClass} cursor-pointer ${
												avatarBusy ? 'cursor-wait opacity-60' : ''
											}`}
										>
											<Upload className="size-4" aria-hidden="true" />
											{avatarBusy
												? t('bio.editor.avatar.uploading')
												: page.avatarUrl
													? t('bio.editor.avatar.replace')
													: t('bio.editor.avatar.upload')}
											<input
												id="bio-avatar-input"
												type="file"
												accept="image/png,image/jpeg,image/webp"
												className="sr-only"
												disabled={avatarBusy}
												aria-describedby="bio-avatar-hint"
												onChange={(event) => void handleAvatarChange(event)}
											/>
										</label>
										{page.avatarUrl ? (
											<button
												type="button"
												onClick={() => void handleRemoveAvatar()}
												disabled={avatarBusy}
												className={secondaryButtonClass}
											>
												<Trash2 className="size-4" aria-hidden="true" />
												{t('bio.editor.avatar.remove')}
											</button>
										) : null}
									</div>
								</div>
								<p id="bio-avatar-hint" className="mt-2 text-xs leading-relaxed text-muted">
									{t('bio.editor.avatar.hint')}
								</p>
								{avatarError ? (
									<p role="alert" className="mt-2 text-sm font-medium text-danger">
										{avatarError}
									</p>
								) : null}
								{isMember ? (
									<fieldset className="mt-4">
										<legend className="text-sm font-semibold text-ink">
											{t('bio.editor.avatar.modeLabel')}
										</legend>
										<div className="mt-2 flex flex-wrap gap-2">
											{(['account', 'custom'] as const).map((mode) => (
												<label
													key={mode}
													className={`inline-flex min-h-10 cursor-pointer items-center rounded-pill border border-line px-3 py-1.5 text-sm font-medium transition-colors ${
														avatarMode === mode
															? 'bg-brand text-on-brand'
															: 'bg-paper text-ink hover:bg-surface'
													} ${avatarBusy ? 'cursor-wait opacity-60' : ''}`}
												>
													<input
														type="radio"
														name="bio-avatar-mode"
														value={mode}
														checked={avatarMode === mode}
														disabled={avatarBusy}
														onChange={() => void handleAvatarModeChange(mode)}
														className="sr-only"
													/>
													{t(`bio.editor.avatar.mode.${mode}`)}
												</label>
											))}
										</div>
										<p className="mt-2 text-xs leading-relaxed text-muted">
											{t('bio.editor.avatar.modeHint')}
										</p>
									</fieldset>
								) : null}
							</div>
						</div>
					</article>

					<article className="tp-sheen relative overflow-hidden rounded-panel border border-line bg-surface p-5 pt-8 shadow-[var(--shadow-sheet)] sm:p-7">
						<p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand">
							{t('bio.editor.appearance.eyebrow')}
						</p>
						<h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">
							{t('bio.editor.appearance.title')}
						</h2>
						<p className="mt-3 text-sm leading-relaxed text-muted">
							{t('bio.editor.appearance.body')}
						</p>
						<div className="mt-5">
							<BioThemeControls
								theme={draft.theme}
								background={draft.background}
								textColor={draft.textColor}
								accentColor={draft.accentColor}
								disabled={saving}
								onThemeChange={handleThemeChange}
								onColorChange={handleColorChange}
							/>
						</div>
					</article>

					<article className="tp-sheen relative overflow-hidden rounded-panel border border-line bg-surface p-5 pt-8 shadow-[var(--shadow-sheet)] sm:p-7">
						<p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand">
							{t('bio.editor.password.eyebrow')}
						</p>
						<h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">
							{t('bio.editor.password.title')}
						</h2>
						<p className="mt-3 text-sm leading-relaxed text-muted">
							{t('bio.editor.password.body')}
						</p>
						<p className="mt-3 inline-flex items-center gap-2 rounded-pill border border-line px-3 py-1 font-mono text-xs font-medium uppercase tracking-[0.1em]">
							<KeyRound className="size-3.5" aria-hidden="true" />
							{page.passwordProtected
								? t('bio.editor.password.enabled')
								: t('bio.editor.password.disabled')}
						</p>
						<div className="mt-4">
							<label htmlFor="bio-page-password" className="block text-sm font-semibold text-ink">
								{t('bio.editor.password.label')}
							</label>
							<input
								id="bio-page-password"
								type="password"
								autoComplete="new-password"
								minLength={PASSWORD_MIN_LENGTH}
								maxLength={PASSWORD_MAX_LENGTH}
								value={passwordDraft}
								onChange={(event) =>
									setPasswordDraft(
										(event.target as unknown as { value: string }).value,
									)
								}
								disabled={passwordBusy}
								className={`mt-2 ${inputClass}`}
								aria-describedby="bio-page-password-hint"
							/>
							<p id="bio-page-password-hint" className="mt-1 text-xs text-muted">
								{t('bio.editor.password.hint', {
									min: PASSWORD_MIN_LENGTH,
									max: PASSWORD_MAX_LENGTH,
								})}
							</p>
						</div>
						{passwordError ? (
							<p role="alert" className="mt-2 text-sm font-medium text-danger">
								{passwordError}
							</p>
						) : null}
						<div className="mt-4 flex flex-wrap gap-2">
							<button
								type="button"
								onClick={() => void handleSavePassword()}
								disabled={passwordBusy || passwordDraft.length === 0}
								className={primaryActionClass}
							>
								{page.passwordProtected
									? t('bio.editor.password.change')
									: t('bio.editor.password.set')}
							</button>
							{page.passwordProtected ? (
								<button
									type="button"
									onClick={() => void handleRemovePassword()}
									disabled={passwordBusy}
									className={secondaryButtonClass}
								>
									{t('bio.editor.password.remove')}
								</button>
							) : null}
						</div>
					</article>

					<div className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-paper p-4">
						<button
							type="button"
							onClick={() => void handleSavePage()}
							disabled={saving}
							className={primaryActionClass}
						>
							<Save className="mr-2 size-4" aria-hidden="true" />
							{saving ? t('bio.editor.saving') : t('bio.editor.save')}
						</button>
						<button
							type="button"
							onClick={() => void handleSavePage(!page.isPublished)}
							disabled={saving}
							className={secondaryButtonClass}
						>
							{page.isPublished ? (
								<EyeOff className="size-4" aria-hidden="true" />
							) : (
								<Eye className="size-4" aria-hidden="true" />
							)}
							{page.isPublished ? t('bio.editor.unpublish') : t('bio.editor.publish')}
						</button>
						<button
							type="button"
							onClick={() => {
								setNotice(null);
								setDeleteOpen(true);
							}}
							disabled={saving}
							className={dangerButtonClass}
						>
							<Trash2 className="size-4" aria-hidden="true" />
							{t('bio.editor.deletePage')}
						</button>
						<span role="status" className="ml-auto font-mono text-xs text-muted">
							{isDirty ? t('bio.editor.unsavedChanges') : t('bio.editor.allChangesSaved')}
						</span>
					</div>

					<article className="tp-sheen relative overflow-hidden rounded-panel border border-line bg-surface p-5 pt-8 shadow-[var(--shadow-sheet)] sm:p-7">
						<div className="flex flex-wrap items-start justify-between gap-3">
							<div>
								<p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand">
									{t('bio.editor.links.eyebrow')}
								</p>
								<h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">
									{t('bio.editor.links.title')}
								</h2>
							</div>
							<span className="inline-flex items-center rounded-card border border-line bg-paper px-2.5 py-1 font-mono text-xs font-semibold text-ink">
								{t('bio.editor.links.count', {
									count: orderedLinks.length,
									max: BIO_LINKS_MAX,
								})}
							</span>
						</div>
						<p className="mt-3 text-sm leading-relaxed text-muted">
							{t('bio.editor.links.body')}
						</p>

						<form
							noValidate
							aria-label={t('bio.editor.links.addFormLabel')}
							aria-busy={addingLink}
							onSubmit={(event) => void handleAddLink(event)}
							className="mt-5 rounded-card border border-dashed border-line bg-paper p-4 sm:p-5"
						>
							<fieldset disabled={addingLink || !canAddMoreLinks} className="space-y-4">
								<legend className="text-sm font-semibold text-ink">
									{t('bio.editor.links.addTitle')}
								</legend>
								{newLinkError ? (
									<FormBanner tone="error">{newLinkError}</FormBanner>
								) : null}
								<div className="grid gap-4 sm:grid-cols-2">
									<div>
										<label
											htmlFor="bio-new-link-title"
											className="block text-sm font-semibold text-ink"
										>
											{t('bio.editor.links.titleLabel')}
										</label>
										<input
											id="bio-new-link-title"
											type="text"
											value={newLink.title}
											onChange={(event) => {
												const value = (event.target as unknown as { value: string }).value;
												setNewLink((current) => ({ ...current, title: value }));
												setNewLinkIssues((current) =>
													current.filter((issue) => issue.path !== 'title'),
												);
												setNewLinkError(null);
											}}
											placeholder={t('bio.editor.links.titlePlaceholder')}
											maxLength={BIO_LINK_TITLE_MAX_LENGTH}
											required
											aria-invalid={
												fieldErrorText(t, newLinkIssues, 'title') ? true : undefined
											}
											aria-describedby={
												fieldErrorText(t, newLinkIssues, 'title')
													? 'bio-new-link-title-error'
													: undefined
											}
											className={`mt-2 ${inputClass}`}
										/>
										{fieldErrorText(t, newLinkIssues, 'title') ? (
											<p
												id="bio-new-link-title-error"
												className="mt-1.5 text-sm font-medium text-danger"
											>
												{fieldErrorText(t, newLinkIssues, 'title')}
											</p>
										) : null}
									</div>
									<div>
										<label
											htmlFor="bio-new-link-url"
											className="block text-sm font-semibold text-ink"
										>
											{t('bio.editor.links.urlLabel')}
										</label>
										<input
											id="bio-new-link-url"
											type="url"
											value={newLink.destinationUrl}
											onChange={(event) => {
												const value = (event.target as unknown as { value: string }).value;
												setNewLink((current) => ({
													...current,
													destinationUrl: value,
												}));
												setNewLinkIssues((current) =>
													current.filter((issue) => issue.path !== 'destinationUrl'),
												);
												setNewLinkError(null);
											}}
											placeholder={t('bio.editor.links.urlPlaceholder')}
											maxLength={BIO_LINK_URL_MAX_LENGTH}
											required
											aria-invalid={
												fieldErrorText(t, newLinkIssues, 'destinationUrl')
													? true
													: undefined
											}
											aria-describedby={
												fieldErrorText(t, newLinkIssues, 'destinationUrl')
													? 'bio-new-link-url-error'
													: 'bio-new-link-url-hint'
											}
											className={`mt-2 ${inputClass}`}
										/>
										<p id="bio-new-link-url-hint" className="mt-1 text-xs text-muted">
											{t('bio.editor.links.urlHint')}
										</p>
										{fieldErrorText(t, newLinkIssues, 'destinationUrl') ? (
											<p
												id="bio-new-link-url-error"
												className="mt-1.5 text-sm font-medium text-danger"
											>
												{fieldErrorText(t, newLinkIssues, 'destinationUrl')}
											</p>
										) : null}
									</div>
								</div>
								<div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
									<div>
										<label
											htmlFor="bio-new-link-icon"
											className="block text-sm font-semibold text-ink"
										>
											{t('bio.editor.links.iconLabel')}
										</label>
										<select
											id="bio-new-link-icon"
											value={newLink.icon}
											onChange={(event) => {
												const value = (event.target as unknown as { value: string })
													.value as BioLinkIconId;
												setNewLink((current) => ({ ...current, icon: value }));
											}}
											className={`mt-2 ${inputClass}`}
										>
											{BIO_LINK_ICON_IDS.map((icon) => (
												<option key={icon} value={icon}>
													{t(`bio.icons.${icon}`)}
												</option>
											))}
										</select>
									</div>
									<label className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
										<input
											id="bio-new-link-active"
											type="checkbox"
											checked={newLink.isActive}
											onChange={(event) =>
												setNewLink((current) => ({
													...current,
													isActive: (event.target as unknown as { checked: boolean })
														.checked,
												}))
											}
											className="size-4"
										/>
										{t('bio.editor.links.activeLabel')}
									</label>
								</div>
								<button
									type="submit"
									disabled={addingLink || !canAddMoreLinks}
									className={secondaryButtonClass}
								>
									<Plus className="size-4" aria-hidden="true" />
									{addingLink
										? t('bio.editor.links.adding')
										: t('bio.editor.links.addSubmit')}
								</button>
							</fieldset>
							{!canAddMoreLinks ? (
								<p className="mt-3 text-sm font-medium text-ink">
									{t('bio.editor.links.limitReached', { max: BIO_LINKS_MAX })}
								</p>
							) : null}
						</form>

						{orderedLinks.length === 0 ? (
							<div className="mt-6 rounded-card border border-line bg-paper px-4 py-6 text-center">
								<h3 className="text-lg font-bold tracking-[-0.02em] text-ink">
									{t('bio.editor.links.emptyTitle')}
								</h3>
								<p className="mx-auto mt-2 max-w-[42ch] text-sm leading-relaxed text-muted">
									{t('bio.editor.links.emptyBody')}
								</p>
							</div>
						) : (
							<ol
								aria-label={t('bio.editor.links.listLabel')}
								className="mt-6 space-y-4"
							>
								{orderedLinks.map((link, index) => {
									const isEditing = editingId === link.id;
									const isBusy = linkBusyId === link.id;
									const isFirst = index === 0;
									const isLast = index === orderedLinks.length - 1;
									const titleIssue = fieldErrorText(t, editIssues, 'title');
									const urlIssue = fieldErrorText(t, editIssues, 'destinationUrl');

									return (
										<li key={link.id}>
											{isEditing && editDraft ? (
												<form
													noValidate
													aria-label={t('bio.editor.links.editFormLabel', {
														title: link.title,
													})}
													aria-busy={isBusy}
													onSubmit={(event) => void handleSaveEdit(event, link.id)}
													className="rounded-card border border-line bg-paper p-4 shadow-[var(--shadow-card)] sm:p-5"
												>
													{editError ? <FormBanner tone="error">{editError}</FormBanner> : null}
													<p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-brand">
														{t('bio.editor.links.editTitle')}
													</p>
													<div className="mt-4 grid gap-4 sm:grid-cols-2">
														<div>
															<label
																htmlFor="bio-edit-link-title"
																className="block text-sm font-semibold text-ink"
															>
																{t('bio.editor.links.titleLabel')}
															</label>
															<input
																id="bio-edit-link-title"
																type="text"
																value={editDraft.title}
																onChange={(event) => {
																	const value = (
																		event.target as unknown as { value: string }
																	).value;
																	setEditDraft((current) =>
																		current ? { ...current, title: value } : current,
																	);
																	setEditIssues((current) =>
																		current.filter((issue) => issue.path !== 'title'),
																	);
																	setEditError(null);
																}}
																maxLength={BIO_LINK_TITLE_MAX_LENGTH}
																required
																disabled={isBusy}
																aria-invalid={titleIssue ? true : undefined}
																aria-describedby={
																	titleIssue ? 'bio-edit-link-title-error' : undefined
																}
																className={`mt-2 ${inputClass}`}
															/>
															{titleIssue ? (
																<p
																	id="bio-edit-link-title-error"
																	className="mt-1.5 text-sm font-medium text-danger"
																>
																	{titleIssue}
																</p>
															) : null}
														</div>
														<div>
															<label
																htmlFor="bio-edit-link-url"
																className="block text-sm font-semibold text-ink"
															>
																{t('bio.editor.links.urlLabel')}
															</label>
															<input
																id="bio-edit-link-url"
																type="url"
																value={editDraft.destinationUrl}
																onChange={(event) => {
																	const value = (
																		event.target as unknown as { value: string }
																	).value;
																	setEditDraft((current) =>
																		current
																			? { ...current, destinationUrl: value }
																			: current,
																	);
																	setEditIssues((current) =>
																		current.filter(
																			(issue) => issue.path !== 'destinationUrl',
																		),
																	);
																	setEditError(null);
																}}
																maxLength={BIO_LINK_URL_MAX_LENGTH}
																required
																disabled={isBusy}
																aria-invalid={urlIssue ? true : undefined}
																aria-describedby={
																	urlIssue
																		? 'bio-edit-link-url-error'
																		: 'bio-edit-link-url-hint'
																}
																className={`mt-2 ${inputClass}`}
															/>
															<p id="bio-edit-link-url-hint" className="mt-1 text-xs text-muted">
																{t('bio.editor.links.urlHint')}
															</p>
															{urlIssue ? (
																<p
																	id="bio-edit-link-url-error"
																	className="mt-1.5 text-sm font-medium text-danger"
																>
																	{urlIssue}
																</p>
															) : null}
														</div>
													</div>
													<div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
														<div>
															<label
																htmlFor="bio-edit-link-icon"
																className="block text-sm font-semibold text-ink"
															>
																{t('bio.editor.links.iconLabel')}
															</label>
															<select
																id="bio-edit-link-icon"
																value={editDraft.icon}
																onChange={(event) => {
																	const value = (
																		event.target as unknown as { value: string }
																	).value as BioLinkIconId;
																	setEditDraft((current) =>
																		current ? { ...current, icon: value } : current,
																	);
																}}
																disabled={isBusy}
																className={`mt-2 ${inputClass}`}
															>
																{BIO_LINK_ICON_IDS.map((icon) => (
																	<option key={icon} value={icon}>
																		{t(`bio.icons.${icon}`)}
																	</option>
																))}
															</select>
														</div>
														<label className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
															<input
																type="checkbox"
																checked={editDraft.isActive}
																onChange={(event) =>
																	setEditDraft((current) =>
																		current
																			? {
																					...current,
																					isActive: (
																						event.target as unknown as {
																							checked: boolean;
																						}
																					).checked,
																				}
																			: current,
																	)
																}
																disabled={isBusy}
																className="size-4"
															/>
															{t('bio.editor.links.activeLabel')}
														</label>
													</div>
													<div className="mt-4 flex flex-wrap gap-2">
														<button
															type="submit"
															disabled={isBusy}
															className={primaryActionClass}
														>
															<Save className="mr-2 size-4" aria-hidden="true" />
															{isBusy
																? t('bio.editor.links.saving')
																: t('bio.editor.links.saveEdit')}
														</button>
														<button
															type="button"
															onClick={cancelEditingLink}
															disabled={isBusy}
															className={secondaryButtonClass}
														>
															{t('bio.editor.links.cancel')}
														</button>
													</div>
												</form>
											) : (
												<div className="rounded-card border border-line bg-paper p-4 shadow-[var(--shadow-control)] sm:p-5">
													<div className="flex flex-wrap items-start gap-3">
														<span className="inline-flex size-10 shrink-0 items-center justify-center rounded-card border border-line bg-surface font-mono text-xs font-semibold text-ink">
															{String(index + 1).padStart(2, '0')}
														</span>
														<span
															aria-hidden="true"
															className="inline-flex size-10 shrink-0 items-center justify-center rounded-control border border-brand/25 bg-brand-soft text-brand"
														>
															<BioIcon icon={link.icon} className="size-5" />
														</span>
														<div className="min-w-0 flex-1">
															<div className="flex flex-wrap items-center gap-2">
																<h3 className="break-words text-base font-semibold text-ink">
																	{link.title}
																</h3>
																<span
																	className={`inline-flex items-center rounded-pill border border-line px-2.5 py-0.5 text-[0.7rem] font-medium ${
																		link.isActive
																			? 'bg-mint text-ink'
																			: 'bg-surface text-muted'
																	}`}
																>
																	{link.isActive
																		? t('bio.editor.links.status.active')
																		: t('bio.editor.links.status.inactive')}
																</span>
															</div>
															<p className="mt-1 break-all text-xs text-muted">
																{link.destinationUrl}
															</p>
														</div>
														<div className="flex flex-wrap items-center gap-1.5">
															<button
																type="button"
																onClick={() => void handleMoveLink(link, 'up')}
																disabled={isFirst || anyLinkBusy}
																aria-label={t('bio.editor.links.moveUpLabel', {
																	title: link.title,
																})}
																title={t('bio.editor.links.moveUp')}
																className={iconButtonClass}
															>
																<ChevronUp className="size-4" aria-hidden="true" />
															</button>
															<button
																type="button"
																onClick={() => void handleMoveLink(link, 'down')}
																disabled={isLast || anyLinkBusy}
																aria-label={t('bio.editor.links.moveDownLabel', {
																	title: link.title,
																})}
																title={t('bio.editor.links.moveDown')}
																className={iconButtonClass}
															>
																<ChevronDown className="size-4" aria-hidden="true" />
															</button>
															<button
																type="button"
																onClick={() => void handleToggleLink(link)}
																disabled={anyLinkBusy}
																aria-label={t(
																	link.isActive
																		? 'bio.editor.links.actions.disableLabel'
																		: 'bio.editor.links.actions.enableLabel',
																	{ title: link.title },
																)}
																title={
																	link.isActive
																		? t('bio.editor.links.actions.disable')
																		: t('bio.editor.links.actions.enable')
																}
																className={iconButtonClass}
															>
																{link.isActive ? (
																	<EyeOff className="size-4" aria-hidden="true" />
																) : (
																	<Eye className="size-4" aria-hidden="true" />
																)}
															</button>
															<button
																type="button"
																onClick={() => startEditingLink(link)}
																disabled={anyLinkBusy}
																aria-label={t('bio.editor.links.actions.editLabel', {
																	title: link.title,
																})}
																title={t('bio.editor.links.actions.edit')}
																className={iconButtonClass}
															>
																<Pencil className="size-4" aria-hidden="true" />
															</button>
															<button
																type="button"
																onClick={() => {
																	setNotice(null);
																	setDeleteLinkTarget(link);
																}}
																disabled={anyLinkBusy}
																aria-label={t('bio.editor.links.actions.deleteLabel', {
																	title: link.title,
																})}
																title={t('bio.editor.links.actions.delete')}
																className={dangerButtonClass}
															>
																<Trash2 className="size-4" aria-hidden="true" />
															</button>
														</div>
													</div>
												</div>
											)}
										</li>
									);
								})}
							</ol>
						)}
					</article>
				</div>

				<aside
					aria-label={t('bio.editor.previewLabel')}
					className="space-y-3 lg:sticky lg:top-24 lg:self-start"
				>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h2 className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-brand">
							{t('bio.editor.previewTitle')}
						</h2>
						<span className="font-mono text-xs text-muted">
							{isDirty ? t('bio.editor.unsavedChanges') : t('bio.editor.allChangesSaved')}
						</span>
					</div>
					<p className="text-xs leading-relaxed text-muted">
						{t('bio.editor.previewNote')}
					</p>
					<BioPreview page={previewPage} />
				</aside>
			</div>

			<ConfirmDialog
				open={deleteOpen}
				title={t('bio.editor.deleteDialog.title')}
				body={t('bio.editor.deleteDialog.body', { username: page.username })}
				confirmLabel={t('bio.editor.deleteDialog.confirm')}
				pendingLabel={t('bio.editor.deleteDialog.deleting')}
				cancelLabel={t('bio.editor.deleteDialog.cancel')}
				pending={deletePending}
				onConfirm={() => void handleConfirmDeletePage()}
				onCancel={() => {
					if (!deletePending) setDeleteOpen(false);
				}}
			/>
			<ConfirmDialog
				open={deleteLinkTarget !== null}
				title={t('bio.editor.links.deleteDialog.title')}
				body={t('bio.editor.links.deleteDialog.body', {
					title: deleteLinkTarget?.title ?? '',
				})}
				confirmLabel={t('bio.editor.links.deleteDialog.confirm')}
				pendingLabel={t('bio.editor.links.deleteDialog.deleting')}
				cancelLabel={t('bio.editor.links.deleteDialog.cancel')}
				pending={deleteLinkPending}
				onConfirm={() => void handleConfirmDeleteLink()}
				onCancel={() => {
					if (!deleteLinkPending) setDeleteLinkTarget(null);
				}}
			/>
		</section>
	);
}
