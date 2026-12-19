## What analytics shows

The Analytics dashboard at `/dashboard/analytics` reports aggregate traffic for your Short URLs, Text Shares, and Bio Pages. It is first-party statistics stored by thePaste.link itself, not a third-party tracker.

Every report is historical. The page always shows the delay notice, the latest eligible data timestamp, and the selected reporting period.

## The 24-hour delay

Analytics excludes every event from the most recent 24 hours. The server applies this cutoff to every query, so the browser cannot request, extend, or override it.

- An event exactly 24 hours old is included.
- Anything newer than 24 hours is excluded.
- Custom date ranges are clamped to the cutoff.

The delay applies only to Analytics. Homepage platform statistics, click counts on short links, quotas, and other operational counters are not delayed.

## Metrics

| Metric | Meaning |
| --- | --- |
| Total views | Eligible views across all three content types in the period |
| Approximate unique visitors | Estimated visitors, one rotating key per visitor per day |
| Short URL views | Visits to a short link's redirect endpoint |
| Text Sharing views | Public Text Share page views |
| Bio Page views | Public Bio Page profile views |
| Bio link clicks | Clicks on links inside a published Bio Page |
| Views today / this week / this month | Bangkok calendar periods anchored to the latest eligible timestamp |

Unique visitors are approximate, not exact. A visitor active on several days can be counted once per day because the identifier rotates every day.

## Reporting periods

Choose Last 7 days, Last 30 days, Last 90 days, or a custom range. Custom ranges are limited to 90 days and cannot include the most recent 24 hours.

Event timestamps are stored in UTC. Dates and times in the interface are shown in Asia/Bangkok (UTC+7).

## Per-item analytics

Open the Analytics action on an owned Short URL, Text Share, or Bio Page to see that item alone: total views, approximate unique visitors, trend, referrers, countries, devices, and Bio link clicks. Only the owner may open it. Guests are verified by their browser cookie; members by their signed-in account; Administrators may inspect items through the platform analytics permission.

## Homepage statistics are different

The four totals on the homepage (Short URLs, Text shares, Bio profiles, Registered members) are operational counters. They update immediately and are independent of delayed Analytics. If Analytics is unavailable, homepage statistics and short-link click counts keep working.

## Privacy

- Raw IP addresses are never stored.
- Visitor identifiers are keyed HMAC values that rotate daily.
- Only coarse country, device, browser, operating system, and referrer-host buckets are stored.
- Shared text content is never collected.
- Known bots, crawlers, and prefetch requests are filtered where detectable; detection is best effort.

## Retention

Raw events are kept for 92 days (a 90-day reporting window plus the 24-hour delay and margin), then rolled into daily aggregates. Daily aggregates are kept for two years. Administrators can review storage and processing counters in **Dashboard → System → Platform analytics**.

## Administrator analytics

Administrators with the system permission see platform-wide aggregates with the same 24-hour cutoff. The report covers traffic by content type, trends, devices, countries, referrers, top-performing public content, storage use, and rejected collection attempts. Private content and individual visitor identities are never exposed.

## Troubleshooting

- A brand-new link or page shows no data at first. Recent events are intentionally hidden for 24 hours.
- Counts can differ from short-link click counts because each system measures differently and independently.
- If the report fails to load, retry. Content access, redirects, and homepage statistics are unaffected by an analytics failure.
