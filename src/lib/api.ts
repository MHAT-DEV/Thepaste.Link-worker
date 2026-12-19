import {
	AUTH_COOKIE_NAMES,
	AUTH_CSRF_HEADER,
	isAuthMeData,
	isAuthSessionData,
	isAccountAvatarData,
	type AccountAvatarData,
	type AuthLoginInput,
	type AuthLogoutData,
	type AuthPasswordChangeData,
	type AuthPasswordChangeInput,
	type AuthRegisterInput,
	type AuthSessionData,
} from '../shared/auth';
import {
	API_ERROR_CODES,
	CLIENT_ERROR_CODES,
	isApiFailure,
	isApiSuccess,
	isHealthData,
	type ApiErrorParams,
	type HealthData,
	type ValidationIssue,
} from '../shared/api';
import {
	isDeleteLinkData,
	isLinkListData,
	isLinkQuotaData,
	isShortLinkData,
	type CreateLinkInput,
	type DeleteLinkData,
	type LinkListData,
	type LinkQuotaData,
	type ShortLinkData,
	type UpdateLinkInput,
} from '../shared/links';
import {
	getPublicBioApiPath,
	isBioLinkData,
	isBioLinkListData,
	isBioPageData,
	isBioPageListData,
	isDeleteBioLinkData,
	isDeleteBioPageData,
	isPublicBioPageData,
	type BioLinkData,
	type BioLinkListData,
	type BioPageData,
	type BioPageListData,
	type CreateBioLinkInput,
	type CreateBioPageInput,
	type DeleteBioLinkData,
	type DeleteBioPageData,
	type PublicBioPageData,
	type UpdateBioLinkInput,
	type UpdateBioPageInput,
} from '../shared/bio';
import {
	isLanguagePreferenceData,
	isThemePreferenceData,
	type LanguagePreferenceData,
	type PreferenceLanguage,
	type PreferenceTheme,
	type ThemePreferenceData,
} from '../shared/preferences';
import { isPlatformStatsData, type PlatformStatsData } from '../shared/stats';
import {
	isAdminAnalyticsData,
	isAnalyticsItemReport,
	isAnalyticsReport,
	type AdminAnalyticsData,
	type AnalyticsContentType,
	type AnalyticsItemReport,
	type AnalyticsPeriod,
	type AnalyticsReport,
} from '../shared/analytics';
import {
	isAdminAuditListData,
	isAdminMembershipUpdateData,
	isAdminStatusData,
	isAdminUserListData,
	type AdminAuditListData,
	type AdminMembershipAction,
	type AdminMembershipUpdateData,
	type AdminStatusData,
	type AdminUserListData,
} from '../shared/admin';
import {
	isFeedbackCommentResult,
	isFeedbackDetail,
	isFeedbackListData,
	isFeedbackMineData,
	isFeedbackSubmissionResult,
	isFeedbackVoteData,
	type CreateFeedbackInput,
	type FeedbackCommentInput,
	type FeedbackCommentResult,
	type FeedbackDetail,
	type FeedbackListData,
	type FeedbackListQuery,
	type FeedbackMineData,
	type FeedbackSubmissionResult,
	type FeedbackVoteData,
	type UpdateFeedbackInput,
} from '../shared/feedback';
import {
	isAppealStatusData,
	isAppealSubmissionResult,
	isAppealVerificationResult,
	type AppealDecisionData,
	type AppealScope,
	type AppealStatusData,
	type AppealSubmissionResult,
	type AppealVerificationResult,
} from '../shared/appeals';
import {
	isDeletePasteData,
	isPasteData,
	isPasteListData,
	type CreatePasteInput,
	type DeletePasteData,
	type PasteData,
	type PasteListData,
	type UpdatePasteInput,
} from '../shared/pastes';

export interface HealthResult {
	health: HealthData;
	requestId: string;
}

