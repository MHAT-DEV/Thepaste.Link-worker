## Threat classifications

TheText share.link uses clear status vocabulary across its link and appeal workflows, but not every classification is active in the live redirect path yet.

| Classification | Status in this release |
| --- | --- |
| `ALLOW` | Planned for automated link safety evaluation; not evaluated at redirect time |
| `WARN` | Planned warning interstitial with visitor acknowledgment; not displayed today |
| `HIGH_RISK` | Recognized in appeal and enforcement vocabulary; no automatic redirect warning is active |
| `POLICY_BLOCK` | Recognized in appeal and enforcement vocabulary; no automatic policy blocking engine is active |
| `BLOCK` | Enforcement status referenced by reviewer decision records; never removed automatically by an appeal |
| `SUSPENDED` | Enforcement status referenced by reviewer decision records; never removed automatically by an appeal |

In the current release every active short link passes server-side URL validation (only `http://` and `https://` destinations), displays a countdown page that does not embed the destination, and may require a password. Owners can pause or delete a link immediately.

> [!WARNING]
> Automated threat scoring, warning screens, and policy blocks are planned features. The live short-link redirect does not yet show `WARN` or `HIGH_RISK` interstitials or block links with a policy engine.

## Global and Country policies

The appeal system supports policy scopes so reviewers can record decisions for:

- `GLOBAL` — worldwide scope.
- `COUNTRY` — a specific country code.
- `POLICY_GROUP` — a named policy group.
- `RESOURCE_ENFORCEMENT` — a specific resource.

These scope values describe the subject of an appeal or reviewer decision. There is no public policy editor, automated country-policy engine, or automatic enforcement change in this release. Reviewers record explicit decision details, including affected countries, policies, and enforcement changes.

## Security warnings and user acknowledgment

Warning interstitials with an explicit visitor acknowledgment step are **planned and not available yet**. Today visitors see:

- A countdown interstitial before redirecting from a short link.
- A password gate before unlocking password-protected short links, text shares, or Bio Pages.
- A not-found or expired state for unavailable or expired content.

Visitors should not treat the countdown as a safety verdict.

## Reporting suspicious links

A public link-reporting button and report API are **planned and not available yet**. No report form exists in the current release. You can submit a service-user appeal if you are disputing a warning, classification, or enforcement decision recorded by the service.

## Appeals and domain ownership verification

Appeals are available at:

- `/appeal/user` — service-user appeal, including anonymous submissions.
- `/appeal/domain-owner` — domain-owner appeal with ownership verification.
- `/appeal/status` — privacy-safe status lookup using an appeal reference.

Key safeguards:

- Submitting an appeal **never** removes `BLOCK`, `HIGH_RISK`, `POLICY_BLOCK`, or `SUSPENDED` enforcement automatically.
- Evidence is stored as text references only. Evidence URLs are never fetched, and file uploads are not accepted.
- Appeals never trigger Google Web Risk requests.
- Domain ownership requires a DNS TXT challenge at `_thepaste-verify.<domain>`. Only a challenge hash is stored. A documented manual reviewer verification fallback exists when DNS cannot be checked.
- Reviewer decisions require an active session plus a `reviewer` or `admin` row in `user_roles`; reviewers cannot review their own appeals.
- Status history and decisions are recorded, and appeal status lookup returns only privacy-safe fields: no private evidence, contact details, or moderation notes.
- Submission, verification, lookup, and decision actions are rate-limited.

Example TXT record shape (use the exact name and value shown on your appeal page):

```text
_thepaste-verify.example.com  TXT  "thepaste-verify=<challenge-token>"
```

> [!NOTE]
> Domain email addresses never verify ownership by themselves. A contact email is optional contact information only.

## Privacy and account security

- Passwords use PBKDF2 hashing; password unlock grants are hashed, item-scoped, and expire after 30 minutes.
- Session cookies are `HttpOnly`, `Secure`, and `SameSite=Lax`. Session tokens are never stored in localStorage.
- Write requests require CSRF validation with a CSRF header derived from the CSRF cookie.
- Guest ownership uses a hashed guest cookie; guest content is never transferred to an account automatically.
- Private text shares are visible only to their signed-in owner and return not-found to everyone else.
- Language and theme preferences are stored in localStorage for guests and synced to the account for members.
- Public platform statistics expose only aggregate counts: short URLs, Bio profiles, text shares, and update timestamp.
- Documentation search runs entirely in the browser over public documentation content. It never searches user data.
- Avatar uploads are bounded to 2 MB, checked by file content, and stored in R2; old avatar objects are cleaned up when removed.
- Rate limits protect authentication, link/text share/Bio mutations, password unlock attempts, and appeal actions.

> [!IMPORTANT]
> Email verification and password recovery are not available yet. Keep your password safe; if you lose access to a guest cookie, guest-owned content cannot be recovered.
