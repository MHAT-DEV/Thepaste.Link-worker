/**
 * Shared Feedback Centre contract used by the Worker and browser client.
 * Reference strings are public identifiers; internal ids and owner hashes stay
 * server-side and are never returned in public API payloads.
 */

export const FEEDBACK_CATEGORIES = [
	'BUG_REPORT',
	'FEATURE_REQUEST',
	'SERVICE_REQUEST',
	'GENERAL_FEEDBACK',
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_STATUSES = [
	'OPEN',
	'UNDER_REVIEW',
	'PLANNED',
	'IN_PROGRESS',
	'NEED_MORE_INFO',
	'COMPLETED',
	'REJECTED',
	'DUPLICATE',
	'CLOSED',
] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export const FEEDBACK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'] as const;
export type FeedbackPriority = (typeof FEEDBACK_PRIORITIES)[number];

export const FEEDBACK_VISIBILITIES = ['public', 'private'] as const;
export type FeedbackVisibility = (typeof FEEDBACK_VISIBILITIES)[number];

export const FEEDBACK_SORTS = ['newest', 'updated', 'discussed'] as const;
export type FeedbackSort = (typeof FEEDBACK_SORTS)[number];

export const FEEDBACK_LIMITS = {
	titleMinLength: 3,
	titleMaxLength: 160,
	descriptionMinLength: 10,
	descriptionMaxLength: 8000,
	reproductionStepsMaxLength: 6000,
	expectedBehaviorMaxLength: 4000,
	actualBehaviorMaxLength: 4000,
	technicalInfoMaxLength: 200,
	evidenceUrlMaxLength: 1000,
	evidenceUrlMaxCount: 10,
	contactEmailMaxLength: 320,
	commentMinLength: 1,
	commentMaxLength: 4000,
	resolutionSummaryMaxLength: 4000,
	reviewReasonMaxLength: 1000,
	labelsMaxCount: 8,
	labelMaxLength: 32,
	searchMaxLength: 100,
	listPageSizeDefault: 20,
	listPageSizeMax: 50,
	duplicateWindowHours: 24,
	referenceAttempts: 8,
} as const;

export const FEEDBACK_JSON_MAX_BYTES = 128 * 1024;

export const FEEDBACK_RATE_LIMITS = {
	create: { limit: 10, windowSeconds: 60 * 60 },
	edit: { limit: 20, windowSeconds: 15 * 60 },
	comment: { limit: 30, windowSeconds: 15 * 60 },
	vote: { limit: 60, windowSeconds: 15 * 60 },
	reviewerMutation: { limit: 120, windowSeconds: 15 * 60 },
} as const;

export const FEEDBACK_REFERENCE_PATTERN = /^FB-[A-Z0-9]{8,12}$/;
export const FEEDBACK_LABEL_PATTERN = /^[a-z0-9][a-z0-9-]{1,30}$/;
export const FEEDBACK_COMMENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export function isFeedbackCategory(value: unknown): value is FeedbackCategory {
	return typeof value === 'string' && (FEEDBACK_CATEGORIES as readonly string[]).includes(value);
}

export function isFeedbackStatus(value: unknown): value is FeedbackStatus {
	return typeof value === 'string' && (FEEDBACK_STATUSES as readonly string[]).includes(value);
}

export function isFeedbackPriority(value: unknown): value is FeedbackPriority {
	return typeof value === 'string' && (FEEDBACK_PRIORITIES as readonly string[]).includes(value);
}

export function isFeedbackVisibility(value: unknown): value is FeedbackVisibility {
	return typeof value === 'string' && (FEEDBACK_VISIBILITIES as readonly string[]).includes(value);
}

export function isFeedbackSort(value: unknown): value is FeedbackSort {
	return typeof value === 'string' && (FEEDBACK_SORTS as readonly string[]).includes(value);
}

export function getFeedbackPublicPath(reference: string): string {
	return `/feedback/${reference}`;
}

export interface FeedbackSummary {
	reference: string;
	title: string;
	category: FeedbackCategory;
	status: FeedbackStatus;
	priority: FeedbackPriority;
	labels: string[];
	visibility: FeedbackVisibility;
	createdAt: string;
	updatedAt: string;
	helpfulCount: number;
	commentCount: number;
}

export interface FeedbackComment {
	id: string;
	parentCommentId: string | null;
	body: string;
	authorType: 'guest' | 'member';
	isOwn: boolean;
	createdAt: string;
	updatedAt: string;
}

export interface FeedbackStatusHistoryEntry {
	fromStatus: FeedbackStatus | null;
	toStatus: FeedbackStatus;
	fromPriority: FeedbackPriority | null;
	toPriority: FeedbackPriority;
	reason?: string | null;
	createdAt: string;
}

export interface FeedbackDetail extends FeedbackSummary {
	description: string;
	reproductionSteps: string;
	expectedBehavior: string;
	actualBehavior: string;
	resolutionSummary: string;
	hasVoted: boolean;
	isOwner: boolean;
	canModerate: boolean;
	comments: FeedbackComment[];
	statusHistory: FeedbackStatusHistoryEntry[];
	// Present only for the submitter or an authorized reviewer.
	contactEmail?: string | null;
	evidenceUrls?: string[];
	browserInfo?: string;
	osInfo?: string;
	deviceInfo?: string;
	submitterType?: 'guest' | 'member';
}

export interface FeedbackSubmissionResult {
	reference: string;
	visibility: FeedbackVisibility;
	status: FeedbackStatus;
	priority: FeedbackPriority;
	createdAt: string;
}

export interface FeedbackListData {
	items: FeedbackSummary[];
	page: number;
	pageSize: number;
	total: number;
	totalPages: number;
	sort: FeedbackSort;
}

export interface FeedbackMineData extends FeedbackListData {
	accountType: 'guest' | 'member' | 'none';
}

export interface CreateFeedbackInput {
	title: string;
	category: FeedbackCategory;
	description: string;
	reproductionSteps?: string;
	expectedBehavior?: string;
	actualBehavior?: string;
	browserInfo?: string;
	osInfo?: string;
	deviceInfo?: string;
	evidenceUrls?: string[];
	contactEmail?: string | null;
	visibility: FeedbackVisibility;
}

export type UpdateFeedbackInput = Partial<CreateFeedbackInput>;

export interface FeedbackCommentInput {
	body: string;
	parentCommentId?: string | null;
}

export interface FeedbackListQuery {
	q?: string;
	category?: FeedbackCategory;
	status?: FeedbackStatus;
	priority?: FeedbackPriority;
	label?: string;
	sort?: FeedbackSort;
	page?: number;
	pageSize?: number;
}

export interface FeedbackCommentResult {
	comment: FeedbackComment;
	commentCount: number;
}

export interface FeedbackVoteData {
	reference: string;
	helpfulCount: number;
	hasVoted: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isFeedbackSummary(value: unknown): value is FeedbackSummary {
	if (!isRecord(value)) return false;
	return (
		typeof value.reference === 'string' &&
		typeof value.title === 'string' &&
		isFeedbackCategory(value.category) &&
		isFeedbackStatus(value.status) &&
		isFeedbackPriority(value.priority) &&
		isStringArray(value.labels) &&
		isFeedbackVisibility(value.visibility) &&
		typeof value.createdAt === 'string' &&
		typeof value.updatedAt === 'string' &&
		typeof value.helpfulCount === 'number' &&
		typeof value.commentCount === 'number'
	);
}

export function isFeedbackListData(value: unknown): value is FeedbackListData {
	if (!isRecord(value)) return false;
	return (
		Array.isArray(value.items) &&
		value.items.every(isFeedbackSummary) &&
		typeof value.page === 'number' &&
		typeof value.pageSize === 'number' &&
		typeof value.total === 'number' &&
		typeof value.totalPages === 'number' &&
		isFeedbackSort(value.sort)
	);
}

export function isFeedbackMineData(value: unknown): value is FeedbackMineData {
	return (
		isFeedbackListData(value) &&
		isRecord(value) &&
		(value.accountType === 'guest' || value.accountType === 'member' || value.accountType === 'none')
	);
}

export function isFeedbackComment(value: unknown): value is FeedbackComment {
	if (!isRecord(value)) return false;
	return (
		typeof value.id === 'string' &&
		(value.parentCommentId === null || typeof value.parentCommentId === 'string') &&
		typeof value.body === 'string' &&
		(value.authorType === 'guest' || value.authorType === 'member') &&
		typeof value.isOwn === 'boolean' &&
		typeof value.createdAt === 'string' &&
		typeof value.updatedAt === 'string'
	);
}

export function isFeedbackDetail(value: unknown): value is FeedbackDetail {
	if (!isRecord(value) || !isFeedbackSummary(value)) return false;
	return (
		typeof value.description === 'string' &&
		typeof value.reproductionSteps === 'string' &&
		typeof value.expectedBehavior === 'string' &&
		typeof value.actualBehavior === 'string' &&
		typeof value.resolutionSummary === 'string' &&
		typeof value.hasVoted === 'boolean' &&
		typeof value.isOwner === 'boolean' &&
		typeof value.canModerate === 'boolean' &&
		Array.isArray(value.comments) &&
		value.comments.every(isFeedbackComment) &&
		Array.isArray(value.statusHistory)
	);
}

export function isFeedbackSubmissionResult(value: unknown): value is FeedbackSubmissionResult {
	if (!isRecord(value)) return false;
	return (
		typeof value.reference === 'string' &&
		isFeedbackVisibility(value.visibility) &&
		isFeedbackStatus(value.status) &&
		isFeedbackPriority(value.priority) &&
		typeof value.createdAt === 'string'
	);
}

export function isFeedbackCommentResult(value: unknown): value is FeedbackCommentResult {
	if (!isRecord(value)) return false;
	return isFeedbackComment(value.comment) && typeof value.commentCount === 'number';
}

export function isFeedbackVoteData(value: unknown): value is FeedbackVoteData {
	if (!isRecord(value)) return false;
	return (
		typeof value.reference === 'string' &&
		typeof value.helpfulCount === 'number' &&
		typeof value.hasVoted === 'boolean'
	);
}
