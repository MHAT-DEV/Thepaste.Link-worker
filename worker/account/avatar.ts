import { API_ERROR_CODES } from '../../src/shared/api';
import type { AccountAvatarData } from '../../src/shared/auth';
import { BIO_AVATAR_MAX_BYTES, isBioAvatarType } from '../../src/shared/bio';
import { validateCsrf } from '../auth/csrf';
import { lookupSession } from '../auth/sessions';
import {
	avatarContentTypeForKey,
	avatarExtensionForType,
	detectAvatarImageType,
} from '../bio/avatar';
import { ApiProblem } from '../http/problem';
import { successResponse } from '../http/response';
import { applySecurityHeaders } from '../http/security';

async function requireActiveSession(
	request: Request,
	env: Env,
): Promise<{ userId: string; sessionId: string }> {
	const lookup = await lookupSession(env.DB, request);
	if (lookup.status !== 'active') {
		throw new ApiProblem(401, API_ERROR_CODES.UNAUTHENTICATED);
	}
	return { userId: lookup.user.id, sessionId: lookup.sessionId };
}

async function readBoundedBytes(request: Request, maxBytes: number): Promise<Uint8Array> {
	const reader = request.body?.getReader();
	if (!reader) return new Uint8Array();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (!value) continue;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel();
			throw new ApiProblem(413, API_ERROR_CODES.PAYLOAD_TOO_LARGE, {
				params: { maxBytes },
			});
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

function avatarUrl(updatedAt: string, hasAvatar: boolean): string | null {
	return hasAvatar ? `/api/auth/avatar?v=${encodeURIComponent(updatedAt)}` : null;
}

export async function handleGetAccountAvatar(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	const { userId } = await requireActiveSession(request, env);
	const row = await env.DB.prepare('SELECT avatar_key FROM users WHERE id = ? LIMIT 1')
		.bind(userId)
		.first<{ avatar_key: string | null }>();
	if (!row?.avatar_key) throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
	const object = await env.BUCKET.get(row.avatar_key);
	if (!object) throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
	const contentType = avatarContentTypeForKey(row.avatar_key);
	if (!contentType) throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
	const headers = new Headers({
		'Content-Type': contentType,
		'Content-Length': String(object.size),
		'Cache-Control': 'private, no-cache',
		'X-Content-Type-Options': 'nosniff',
	});
	return applySecurityHeaders(
		new Response(request.method === 'HEAD' ? null : object.body, { status: 200, headers }),
		'image',
		requestId,
	);
}

export async function handleUploadAccountAvatar(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	validateCsrf(request);
	const { userId } = await requireActiveSession(request, env);
	const rawType = request.headers.get('content-type');
	const mediaType = rawType?.split(';', 1)[0]?.trim().toLowerCase() ?? '';
	if (!isBioAvatarType(mediaType)) {
		throw new ApiProblem(415, API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE);
	}
	const declaredLength = request.headers.get('content-length');
	if (declaredLength && Number(declaredLength) > BIO_AVATAR_MAX_BYTES) {
		throw new ApiProblem(413, API_ERROR_CODES.PAYLOAD_TOO_LARGE, {
			params: { maxBytes: BIO_AVATAR_MAX_BYTES },
		});
	}
	const bytes = await readBoundedBytes(request, BIO_AVATAR_MAX_BYTES);
	const detected = detectAvatarImageType(bytes);
	if (!detected || detected !== mediaType) {
		throw new ApiProblem(422, API_ERROR_CODES.VALIDATION_FAILED, {
			issues: [{ path: 'file', code: 'INVALID_FILE_TYPE' }],
		});
	}

	const previous = await env.DB.prepare('SELECT avatar_key FROM users WHERE id = ? LIMIT 1')
		.bind(userId)
		.first<{ avatar_key: string | null }>();
	const key = `account-avatars/${userId}/${crypto.randomUUID()}.${avatarExtensionForType(detected)}`;
	await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: detected } });
	const now = new Date().toISOString();
	try {
		await env.DB.prepare('UPDATE users SET avatar_key = ?, updated_at = ? WHERE id = ?')
			.bind(key, now, userId)
			.run();
	} catch (error) {
		await env.BUCKET.delete(key).catch(() => undefined);
		throw error;
	}
	if (previous?.avatar_key && previous.avatar_key !== key) {
		await env.BUCKET.delete(previous.avatar_key).catch(() => undefined);
	}
	const data: AccountAvatarData = { avatarUrl: avatarUrl(now, true), updatedAt: now };
	return successResponse(data, requestId);
}

export async function handleDeleteAccountAvatar(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	validateCsrf(request);
	const { userId } = await requireActiveSession(request, env);
	const previous = await env.DB.prepare('SELECT avatar_key FROM users WHERE id = ? LIMIT 1')
		.bind(userId)
		.first<{ avatar_key: string | null }>();
	const now = new Date().toISOString();
	await env.DB.prepare('UPDATE users SET avatar_key = NULL, updated_at = ? WHERE id = ?')
		.bind(now, userId)
		.run();
	if (previous?.avatar_key) {
		await env.BUCKET.delete(previous.avatar_key).catch(() => undefined);
	}
	const data: AccountAvatarData = { avatarUrl: null, updatedAt: now };
	return successResponse(data, requestId);
}