export class ApiClientError extends Error {
	readonly code: string;
	readonly params?: ApiErrorParams;
	readonly issues?: ValidationIssue[];
	readonly status?: number;

	constructor(
		code: string,
		options: {
			params?: ApiErrorParams;
			issues?: ValidationIssue[];
			status?: number;
			cause?: unknown;
		} = {},
	) {
		super(code, { cause: options.cause });
		this.name = 'ApiClientError';
		this.code = code;
		this.params = options.params;
		this.issues = options.issues;
		this.status = options.status;
	}
}

export function normalizeApiError(error: unknown): ApiClientError {
	if (error instanceof ApiClientError) return error;
	return new ApiClientError(CLIENT_ERROR_CODES.UNKNOWN, { cause: error });
}

export function readCookieValue(cookieHeader: string | null, name: string): string | null {
	if (!cookieHeader) return null;
	for (const part of cookieHeader.split(';')) {
		const separator = part.indexOf('=');
		if (separator <= 0) continue;
		if (part.slice(0, separator).trim() !== name) continue;
		const raw = part.slice(separator + 1).trim();
		try {
			return decodeURIComponent(raw);
		} catch {
			return raw;
		}
	}
	return null;
}

function getDocumentCookie(): string {
	try {
		const scope = globalThis as { document?: { cookie?: string } };
		return scope.document?.cookie ?? '';
	} catch {
		return '';
	}
}

export function readCsrfToken(): string | null {
	const value = readCookieValue(getDocumentCookie(), AUTH_COOKIE_NAMES.csrf);
	return value && value.length > 0 ? value : null;
}

async function readJson(response: Response): Promise<unknown> {
	try {
		return (await response.json()) as unknown;
	} catch {
		return null;
	}
}

type ClientFetchInit = RequestInit & { credentials: 'same-origin' };

async function rawFetch(path: string, init: ClientFetchInit): Promise<Response> {
	try {
		return await fetch(path, init);
	} catch (error) {
		if (init.signal?.aborted) throw error;
		throw new ApiClientError(CLIENT_ERROR_CODES.NETWORK_ERROR, { cause: error });
	}
}

interface SuccessPayload {
	data: unknown;
	requestId: string;
}

async function fetchApiData(path: string, init: ClientFetchInit): Promise<SuccessPayload> {
	const response = await rawFetch(path, init);
	const payload = await readJson(response);

	if (!response.ok) {
		if (isApiFailure(payload)) {
			throw new ApiClientError(payload.error.code, {
				params: payload.error.params,
				issues: payload.error.issues,
				status: response.status,
			});
		}
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: response.status });
	}

	if (!isApiSuccess<unknown>(payload)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: response.status });
	}

	return { data: payload.data, requestId: payload.meta.requestId };
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResult> {
	const { data, requestId } = await fetchApiData('/api/health', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});

	if (!isHealthData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return { health: data, requestId };
}

async function bootstrapCsrfCookie(): Promise<void> {
	const response = await rawFetch('/api/auth/me', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
	});
	// The response body is irrelevant; the Set-Cookie header carries the token.
	await response.arrayBuffer().catch(() => undefined);
}

async function csrfHeader(): Promise<Record<string, string>> {
	let token = readCsrfToken();
	if (!token) {
		await bootstrapCsrfCookie();
		token = readCsrfToken();
	}
	if (!token) {
		throw new ApiClientError(API_ERROR_CODES.CSRF_INVALID, { status: 403 });
	}
	return { [AUTH_CSRF_HEADER]: token };
}

