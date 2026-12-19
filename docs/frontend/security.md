# Frontend security

Server-side enforcement lives in the Worker; this page covers the browser-side controls. See [../SECURITY.md](../SECURITY.md) for the full security model.

## Content Security Policy

HTML responses receive:

```text
default-src 'self'; script-src 'self' 'sha256-0+AmS6j3fJ4dImu4JEWmgdzKwWzuPpqm5WJv9eEUf9E=';
script-src-elem 'self' 'sha256-0+AmS6j3fJ4dImu4JEWmgdzKwWzuPpqm5WJv9eEUf9E=' https://static.cloudflareinsights.com;
require-trusted-types-for 'script'; trusted-types thepaste-jsonld;
style-src 'self'; img-src 'self' data:; font-src 'self';
connect-src 'self' https://cloudflareinsights.com;
object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';
manifest-src 'self'
```

- No `unsafe-inline`, `unsafe-eval`, or wildcard hosts.
- The only external script allowance is Cloudflare Web Analytics, which the zone injects. The RUM endpoint is covered by `connect-src`.
- The single script hash authorizes the pre-paint theme initializer that `index.html` inlines at build time from `public/theme-init.js`. `test/security-headers.spec.ts` recomputes the hash from that file, so the two cannot drift silently.
- All CSS and JavaScript are bundled same-origin files. Inline styles are not used except for documented dynamic geometry.
- API and image responses use narrower CSP profiles (`default-src 'none'`).

## Trusted Types

`require-trusted-types-for 'script'` is enforced. The single policy, `thepaste-jsonld`, is implemented in `src/lib/trustedTypes.ts`:

- It creates text only for non-executable `application/ld+json` metadata elements.
- It parses the input as JSON and rejects anything that is not a JSON-LD object or array.
- There is no default policy and no pass-through sink.

Markdown and documentation are parsed into React elements, never assigned through `innerHTML`.

## Safe Markdown and user content

- `markdown-it` is configured with raw HTML disabled.
- User content renders as React text nodes and elements.
- Links are normalized and allow only `http:`, `https:`, and `mailto:` (docs); unsafe schemes such as `javascript:` and `data:` render as inert text.
- External links use `target="_blank"` with `rel="noopener noreferrer"` (docs also add `nofollow`).
- Images accept only validated local documentation paths or allowed remote schemes.
- Paste content is never executed. Code highlighting is display-only.

## Authentication and CSRF in the client

- Session and CSRF cookies are set by the Worker. The session cookie is `HttpOnly`; the client can read only the CSRF cookie.
- Mutations send `X-CSRF-Token` read from `__Host-thepaste_csrf`; the server also validates Origin / Sec-Fetch-Site.
- The client never stores session tokens or passwords in `localStorage`.
- `AuthProvider` treats the explicit anonymous response and `401 UNAUTHENTICATED` as guest state; `403`, `500`, malformed responses, and network failures surface as errors.
- Password-protected items use item-scoped grant cookies set by the server; the client never sees the grant token value.
- Private content is never cached in the UI after sign-out; route guards redirect but are not a security boundary.

## URL and redirect safety

- Short-link destinations are validated server-side as absolute `http`/`https` URLs.
- The countdown page never embeds the destination in HTML or script.
- Public Bio links are validated before rendering and opened with `noopener noreferrer nofollow`.
- Never fetch arbitrary user-provided URLs in the browser.

## Secrets and data boundaries

- The browser bundle contains no Worker secrets. Only public configuration (`APP_ORIGIN`, limits, format lists) lives in `src/shared/`.
- The admin bootstrap secret is sent only in the explicit claim request header, never stored in the client.
- Do not log cookies, tokens, passwords, or user content.
- Error tracking uses stable codes and request IDs, not sensitive payloads.

## Related documents

- [../SECURITY.md](../SECURITY.md)
- [../AUTH.md](../AUTH.md)
- [../API.md](../API.md)
