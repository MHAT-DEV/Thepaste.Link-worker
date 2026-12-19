## Where sharing appears

Every creation result and every owned item in the Dashboard has a **Share** action:

- Short URL results and the Short URL manager.
- Text Share results and the Text Share manager.
- Bio Page editor, where the canonical `/u/:username` URL is shared.

Sharing never recreates content and never bypasses ownership, visibility, password, expiry, or threat protection.

## Native sharing

When the browser supports the Web Share API (`navigator.share`), the share panel offers **Share using device apps**. The operating system opens its own share sheet with the destinations installed on that device: social apps, messaging apps, email, and others.

Support is detected by feature detection, never by guessing the device from its user agent. On Windows, Android, iPhone, iPad, and supported desktop or mobile browsers the native sheet is used when available.

If you cancel the native sheet, nothing else happens: the app does not silently copy the link or text.

## Fallback menu

When native sharing is unavailable, the same panel provides:

- Copy link and copy text.
- Facebook, X, LINE, WhatsApp, Telegram, and Email.

The menu cannot know which applications are installed, so it never claims that an app is present. Email opens your default mail application through a `mailto:` link.

## What is shared

Only canonical public URLs are shared:

- Short URL: `https://thepaste.link/:code`
- Text share: `https://thepaste.link/p/:id`
- Bio Page: `https://thepaste.link/u/:username`

Titles and descriptions come from the content only when it is public. Private content, passwords, session tokens, and protected data are never included in share text or preview metadata.

## Social previews

Public pages provide Open Graph and X/Twitter Card metadata, a canonical URL, a page title, a description, and the site preview image. Preview images always come from the first-party site asset; user-supplied external image URLs are not accepted.

Unlisted, private, expired, deleted, or password-protected content is marked `noindex` and does not expose its title or body in preview tags.

## Privacy and limits

- A password-protected item can be shared, but the recipient still needs the password.
- A private text share stays visible only to its signed-in owner; sharing the URL does not grant access.
- An unpublished Bio Page can be copied or shared as a link, but the page stays unavailable until it is published.
- Native sharing requires a secure context (HTTPS) and a supported browser.
