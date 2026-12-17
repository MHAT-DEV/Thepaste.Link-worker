import {
	FEEDBACK_CATEGORIES,
	FEEDBACK_LABEL_PATTERN,
	FEEDBACK_LIMITS,
	FEEDBACK_PRIORITIES,
	FEEDBACK_STATUSES,
	FEEDBACK_VISIBILITIES,
	isFeedbackCategory,
	isFeedbackPriority,
	isFeedbackStatus,
	isFeedbackVisibility,
	type FeedbackCategory,
	type FeedbackPriority,
	type FeedbackStatus,
	type FeedbackVisibility,
} from '../../src/shared/feedback';
import { validationProblem } from '../http/problem';
import {
	ValidationCollector,
	isPlainObject,
	readStringField,
	requireObject,
	VALIDATION_CODES,
} from '../http/validation';

export interface CreateFeedbackPayload {
	title: string;
	category: FeedbackCategory;
	description: string;
	reproductionSteps: string;
	expectedBehavior: string;
	actualBehavior: string;
	browserInfo: string;
	osInfo: string;
	deviceInfo: string;
	evidenceUrls: string[];
	contactEmail: string | null;
	visibility: FeedbackVisibility;
}

export interface UpdateFeedbackPayload {
	title?: string;
	category?: FeedbackCategory;
	description?: string;
	reproductionSteps?: string;
	expectedBehavior?: string;
	actualBehavior?: string;
	browserInfo?: string;
	osInfo?: string;
	deviceInfo?: string;
	evidenceUrls?: string[];
	contactEmail?: string | null;
	visibility?: FeedbackVisibility;
}

export interface FeedbackCommentPayload {
	body: string;
	parentCommentId: string | null;
}

