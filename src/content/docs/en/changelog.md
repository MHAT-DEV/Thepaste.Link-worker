## 2026-12-17 — Documentation Centre and creation experience

### Added

- Bilingual documentation centre at `/docs` with wiki-style sidebar navigation, breadcrumbs, generated tables of contents, previous/next links, related articles, local search, and Helpful / Not Helpful feedback.
- Thirteen synchronized English and Thai articles covering getting started, guides, feature references, security and privacy, FAQ, troubleshooting, and changelog.
- Markdown rendering with headings, images, tables, lists, callouts, code blocks with copy buttons, safe internal links, and validated external links. Raw HTML is disabled.

### Improved

- Short URL and Text Sharing creation now collapse the active form on success and show the result in the same panel. Result actions can reset the current form or switch to the other creation tool without a page reload.

### Security

- Compact social sharing beside Copy Link for Facebook, X, LINE, Telegram, WhatsApp, Reddit, Email, and native Web Share when supported. Share panels expose only the generated resource URL and localized text, never passwords, text share content, or tokens.

## Earlier release highlights

- **Accounts and preferences:** registration, login, logout, session management, password change, account avatar upload, language preference sync, and Light/Dark/System theme sync.
- **Short URLs:** guest/member daily quotas, custom aliases, countdown interstitials, password protection with 30-minute grants, click counts, and link management.
- **Text shares:** guest/member size limits, Public/Unlisted/Private visibility for members, expiry presets and custom dates, password protection, safe Markdown rendering, and text share management.
- **Bio Pages:** guest limit of 1, member limits of 5 (FREE), 10 (MOD), or unlimited (ADMIN), up to 10 links with first-5 plus More display, account and custom avatars, themes, publishing, password protection, and explicit guest claiming.
- **Appeals and platform statistics:** `/appeal`, `/appeal/user`, `/appeal/domain-owner`, `/appeal/status`, DNS TXT domain verification, reviewer-role authorization, and public aggregate statistics.

## Planned or not yet available

- Email verification and password recovery.
- Automated link threat classification and warning interstitials (`ALLOW`, `WARN`, `HIGH_RISK`, `POLICY_BLOCK`).
- Public suspicious-link reporting workflow and automated Global/Country policy enforcement at redirect time.
- Full moderation queue, threat management, abuse management, content management, ads, and documentation-management dashboard sections. The Dashboard currently labels these as unavailable; role assignment, audit review, and the feedback board are available to authorized roles.
