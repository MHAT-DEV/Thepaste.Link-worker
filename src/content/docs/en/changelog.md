## 2026-12-19 — Sharing and delayed analytics

### Added

- Universal **Share** action on Short URL, Text Share, and Bio Page results and dashboard items, using the native Web Share sheet when the browser supports it, with copy link, copy text, Facebook, X, LINE, WhatsApp, Telegram, and Email fallbacks.
- Member **Analytics** dashboard at `/dashboard/analytics` with delayed overview cards, trends, breakdowns, top content, and Bio Page performance.
- Per-item analytics for owned Short URLs, Text Shares, and Bio Pages.
- Administrator platform analytics under **Dashboard → System → Platform analytics**, including storage and rejection counters.
- New Sharing and Analytics reference articles in English and Thai.

### Changed

- The homepage platform totals now show four statistics: Short URLs, Bio profiles, Text shares, and **Registered members**.
- Public Bio Page links now pass through a first-party click tracker that validates the stored destination server-side.

### Privacy and security

- Analytics never stores raw IP addresses. Unique visitors use daily-rotating keyed HMAC identifiers, and only coarse country, device, browser, operating system, and referrer-host buckets are kept.
- Every analytics report, chart, and API response excludes the most recent 24 hours with a server-side cutoff. The browser cannot override it.
- Social preview metadata is limited to public content; private, unlisted, expired, deleted, and password-protected items stay `noindex` and expose no title or body.

### Notes

- Statistics are delayed by 24 hours by design. There is no real-time analytics, live counter, WebSocket, Server-Sent Event, or automatic polling.
- Existing short-link click counts and homepage counters are unchanged and independent of the new analytics system.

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
