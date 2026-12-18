## Content formats and limits

| Item | Guest | Member |
| --- | --- | --- |
| Maximum content size | 32 KiB | FREE 256 KiB · MOD 512 KiB · ADMIN up to 1 MiB |
| Allowed visibility | Unlisted only | Public, Unlisted, Private |
| Ownership key | Browser cookie | Account session |
| Title length | Up to 120 characters | Up to 120 characters |
| Password length | 8-128 characters | 8-128 characters |

Text Sharing accepts UTF-8 text-based content in these formats:

- Plain Text and Other UTF-8 Text — preserved as plain text.
- Formatted Text and Markdown — safe Markdown preview without raw HTML or unsafe links.
- Source Code — line numbers and syntax highlighting for a selected or detected language.
- Configuration Files, JSON, XML, YAML, SQL, Logs, and Terminal Output — monospace, preserving indentation and whitespace, with syntax highlighting where supported.

Titles are optional. Empty content and invalid UTF-8 are rejected. Content is stored as text and is never executed as HTML, script, or code. Every viewer provides copy-content functionality for the shared text.

## Visibility

- **Public** and **Unlisted** text shares can be opened by anyone who has the link. Use Public for content intended for broad sharing and Unlisted to avoid advertising it. There is no public text-share gallery in this release.
- **Private** text shares can be opened only by the signed-in owner. Other visitors receive a not-found response so the service does not reveal that the text share exists.
- Guests can only create Unlisted text shares. Sign in to create Public or Private text shares.
- Members can change a text share's visibility from the manager, subject to the same validation and ownership rules.

## Expiration

Available choices are **Never**, 10 minutes, 1 hour, 1 day, 7 days, 30 days, and a custom date and time.

- A custom expiration must be in the future and at most 365 days ahead.
- Expired text shares stop opening immediately and show an expired state.
- Text shares with **Never** remain until the owner deletes them.
- Only the owner can edit or delete a text share.

## Password protection

- Visitors must enter the password before the shared text content is sent to their browser.
- Passwords are 8-128 characters and stored as PBKDF2 hashes.
- A successful unlock grants item-scoped access for **30 minutes**.
- Changing or removing the password invalidates previous grants.
- Remember your owner session: guest password access is still tied to the guest cookie. If you lose the guest cookie, you cannot recover access to that guest text share.

## Markdown and safe URLs

- **Plain Text** renders as text without interpretation.
- **Source Code** and structured formats add line numbers and syntax highlighting chosen by format or language; highlighting never runs code.
- **Markdown** and **Formatted Text** render a safe preview. Raw HTML is disabled, user content is rendered as React text nodes, and unsafe URL schemes are rejected.
- Markdown links allow only safe `http:`, `https:`, and `mailto:` targets. `javascript:`, `data:`, and control-character tricks are blocked.
- Unknown or blocked URLs render as plain text instead of clickable links.

> [!NOTE]
> Password checks happen before content is returned by the API, so protected content is not included in an unauthorized response.
