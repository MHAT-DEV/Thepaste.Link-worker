import { API_ERROR_CODES } from '../../src/shared/api';
import { AUTH_COOKIE_NAMES } from '../../src/shared/auth';
import {
	isPreferenceLanguage,
	isPreferenceTheme,
	type LanguagePreferenceData,
	type PreferenceLanguage,
	type PreferenceTheme,
	type ThemePreferenceData,
} from '../../src/shared/preferences';
import { validateCsrf } from '../auth/csrf';
import { cookieHeaders, readCookie, serializeClearedSessionCookie } from '../auth/cookies';
import { lookupSession } from '../auth/sessions';
import { ApiProblem, methodNotAllowed, validationProblem } from '../http/problem';
import { successResponse } from '../http/response';
import { isPlainObject, readJsonBody, VALIDATION_CODES } from '../http/validation';

async function requireActiveUserId(request: Request, env: Env): Promise<string> {
	const lookup = await lookupSession(env.DB, request);
	if (lookup.status === 'disabled') {
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED, {
			headers: cookieHeaders([serializeClearedSessionCookie()]),
		});
	}
	if (lookup.status !== 'active') {
		const hasSessionCookie = readCookie(request, AUTH_COOKIE_NAMES.session) !== null;
		throw new ApiProblem(
			401,
			API_ERROR_CODES.UNAUTHENTICATED,
			hasSessionCookie ? { headers: cookieHeaders([serializeClearedSessionCookie()]) } : {},
		);
	}
	return lookup.user.id;
}

export async function handlePreferenceRequest(
	request: Request,
	env: Env,
	requestId: string,
	pathname: string,
): Promise<Response | null> {
	if (pathname === '/api/preferences/language') {
		if (request.method === 'GET') {
			const userId = await requireActiveUserId(request, env);
			const row = await env.DB
				.prepare('SELECT language FROM user_preferences WHERE user_id = ? LIMIT 1')
				.bind(userId)
				.first<{ language: PreferenceLanguage }>();
			const data: LanguagePreferenceData = { language: row?.language ?? null };
			return successResponse(data, requestId);
		}

		if (request.method === 'PUT') {
			validateCsrf(request);
			const userId = await requireActiveUserId(request, env);
			const body = await readJsonBody(request, { maxBytes: 4 * 1024 });
			if (!isPlainObject(body) || !isPreferenceLanguage(body.language)) {
				throw validationProblem([
					{ path: 'language', code: VALIDATION_CODES.PATTERN },
				]);
			}
			const language = body.language;
			const now = new Date().toISOString();
			await env.DB
				.prepare(
					`INSERT INTO user_preferences (user_id, language, updated_at)
					 VALUES (?, ?, ?)
					 ON CONFLICT(user_id) DO UPDATE SET
						language = excluded.language,
						updated_at = excluded.updated_at`,
				)
				.bind(userId, language, now)
				.run();
			const data: LanguagePreferenceData = { language };
			return successResponse(data, requestId);
		}

		throw methodNotAllowed(['GET', 'PUT']);
	}

	if (pathname !== '/api/preferences/theme') return null;

	if (request.method === 'GET') {
		const userId = await requireActiveUserId(request, env);
		const row = await env.DB
			.prepare('SELECT theme FROM user_theme_preferences WHERE user_id = ? LIMIT 1')
			.bind(userId)
			.first<{ theme: PreferenceTheme }>();
		const data: ThemePreferenceData = { theme: row?.theme ?? null };
		return successResponse(data, requestId);
	}

	if (request.method === 'PUT') {
		validateCsrf(request);
		const userId = await requireActiveUserId(request, env);
		const body = await readJsonBody(request, { maxBytes: 4 * 1024 });
		if (!isPlainObject(body) || !isPreferenceTheme(body.theme)) {
			throw validationProblem([{ path: 'theme', code: VALIDATION_CODES.PATTERN }]);
		}
		const theme = body.theme;
		const now = new Date().toISOString();
		await env.DB
			.prepare(
				`INSERT INTO user_theme_preferences (user_id, theme, updated_at)
				 VALUES (?, ?, ?)
				 ON CONFLICT(user_id) DO UPDATE SET
					theme = excluded.theme,
					updated_at = excluded.updated_at`,
			)
			.bind(userId, theme, now)
			.run();
		const data: ThemePreferenceData = { theme };
		return successResponse(data, requestId);
	}

	throw methodNotAllowed(['GET', 'PUT']);
}