async function sendJson<T>(
	method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
	path: string,
	body: unknown,
	validate: (value: unknown) => value is T,
	signal?: AbortSignal,
): Promise<T> {
	const headers: Record<string, string> = {
		Accept: 'application/json',
		...(await csrfHeader()),
	};
	const init: ClientFetchInit = {
		method,
		headers,
		credentials: 'same-origin',
		signal,
	};
	if (body !== undefined) {
		headers['Content-Type'] = 'application/json';
		init.body = JSON.stringify(body);
	}
	const { data } = await fetchApiData(path, init);
	if (!validate(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

async function postJson<T>(
	path: string,
	body: unknown,
	validate: (value: unknown) => value is T,
	signal?: AbortSignal,
): Promise<T> {
	return sendJson('POST', path, body, validate, signal);
}

function isAuthLogoutData(value: unknown): value is AuthLogoutData {
	return (
		typeof value === 'object' &&
		value !== null &&
		(value as Record<string, unknown>).loggedOut === true
	);
}

function isAuthPasswordChangeData(value: unknown): value is AuthPasswordChangeData {
	if (typeof value !== 'object' || value === null) return false;
	const record = value as Record<string, unknown>;
	return (
		record.passwordChanged === true &&
		typeof record.revokedOtherSessions === 'number' &&
		Number.isFinite(record.revokedOtherSessions)
	);
}

/**
 * A missing session is a normal state, not an error. The Worker now returns
 * 200 with an explicit anonymous payload when no session cookie exists; a
 * rejected (expired, revoked, malformed) session can still return 401, so the
 * client keeps treating that as guest while surfacing every other failure.
 */
function isAnonymousSessionError(error: unknown): boolean {
	return (
		error instanceof ApiClientError &&
		(error.code === API_ERROR_CODES.UNAUTHENTICATED || error.status === 401)
	);
}

export async function fetchCurrentUser(signal?: AbortSignal): Promise<AuthSessionData | null> {
	try {
		const { data } = await fetchApiData('/api/auth/me', {
			method: 'GET',
			headers: { Accept: 'application/json' },
			credentials: 'same-origin',
			signal,
		});
		if (isAuthMeData(data)) {
			return data.authenticated ? { user: data.user, expiresAt: data.expiresAt } : null;
		}
		// Rolling-deploy compatibility with the pre-flag session response.
		if (isAuthSessionData(data) && !('authenticated' in data)) {
			return data;
		}
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	} catch (error) {
		if (isAnonymousSessionError(error)) {
			return null;
		}
		throw error;
	}
}

export async function registerAccount(
	input: AuthRegisterInput,
	signal?: AbortSignal,
): Promise<AuthSessionData> {
	return postJson('/api/auth/register', input, isAuthSessionData, signal);
}

export async function fetchAdminStatus(signal?: AbortSignal): Promise<AdminStatusData> {
	const { data } = await fetchApiData('/api/admin/status', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isAdminStatusData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchAdminUsers(
	query = '',
	signal?: AbortSignal,
): Promise<AdminUserListData> {
	const search = query.trim();
	const suffix = search ? `?q=${encodeURIComponent(search)}` : '';
	const { data } = await fetchApiData(`/api/admin/users${suffix}`, {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isAdminUserListData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchAdminAudit(signal?: AbortSignal): Promise<AdminAuditListData> {
	const { data } = await fetchApiData('/api/admin/audit', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isAdminAuditListData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function updateAdminMembership(
	userId: string,
	action: AdminMembershipAction,
	signal?: AbortSignal,
): Promise<AdminMembershipUpdateData> {
	return sendJson(
		'PATCH',
		`/api/admin/users/${encodeURIComponent(userId)}/membership`,
		{ action },
		isAdminMembershipUpdateData,
		signal,
	);
}

export async function loginAccount(
	input: AuthLoginInput,
	signal?: AbortSignal,
): Promise<AuthSessionData> {
	return postJson('/api/auth/login', input, isAuthSessionData, signal);
}

export async function logoutAccount(signal?: AbortSignal): Promise<AuthLogoutData> {
	const headers: Record<string, string> = {
		Accept: 'application/json',
		...(await csrfHeader()),
	};
	const { data } = await fetchApiData('/api/auth/logout', {
		method: 'POST',
		headers,
		credentials: 'same-origin',
		signal,
	});
	if (!isAuthLogoutData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function changePassword(
	input: AuthPasswordChangeInput,
	signal?: AbortSignal,
): Promise<AuthPasswordChangeData> {
	return postJson('/api/auth/password', input, isAuthPasswordChangeData, signal);
}

export async function fetchLinkQuota(signal?: AbortSignal): Promise<LinkQuotaData> {
	const { data } = await fetchApiData('/api/links/quota', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isLinkQuotaData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchLinks(
	options: { search?: string } = {},
	signal?: AbortSignal,
): Promise<LinkListData> {
	const search = options.search?.trim() ?? '';
	const query = search.length > 0 ? `?q=${encodeURIComponent(search)}` : '';
	const { data } = await fetchApiData(`/api/links${query}`, {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isLinkListData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchLink(id: string, signal?: AbortSignal): Promise<ShortLinkData> {
	const { data } = await fetchApiData(`/api/links/${encodeURIComponent(id)}`, {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isShortLinkData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function createLink(input: CreateLinkInput, signal?: AbortSignal): Promise<ShortLinkData> {
	return postJson('/api/links', input, isShortLinkData, signal);
}

export async function updateLink(
	id: string,
	input: UpdateLinkInput,
	signal?: AbortSignal,
): Promise<ShortLinkData> {
	return sendJson(
		'PATCH',
		`/api/links/${encodeURIComponent(id)}`,
		input,
		isShortLinkData,
		signal,
	);
}

export async function deleteLink(id: string, signal?: AbortSignal): Promise<DeleteLinkData> {
	return sendJson(
		'DELETE',
		`/api/links/${encodeURIComponent(id)}`,
		undefined,
		isDeleteLinkData,
		signal,
	);
}

export async function fetchLanguagePreference(signal?: AbortSignal): Promise<LanguagePreferenceData> {
	const { data } = await fetchApiData('/api/preferences/language', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isLanguagePreferenceData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function updateLanguagePreference(
	language: PreferenceLanguage,
	signal?: AbortSignal,
): Promise<LanguagePreferenceData> {
	return sendJson(
		'PUT',
		'/api/preferences/language',
		{ language },
		isLanguagePreferenceData,
		signal,
	);
}

export async function fetchThemePreference(signal?: AbortSignal): Promise<ThemePreferenceData> {
	const { data } = await fetchApiData('/api/preferences/theme', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isThemePreferenceData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function updateThemePreference(
	theme: PreferenceTheme,
	signal?: AbortSignal,
): Promise<ThemePreferenceData> {
	return sendJson(
		'PUT',
		'/api/preferences/theme',
		{ theme },
		isThemePreferenceData,
		signal,
	);
}

export async function fetchPublicStats(signal?: AbortSignal): Promise<PlatformStatsData> {
	const { data } = await fetchApiData('/api/public/stats', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isPlatformStatsData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export interface AnalyticsQuery {
	period?: AnalyticsPeriod;
	from?: string;
	to?: string;
}

function analyticsQueryString(query: AnalyticsQuery): string {
	const search = new URLSearchParams();
	if (query.period) search.set('period', query.period);
	if (query.from) search.set('from', query.from);
	if (query.to) search.set('to', query.to);
	const value = search.toString();
	return value.length > 0 ? `?${value}` : '';
}

export async function fetchAnalyticsOverview(
	query: AnalyticsQuery = {},
	signal?: AbortSignal,
): Promise<AnalyticsReport> {
	const { data } = await fetchApiData(
		`/api/analytics/overview${analyticsQueryString(query)}`,
		{
			method: 'GET',
			headers: { Accept: 'application/json' },
			credentials: 'same-origin',
			signal,
		},
	);
	if (!isAnalyticsReport(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchItemAnalytics(
	contentType: AnalyticsContentType,
	id: string,
	query: AnalyticsQuery = {},
	signal?: AbortSignal,
): Promise<AnalyticsItemReport> {
	const { data } = await fetchApiData(
		`/api/analytics/items/${encodeURIComponent(contentType)}/${encodeURIComponent(id)}${analyticsQueryString(query)}`,
		{
			method: 'GET',
			headers: { Accept: 'application/json' },
			credentials: 'same-origin',
			signal,
		},
	);
	if (!isAnalyticsItemReport(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchAdminAnalytics(
	query: AnalyticsQuery = {},
	signal?: AbortSignal,
): Promise<AdminAnalyticsData> {
	const { data } = await fetchApiData(
		`/api/admin/analytics${analyticsQueryString(query)}`,
		{
			method: 'GET',
			headers: { Accept: 'application/json' },
			credentials: 'same-origin',
			signal,
		},
	);
	if (!isAdminAnalyticsData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export interface CreateUserAppealInput {	category: string;
	explanation: string;
	subject?: string;
	contactEmail?: string;
	evidenceReferences?: string[];
}

export interface CreateDomainAppealInput {
	category?: string;
	domain: string;
	scopes: AppealScope[];
	explanation: string;
	contactEmail?: string;
	evidenceReferences?: string[];
}

export async function submitUserAppeal(
	input: CreateUserAppealInput,
	signal?: AbortSignal,
): Promise<AppealSubmissionResult> {
	return postJson('/api/appeals/user', input, isAppealSubmissionResult, signal);
}

export async function submitDomainAppeal(
	input: CreateDomainAppealInput,
	signal?: AbortSignal,
): Promise<AppealSubmissionResult> {
	return postJson('/api/appeals/domain-owner', input, isAppealSubmissionResult, signal);
}

export async function fetchAppealStatus(
	reference: string,
	signal?: AbortSignal,
): Promise<AppealStatusData> {
	return postJson('/api/appeals/status', { reference }, isAppealStatusData, signal);
}

export async function verifyDomainAppeal(
	reference: string,
	signal?: AbortSignal,
): Promise<AppealVerificationResult> {
	return postJson('/api/appeals/domain-owner/verify', { reference }, isAppealVerificationResult, signal);
}

export async function withdrawAppeal(
	reference: string,
	signal?: AbortSignal,
): Promise<AppealStatusData> {
	return postJson('/api/appeals/withdraw', { reference }, isAppealStatusData, signal);
}

export type { AppealDecisionData };

export async function fetchMyBioPage(signal?: AbortSignal): Promise<BioPageData> {
	const { data } = await fetchApiData('/api/bio/me', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isBioPageData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchBioPages(signal?: AbortSignal): Promise<BioPageListData> {
	const { data } = await fetchApiData('/api/bio/pages', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isBioPageListData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function createBioPage(
	input: CreateBioPageInput,
	signal?: AbortSignal,
): Promise<BioPageData> {
	return postJson('/api/bio/pages', input, isBioPageData, signal);
}

export async function updateBioPage(
	pageId: string,
	input: UpdateBioPageInput,
	signal?: AbortSignal,
): Promise<BioPageData> {
	return sendJson(
		'PATCH',
		`/api/bio/pages/${encodeURIComponent(pageId)}`,
		input,
		isBioPageData,
		signal,
	);
}

export async function deleteBioPage(
	pageId: string,
	signal?: AbortSignal,
): Promise<DeleteBioPageData> {
	return sendJson(
		'DELETE',
		`/api/bio/pages/${encodeURIComponent(pageId)}`,
		undefined,
		isDeleteBioPageData,
		signal,
	);
}

export async function claimBioPage(signal?: AbortSignal): Promise<BioPageData> {
	return postJson('/api/bio/claim', undefined, isBioPageData, signal);
}

export async function fetchBioLinks(
	pageId: string,
	signal?: AbortSignal,
): Promise<BioLinkListData> {
	const { data } = await fetchApiData(`/api/bio/pages/${encodeURIComponent(pageId)}/links`, {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isBioLinkListData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function createBioLink(
	pageId: string,
	input: CreateBioLinkInput,
	signal?: AbortSignal,
): Promise<BioLinkData> {
	return postJson(
		`/api/bio/pages/${encodeURIComponent(pageId)}/links`,
		input,
		isBioLinkData,
		signal,
	);
}

export async function updateBioLink(
	pageId: string,
	id: string,
	input: UpdateBioLinkInput,
	signal?: AbortSignal,
): Promise<BioLinkData> {
	return sendJson(
		'PATCH',
		`/api/bio/pages/${encodeURIComponent(pageId)}/links/${encodeURIComponent(id)}`,
		input,
		isBioLinkData,
		signal,
	);
}

export async function deleteBioLink(
	pageId: string,
	id: string,
	signal?: AbortSignal,
): Promise<DeleteBioLinkData> {
	return sendJson(
		'DELETE',
		`/api/bio/pages/${encodeURIComponent(pageId)}/links/${encodeURIComponent(id)}`,
		undefined,
		isDeleteBioLinkData,
		signal,
	);
}

export async function uploadBioAvatar(
	pageId: string,
	file: Blob,
	signal?: AbortSignal,
): Promise<BioPageData> {
	const headers: Record<string, string> = {
		Accept: 'application/json',
		'Content-Type': file.type,
		...(await csrfHeader()),
	};
	const { data } = await fetchApiData(`/api/bio/pages/${encodeURIComponent(pageId)}/avatar`, {
		method: 'PUT',
		headers,
		body: file,
		credentials: 'same-origin',
		signal,
	});
	if (!isBioPageData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function deleteBioAvatar(
	pageId: string,
	signal?: AbortSignal,
): Promise<BioPageData> {
	return sendJson(
		'DELETE',
		`/api/bio/pages/${encodeURIComponent(pageId)}/avatar`,
		undefined,
		isBioPageData,
		signal,
	);
}

export async function fetchPublicBio(
	username: string,
	signal?: AbortSignal,
): Promise<PublicBioPageData> {
	const { data } = await fetchApiData(getPublicBioApiPath(username), {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isPublicBioPageData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchPastes(
	options: { search?: string } = {},
	signal?: AbortSignal,
): Promise<PasteListData> {
	const search = options.search?.trim() ?? '';
	const query = search.length > 0 ? `?q=${encodeURIComponent(search)}` : '';
	const { data } = await fetchApiData(`/api/pastes${query}`, {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isPasteListData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchPaste(id: string, signal?: AbortSignal): Promise<PasteData> {
	const { data } = await fetchApiData(`/api/pastes/${encodeURIComponent(id)}`, {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isPasteData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function createPaste(
	input: CreatePasteInput,
	signal?: AbortSignal,
): Promise<PasteData> {
	return postJson('/api/pastes', input, isPasteData, signal);
}

export async function updatePaste(
	id: string,
	input: UpdatePasteInput,
	signal?: AbortSignal,
): Promise<PasteData> {
	return sendJson(
		'PATCH',
		`/api/pastes/${encodeURIComponent(id)}`,
		input,
		isPasteData,
		signal,
	);
}

export async function deletePaste(id: string, signal?: AbortSignal): Promise<DeletePasteData> {
	return sendJson(
		'DELETE',
		`/api/pastes/${encodeURIComponent(id)}`,
		undefined,
		isDeletePasteData,
		signal,
	);
}

interface UnlockData {
	unlocked: boolean;
	expiresInSeconds: number;
}

function isUnlockData(value: unknown): value is UnlockData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		record.unlocked === true &&
		typeof record.expiresInSeconds === 'number' &&
		Number.isFinite(record.expiresInSeconds)
	);
}

export async function unlockPaste(
	id: string,
	password: string,
	signal?: AbortSignal,
): Promise<UnlockData> {
	return postJson(
		`/api/pastes/${encodeURIComponent(id)}/unlock`,
		{ password },
		isUnlockData,
		signal,
	);
}

export async function unlockBio(
	username: string,
	password: string,
	signal?: AbortSignal,
): Promise<UnlockData> {
	return postJson(
		`/api/bio/profile/${encodeURIComponent(username)}/unlock`,
		{ password },
		isUnlockData,
		signal,
	);
}

export async function uploadAccountAvatar(
	file: Blob,
	signal?: AbortSignal,
): Promise<AccountAvatarData> {
	const headers: Record<string, string> = {
		Accept: 'application/json',
		'Content-Type': file.type,
		...(await csrfHeader()),
	};
	const { data } = await fetchApiData('/api/auth/avatar', {
		method: 'PUT',
		headers,
		body: file,
		credentials: 'same-origin',
		signal,
	});
	if (!isAccountAvatarData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function deleteAccountAvatar(signal?: AbortSignal): Promise<AccountAvatarData> {
	return sendJson('DELETE', '/api/auth/avatar', undefined, isAccountAvatarData, signal);
}

export async function fetchFeedbackList(
	query: FeedbackListQuery = {},
	signal?: AbortSignal,
): Promise<FeedbackListData> {
	const search = new URLSearchParams();
	if (query.q?.trim()) search.set('q', query.q.trim());
	if (query.category) search.set('category', query.category);
	if (query.status) search.set('status', query.status);
	if (query.priority) search.set('priority', query.priority);
	if (query.label?.trim()) search.set('label', query.label.trim());
	if (query.sort) search.set('sort', query.sort);
	if (query.page) search.set('page', String(query.page));
	if (query.pageSize) search.set('pageSize', String(query.pageSize));
	const suffix = search.toString();
	const { data } = await fetchApiData(`/api/feedback${suffix ? `?${suffix}` : ''}`, {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isFeedbackListData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchMyFeedback(signal?: AbortSignal): Promise<FeedbackMineData> {
	const { data } = await fetchApiData('/api/feedback/mine', {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isFeedbackMineData(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function fetchFeedbackDetail(
	reference: string,
	signal?: AbortSignal,
): Promise<FeedbackDetail> {
	const { data } = await fetchApiData(`/api/feedback/${encodeURIComponent(reference)}`, {
		method: 'GET',
		headers: { Accept: 'application/json' },
		credentials: 'same-origin',
		signal,
	});
	if (!isFeedbackDetail(data)) {
		throw new ApiClientError(CLIENT_ERROR_CODES.INVALID_RESPONSE, { status: 200 });
	}
	return data;
}

export async function createFeedback(
	input: CreateFeedbackInput,
	signal?: AbortSignal,
): Promise<FeedbackSubmissionResult> {
	return postJson('/api/feedback', input, isFeedbackSubmissionResult, signal);
}

export async function updateFeedback(
	reference: string,
	input: UpdateFeedbackInput,
	signal?: AbortSignal,
): Promise<FeedbackDetail> {
	return sendJson(
		'PATCH',
		`/api/feedback/${encodeURIComponent(reference)}`,
		input,
		isFeedbackDetail,
		signal,
	);
}

export async function addFeedbackComment(
	reference: string,
	input: FeedbackCommentInput,
	signal?: AbortSignal,
): Promise<FeedbackCommentResult> {
	return postJson(
		`/api/feedback/${encodeURIComponent(reference)}/comments`,
		input,
		isFeedbackCommentResult,
		signal,
	);
}

export async function voteFeedback(
	reference: string,
	signal?: AbortSignal,
): Promise<FeedbackVoteData> {
	return sendJson(
		'POST',
		`/api/feedback/${encodeURIComponent(reference)}/vote`,
		undefined,
		isFeedbackVoteData,
		signal,
	);
}

export async function removeFeedbackVote(
	reference: string,
	signal?: AbortSignal,
): Promise<FeedbackVoteData> {
	return sendJson(
		'DELETE',
		`/api/feedback/${encodeURIComponent(reference)}/vote`,
		undefined,
		isFeedbackVoteData,
		signal,
	);
}