export interface FeedbackReviewerPayload {
	status?: FeedbackStatus;
	priority?: FeedbackPriority;
	labels?: string[];
	resolutionSummary?: string;
	reason?: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COMMENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function requireObjectOrThrow(body: unknown): Record<string, unknown> {
	const collector = new ValidationCollector();
	const source = requireObject(body, collector);
	if (!source || collector.hasIssues) {
		throw validationProblem(collector.hasIssues ? collector.issues : [{ path: 'body', code: VALIDATION_CODES.TYPE }]);
	}
	return source;
}

function readOptionalText(
	source: Record<string, unknown>,
	field: string,
	maxLength: number,
	collector: ValidationCollector,
	defaultValue = '',
): string {
	if (!Object.hasOwn(source, field) || source[field] === undefined || source[field] === null) {
		return defaultValue;
	}
	if (typeof source[field] !== 'string') {
		collector.add(field, VALIDATION_CODES.TYPE);
		return defaultValue;
	}
	const value = source[field].trim();
	if (value.length > maxLength) {
		collector.add(field, VALIDATION_CODES.TOO_LONG, { max: maxLength });
		return defaultValue;
	}
	return value;
}

function readEmail(
	source: Record<string, unknown>,
	collector: ValidationCollector,
	requiredFieldPresence = false,
): string | null | undefined {
	if (!Object.hasOwn(source, 'contactEmail')) {
		return requiredFieldPresence ? undefined : null;
	}
	const raw = source.contactEmail;
	if (raw === undefined || raw === null || raw === '') return null;
	if (typeof raw !== 'string') {
		collector.add('contactEmail', VALIDATION_CODES.TYPE);
		return null;
	}
	const value = raw.trim();
	if (value.length === 0) return null;
	if (value.length > FEEDBACK_LIMITS.contactEmailMaxLength) {
		collector.add('contactEmail', VALIDATION_CODES.TOO_LONG, {
			max: FEEDBACK_LIMITS.contactEmailMaxLength,
		});
		return null;
	}
	if (!EMAIL_PATTERN.test(value)) {
		collector.add('contactEmail', VALIDATION_CODES.INVALID_EMAIL);
		return null;
	}
	return value;
}

export function normalizeEvidenceUrl(raw: string): string | null {
	const value = raw.trim();
	if (!value || value.length > FEEDBACK_LIMITS.evidenceUrlMaxLength) return null;
	if (/[\u0000-\u001f\u007f\s"'<>`]/.test(value)) return null;
	try {
		const parsed = new URL(value);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
		return parsed.toString();
	} catch {
		return null;
	}
}

function readEvidenceUrls(
	source: Record<string, unknown>,
	collector: ValidationCollector,
	fieldPresent: boolean,
): string[] | undefined {
	if (!fieldPresent) return undefined;
	const raw = source.evidenceUrls;
	if (raw === undefined || raw === null) return [];
	if (!Array.isArray(raw)) {
		collector.add('evidenceUrls', VALIDATION_CODES.TYPE);
		return [];
	}
	if (raw.length > FEEDBACK_LIMITS.evidenceUrlMaxCount) {
		collector.add('evidenceUrls', VALIDATION_CODES.LIMIT_REACHED, {
			max: FEEDBACK_LIMITS.evidenceUrlMaxCount,
		});
		return [];
	}
	const urls: string[] = [];
	for (let index = 0; index < raw.length; index += 1) {
		const entry = raw[index];
		if (typeof entry !== 'string') {
			collector.add(`evidenceUrls.${index}`, VALIDATION_CODES.TYPE);
			continue;
		}
		const trimmed = entry.trim();
		if (!trimmed) continue;
		const normalized = normalizeEvidenceUrl(trimmed);
		if (!normalized) {
			collector.add(`evidenceUrls.${index}`, VALIDATION_CODES.INVALID_EVIDENCE_URL);
			continue;
		}
		if (!urls.includes(normalized)) urls.push(normalized);
	}
	return urls;
}

function readTitle(raw: unknown, collector: ValidationCollector): string {
	if (typeof raw !== 'string' || raw.trim().length === 0) {
		collector.add('title', VALIDATION_CODES.REQUIRED);
		return '';
	}
	const value = raw.trim();
	if (value.length < FEEDBACK_LIMITS.titleMinLength) {
		collector.add('title', VALIDATION_CODES.TOO_SHORT, { min: FEEDBACK_LIMITS.titleMinLength });
	}
	if (value.length > FEEDBACK_LIMITS.titleMaxLength) {
		collector.add('title', VALIDATION_CODES.TOO_LONG, { max: FEEDBACK_LIMITS.titleMaxLength });
	}
	return value;
}

function readCategory(raw: unknown, collector: ValidationCollector): FeedbackCategory {
	if (!isFeedbackCategory(raw)) {
		collector.add('category', VALIDATION_CODES.UNSUPPORTED_CATEGORY);
		return 'GENERAL_FEEDBACK';
	}
	return raw;
}

function readDescription(raw: unknown, collector: ValidationCollector): string {
	if (typeof raw !== 'string' || raw.trim().length === 0) {
		collector.add('description', VALIDATION_CODES.REQUIRED);
		return '';
	}
	const value = raw.trim();
	if (value.length < FEEDBACK_LIMITS.descriptionMinLength) {
		collector.add('description', VALIDATION_CODES.TOO_SHORT, {
			min: FEEDBACK_LIMITS.descriptionMinLength,
		});
	}
	if (value.length > FEEDBACK_LIMITS.descriptionMaxLength) {
		collector.add('description', VALIDATION_CODES.TOO_LONG, {
			max: FEEDBACK_LIMITS.descriptionMaxLength,
		});
	}
	return value;
}

function readVisibility(raw: unknown, collector: ValidationCollector): FeedbackVisibility {
	if (!isFeedbackVisibility(raw)) {
		collector.add('visibility', VALIDATION_CODES.UNSUPPORTED_VISIBILITY);
		return 'private';
	}
	return raw;
}

export function parseCreateFeedbackPayload(body: unknown): CreateFeedbackPayload {
	const source = requireObjectOrThrow(body);
	const collector = new ValidationCollector();
	const title = readTitle(source.title, collector);
	const category = readCategory(source.category, collector);
	const description = readDescription(source.description, collector);
	const reproductionSteps = readOptionalText(
		source,
		'reproductionSteps',
		FEEDBACK_LIMITS.reproductionStepsMaxLength,
		collector,
	);
	const expectedBehavior = readOptionalText(
		source,
		'expectedBehavior',
		FEEDBACK_LIMITS.expectedBehaviorMaxLength,
		collector,
	);
	const actualBehavior = readOptionalText(
		source,
		'actualBehavior',
		FEEDBACK_LIMITS.actualBehaviorMaxLength,
		collector,
	);
	const browserInfo = readOptionalText(
		source,
		'browserInfo',
		FEEDBACK_LIMITS.technicalInfoMaxLength,
		collector,
	);
	const osInfo = readOptionalText(source, 'osInfo', FEEDBACK_LIMITS.technicalInfoMaxLength, collector);
	const deviceInfo = readOptionalText(
		source,
		'deviceInfo',
		FEEDBACK_LIMITS.technicalInfoMaxLength,
		collector,
	);
	const evidenceUrls = readEvidenceUrls(source, collector, Object.hasOwn(source, 'evidenceUrls')) ?? [];
	const contactEmail = readEmail(source, collector) ?? null;
	const visibility = Object.hasOwn(source, 'visibility')
		? readVisibility(source.visibility, collector)
		: 'private';
	collector.throwIfInvalid();
	return {
		title,
		category,
		description,
		reproductionSteps,
		expectedBehavior,
		actualBehavior,
		browserInfo,
		osInfo,
		deviceInfo,
		evidenceUrls,
		contactEmail,
		visibility,
	};
}

export function parseUpdateFeedbackPayload(body: unknown): UpdateFeedbackPayload {
	const source = requireObjectOrThrow(body);
	const collector = new ValidationCollector();
	const payload: UpdateFeedbackPayload = {};
	if (Object.hasOwn(source, 'title')) payload.title = readTitle(source.title, collector);
	if (Object.hasOwn(source, 'category')) payload.category = readCategory(source.category, collector);
	if (Object.hasOwn(source, 'description')) {
		payload.description = readDescription(source.description, collector);
	}
	if (Object.hasOwn(source, 'reproductionSteps')) {
		payload.reproductionSteps = readOptionalText(
			source,
			'reproductionSteps',
			FEEDBACK_LIMITS.reproductionStepsMaxLength,
			collector,
		);
	}
	if (Object.hasOwn(source, 'expectedBehavior')) {
		payload.expectedBehavior = readOptionalText(
			source,
			'expectedBehavior',
			FEEDBACK_LIMITS.expectedBehaviorMaxLength,
			collector,
		);
	}
	if (Object.hasOwn(source, 'actualBehavior')) {
		payload.actualBehavior = readOptionalText(
			source,
			'actualBehavior',
			FEEDBACK_LIMITS.actualBehaviorMaxLength,
			collector,
		);
	}
	if (Object.hasOwn(source, 'browserInfo')) {
		payload.browserInfo = readOptionalText(
			source,
			'browserInfo',
			FEEDBACK_LIMITS.technicalInfoMaxLength,
			collector,
		);
	}
	if (Object.hasOwn(source, 'osInfo')) {
		payload.osInfo = readOptionalText(source, 'osInfo', FEEDBACK_LIMITS.technicalInfoMaxLength, collector);
	}
	if (Object.hasOwn(source, 'deviceInfo')) {
		payload.deviceInfo = readOptionalText(
			source,
			'deviceInfo',
			FEEDBACK_LIMITS.technicalInfoMaxLength,
			collector,
		);
	}
	if (Object.hasOwn(source, 'evidenceUrls')) {
		payload.evidenceUrls = readEvidenceUrls(source, collector, true) ?? [];
	}
	if (Object.hasOwn(source, 'contactEmail')) {
		const email = readEmail(source, collector, true);
		if (email !== undefined) payload.contactEmail = email;
	}
	if (Object.hasOwn(source, 'visibility')) {
		payload.visibility = readVisibility(source.visibility, collector);
	}
	collector.throwIfInvalid();
	if (Object.keys(payload).length === 0) {
		throw validationProblem([{ path: 'body', code: VALIDATION_CODES.REQUIRED }]);
	}
	return payload;
}

export function parseFeedbackCommentPayload(body: unknown): FeedbackCommentPayload {
	const source = requireObjectOrThrow(body);
	const collector = new ValidationCollector();
	const commentBody = readStringField(source, 'body', collector, {
		required: true,
		minLength: FEEDBACK_LIMITS.commentMinLength,
		maxLength: FEEDBACK_LIMITS.commentMaxLength,
	});
	let parentCommentId: string | null = null;
	if (Object.hasOwn(source, 'parentCommentId') && source.parentCommentId !== null && source.parentCommentId !== undefined) {
		if (typeof source.parentCommentId !== 'string' || !COMMENT_ID_PATTERN.test(source.parentCommentId)) {
			collector.add('parentCommentId', VALIDATION_CODES.PATTERN);
		} else {
			parentCommentId = source.parentCommentId;
		}
	}
	collector.throwIfInvalid();
	return { body: commentBody ?? '', parentCommentId };
}

export function parseFeedbackReviewerPayload(body: unknown): FeedbackReviewerPayload {
	const source = requireObjectOrThrow(body);
	const collector = new ValidationCollector();
	const payload: FeedbackReviewerPayload = {};
	if (Object.hasOwn(source, 'status')) {
		if (!isFeedbackStatus(source.status)) collector.add('status', VALIDATION_CODES.UNSUPPORTED_STATUS);
		else payload.status = source.status;
	}
	if (Object.hasOwn(source, 'priority')) {
		if (!isFeedbackPriority(source.priority)) {
			collector.add('priority', VALIDATION_CODES.UNSUPPORTED_PRIORITY);
		} else {
			payload.priority = source.priority;
		}
	}
	if (Object.hasOwn(source, 'labels')) {
		if (!Array.isArray(source.labels)) {
			collector.add('labels', VALIDATION_CODES.TYPE);
		} else if (source.labels.length > FEEDBACK_LIMITS.labelsMaxCount) {
			collector.add('labels', VALIDATION_CODES.LIMIT_REACHED, {
				max: FEEDBACK_LIMITS.labelsMaxCount,
			});
		} else {
			const labels: string[] = [];
			for (let index = 0; index < source.labels.length; index += 1) {
				const raw = source.labels[index];
				if (typeof raw !== 'string') {
					collector.add(`labels.${index}`, VALIDATION_CODES.TYPE);
					continue;
				}
				const slug = raw.trim().toLowerCase();
				if (!FEEDBACK_LABEL_PATTERN.test(slug)) {
					collector.add(`labels.${index}`, VALIDATION_CODES.UNSUPPORTED_LABEL);
					continue;
				}
				if (!labels.includes(slug)) labels.push(slug);
			}
			payload.labels = labels;
		}
	}
	if (Object.hasOwn(source, 'resolutionSummary')) {
		const summary = readOptionalText(
			source,
			'resolutionSummary',
			FEEDBACK_LIMITS.resolutionSummaryMaxLength,
			collector,
		);
		payload.resolutionSummary = summary;
	}
	if (Object.hasOwn(source, 'reason') && source.reason !== null && source.reason !== undefined) {
		if (typeof source.reason !== 'string') {
			collector.add('reason', VALIDATION_CODES.TYPE);
		} else {
			const reason = source.reason.trim();
			if (reason.length > FEEDBACK_LIMITS.reviewReasonMaxLength) {
				collector.add('reason', VALIDATION_CODES.TOO_LONG, {
					max: FEEDBACK_LIMITS.reviewReasonMaxLength,
				});
			} else {
				payload.reason = reason.length > 0 ? reason : null;
			}
		}
	}
	collector.throwIfInvalid();
	if (
		payload.status === undefined &&
		payload.priority === undefined &&
		payload.labels === undefined &&
		payload.resolutionSummary === undefined
	) {
		throw validationProblem([{ path: 'body', code: VALIDATION_CODES.REQUIRED }]);
	}
	return payload;
}

export function parseFeedbackReference(raw: string): string | null {
	const value = raw.trim().toUpperCase();
	return /^FB-[A-Z0-9]{8,12}$/.test(value) ? value : null;
}

export { FEEDBACK_CATEGORIES, FEEDBACK_PRIORITIES, FEEDBACK_STATUSES, FEEDBACK_VISIBILITIES };
