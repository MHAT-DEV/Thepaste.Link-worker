## Getting started

### Can I use thePaste.link without registering?

Yes. Guests can create short links, Unlisted text shares, and one Bio Page without an account. Guest ownership is tied to the browser cookie, so clearing cookies can hide your guest content.

### What is the difference between Guest and Member?

Guests have lower limits and browser-cookie ownership: 5 short links per day, 32 KiB Unlisted text shares, and 1 Bio Page. Members sign in to an account. Free Members get 10 short links per day, 256 KiB text shares with Public, Unlisted, and Private visibility, and up to 5 Bio Pages. Moderators get 20 links per day, 512 KiB text shares, and 10 Bio Pages. Administrators are unlimited for links and Bio Pages and can share up to the 1 MiB request cap. Members also use the Dashboard and can claim a guest Bio Page explicitly.

### Why can't I access the Dashboard?

The Dashboard is member-only. If you are signed out, opening `/dashboard` sends you to the login flow. Sign in first. Guests use the Management menu for `/links`, `/pastes`, and `/bio/manage` instead.

### How can I change the language or theme?

Use the language and theme selectors in the header. Language supports English and Thai; theme supports Light, Dark, and System. Manual choices are saved and never overwritten by browser detection. Signed-in members sync preferences to their account; guests keep them in local storage.

## Quotas and content

### How many Short URLs can I create?

Guests can create 5 short links per day. Free Members get 10 per day, Moderators 20, and Administrators are unlimited. The quota resets at midnight Asia/Bangkok time and deleting a link does not restore today's quota.

### How many Bio Pages can I create?

Guests can create 1 Bio Page. Members can create 5 (FREE), 10 (MOD), or unlimited (ADMIN) Bio Pages, each with its own username, links, theme, avatar source, password, and publish state.

### Can I transfer a Guest Bio Page to my account?

Yes, explicitly. Register or sign in from the same browser that owns the guest page, then choose **Claim guest page** in the Bio editor. Signing in alone does not transfer anything, and conflicting claims are rejected.

### Are Private Text shares publicly accessible?

No. Private text shares can be opened only by the signed-in owner. Other visitors receive a not-found response. Guests cannot create Private text shares; they can create Unlisted text shares only.

### What happens when a Bio Page is unpublished?

The public `/u/:username` page returns a not-found state. The owner can still preview and edit the draft in the Bio editor and publish it again later.

### How do I delete my content?

Open the matching manager: Short URLs, Text shares, or Bio Pages. Guests use the Management menu; members use the Dashboard. Select Delete and confirm. Deletion is immediate and cannot be undone. Deleting a short link does not restore today's quota.

### Can I edit or delete a Short URL after creating it?

Yes. Open the link manager, then edit the destination, pause or activate the link, change or remove its password, or delete it. Expiry is shown when set; the current manager has no full expiry editor. Deleting is immediate and does not restore today's quota.

### How long does shared content remain?

Short links and Bio Pages remain until you delete them. Text shares can be set to expire after 10 minutes, 1 hour, 1 day, 7 days, 30 days, a custom date up to 365 days, or never. Expired content stops opening immediately; expired short links are not deleted automatically. Private content stays owner-only for its whole lifetime.

## Links, passwords, and safety

### What happens when a link displays a security warning?

Automated security warning screens are planned and not enabled in this release. Today every active short link shows a countdown page before redirecting, and password-protected links show a password gate first. Do not treat the countdown as a safety verdict.

### Why is a website marked HIGH_RISK?

`HIGH_RISK` is part of the service's enforcement and appeal vocabulary, but automated risk classification is not active in the live redirect path yet. No visitor-facing `HIGH_RISK` warning screen is shown today.

### Can I appeal an incorrect security classification?

Yes. Submit a service-user appeal at `/appeal/user`, submit a domain-owner appeal with DNS TXT verification at `/appeal/domain-owner`, or check a reference at `/appeal/status`. Appeals never remove enforcement automatically and never trigger Google Web Risk requests.

### How do password-protected links work?

Owners can set an 8-128 character password on short links, text shares, and Bio Pages. Visitors must unlock the item with the password before content or redirect happens. A successful unlock grants item-scoped access for 30 minutes. Changing or removing the password invalidates previous unlocks, and the password is never included in share links.

### How do I report a problem, request a feature, or contact the service?

Use the Feedback Centre: open `/feedback/new`, choose Bug Report, Feature Request, Service Request, or General Feedback, and submit. Guests can submit without an account. Choose Public or Private visibility; public items appear on the feedback board. For enforcement or security-classification disputes, use the appeals pages instead. This release has no general email support address because no email provider is configured.
