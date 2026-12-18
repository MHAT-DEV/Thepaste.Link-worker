## Quotas and aliases

| Item | Guest | Member |
| --- | --- | --- |
| Links created per day | 5 | FREE 10 · MOD 20 · ADMIN unlimited |
| Countdown before redirect | 5 seconds | 3 seconds |
| Quota reset | Midnight Asia/Bangkok | Midnight Asia/Bangkok |

Member limits use the server-assigned membership tier. Moderators receive twice the Free Member limit; Administrators are unlimited for creation but still subject to rate limits, abuse checks, and request-size limits.

- Short codes are generated with 7 lowercase letters or digits when no alias is supplied.
- Custom aliases are 3-32 lowercase letters, numbers, hyphens, or underscores and must start and end with a letter or number.
- Reserved route names (such as `api`, `docs`, `dashboard`, `appeal`, `bio`, and `u`) cannot be used as aliases or generated codes.
- Destinations must be complete `http://` or `https://` URLs up to 2048 characters.
- Deleting a short link does not restore quota used today.

## Countdown and security interstitial

Every active short link opens a server-rendered countdown page at `/:code` before redirecting.

- The countdown page never embeds the destination URL in its HTML.
- Guest-created links count down for 5 seconds; member-created links count down for 3 seconds.
- Selecting **Continue now** opens `/:code/go`, which returns a 302 redirect and increments the best-effort click count.
- The destination is read on the server when opening the link. A paused, deleted, expired, or missing link returns a not-found response.
- Password-protected links show a password gate before the countdown starts.

## Password protection

- Passwords are 8-128 characters and are stored as PBKDF2 hashes, never plaintext.
- A successful unlock issues an opaque, item-scoped grant cookie that lasts **30 minutes**.
- Grants are stored hashed and are invalidated when the link's password changes or is removed.
- Failed attempts are rate-limited; too many attempts return a rate-limit response.
- Owners can change or remove the password from the link manager while signed in.

## Reports and link safety

The current release includes server-side URL validation, countdown interstitials, password gates, click counts, pause/delete controls, and password-protected management.

The following safety features are **planned and not available yet**:

| Capability | Current status |
| --- | --- |
| `ALLOW`, `WARN`, `HIGH_RISK`, `POLICY_BLOCK` redirect classifications | Planned; not evaluated by the live redirect path |
| Warning interstitial with visitor acknowledgment | Planned; not displayed today |
| Public link-reporting button or API | Planned; no report endpoint exists today |
| Global and country policy enforcement at redirect time | Planned; concept and appeal scope vocabulary exist, but no automatic policy engine is active |

Do not rely on this release to warn visitors about a destination. The countdown page is a disclosure delay, not a reputation verdict.

## Managing links

Open **Management → Short URL Management** as a guest or **Dashboard → Short URLs** as a member.

- Search by short code or destination.
- Copy, edit the destination, pause or activate, and delete links.
- Pause immediately stops redirects; activating restores them.
- Guest links are tied to the browser cookie. Member links are tied to the account session and can be managed from any signed-in browser.

> [!IMPORTANT]
> Security classifications and warning screens described in appeals are not automatic enforcement actions in this release. See [Security & Privacy](/docs/security) for the live appeal process.
