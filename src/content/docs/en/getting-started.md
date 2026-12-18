## Overview

thePaste.link collects three sharing tools in one workspace:

- **Short URLs** turn a long `http://` or `https://` destination into a compact link with an optional alias, password, countdown interstitial, and click counter.
- **Text Sharing** stores plain text, formatted text, code, structured data, logs, or Markdown with visibility, expiry, and optional password protection.
- **Bio Pages** publish a small profile at `/u/:username` with links, themes, an avatar, and optional password protection.

The homepage is a Smart Create Workspace with three tabs: **Short URL**, **Text Sharing** (แชร์ข้อความ), and **Link-in-Bio**. Switching tabs stays on the same page, preserves entered form data, never submits automatically, and successful results replace only the active form. See the [Feedback Centre](/docs/features/feedback) to report problems or suggest improvements.

![The workspace flow: pick a tool, create content, then share the generated link](/docs/workflow.svg)

> [!NOTE]
> Email verification and password recovery are not available yet because no email provider is configured. New accounts are active immediately.

## Create an account and sign in

1. Open **Create account** in the header.
2. Choose a username (3-24 lowercase letters, numbers, or underscores) and a valid email address.
3. Choose a password between 8 and 128 characters.
4. After registration you are signed in. Use **Log in** with your username or email and password on later visits.

Members can change their password from **Dashboard → Settings**. Changing it signs out every other session while keeping the current one active.

## Guest vs Member

| Capability | Guest | Member |
| --- | --- | --- |
| Short URLs | 5 per day | FREE 10 · MOD 20 · ADMIN unlimited per day |
| Text shares | 32 KiB each, Unlisted only | FREE 256 KiB · MOD 512 KiB · ADMIN up to 1 MiB, Public / Unlisted / Private |
| Bio Pages | 1 profile | FREE 5 · MOD 10 · ADMIN unlimited |
| Management location | Management menu at `/links`, `/pastes`, `/bio/manage` | Dashboard at `/dashboard/*` |
| Ownership key | Browser cookie | Account session |
| Theme and language | Local browser storage | Local storage plus account sync |

Guest content belongs to the browser cookie that created it. Clearing cookies or switching browsers can hide guest links, text shares, and Bio pages permanently. Signing in does not move guest content automatically.

Member limits depend on the server-assigned tier: **FREE**, **MOD** (Moderator), or **ADMIN** (Administrator). There is no self-service upgrade or paid plan in this release.

## Dashboard and Management navigation

- **Guests** see a top-level **Management** menu with **Short URL Management**, **Text Sharing Management**, and **Bio Page Management**.
- **Members** see a **Dashboard** link instead. The Dashboard contains Overview, Short URLs, Text shares, Link-in-Bio, Usage, Settings, Security, and Feedback. Moderators and Administrators also see permission-gated Moderation, Reports, and System sections.
- Dashboard routes are protected. Opening `/dashboard` while signed out sends you to the login flow; guests cannot use Dashboard features.

## Language and theme

- **Language:** the app follows your browser language when you have not made a manual choice. Choose English or Thai in the header to store a manual preference. Signed-in members sync that preference to their account; guests keep it in local storage.
- **Theme:** choose **Light**, **Dark**, or **System**. System follows your operating system and reacts to operating-system changes. Signed-in members sync the theme preference to their account.

> [!TIP]
> A manual language or theme choice is never overwritten by browser detection. Browser detection only runs while no manual choice exists.

## Where to go next

- [Create and share a short link](/docs/guides/creating-a-short-link)
- [Create and share text](/docs/guides/creating-a-text-share)
- [Text Sharing reference](/docs/features/text-sharing)
- [Build and manage a Bio Page](/docs/guides/creating-a-bio-page)
- [Submit and follow feedback](/docs/features/feedback)
- [Read the FAQ](/docs/faq)
