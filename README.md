# TTA tennis booking bot

Configuration: **indoor**, 20:00–21:00 Europe/Istanbul (falls back to 21:00–22:00 if no indoor court is free at 20:00), **3 calendar days ahead**, **Tuesdays and Thursdays only** (the bot runs daily at 00:01 Turkey time, but only acts on Saturday and Monday nights, when the target date is a Tuesday or Thursday). CENTER first, then KAPALI 10–14 (based on the returned courts list). **Lighting and full heating (Tam Isıtma) enabled**, **2 players**.

## Setup

Requires Node.js 20+.

```sh
npm install
cp .env.example .env
# Add freshly issued access token and both player UUIDs to .env.
npm run check
npm run dry-run
```

The dry run reads both observed GET endpoints and prints the selected court and price, without posting any reservation. The example POST has a different time (18:00–19:00); the bot uses 20:00–21:00, or 21:00–22:00 as fallback (+03:00).

After checking the expected date, court, price and player IDs:

```sh
# Edit .env: DRY_RUN=false
npm run run       # manual live run for the date 3 days ahead
npm run schedule  # persistent scheduler at 00:01 Europe/Istanbul
```

Only use `npm run run` when a reservation is actually intended. The service attempts at 00:01 and, if no slot was found, keeps retrying every 30 minutes until 23:31 that day. Each retry is skipped if a booking request was already sent for that date (the guard file exists), so it never double-books; it also does not retry after an unconfirmed POST. Run it as one supervised PM2 process or another reliable service. The scheduled job does not need an OS cron entry.

**Important:** Only HTTP 200 or 201 is considered success (the API answers 201 with status `CONFIRMED`). Other 2xx codes, 4xx/5xx, network errors and timeouts are **not confirmed**. Since the reservation POST may have succeeded even if its response was lost, the bot **does not automatically retry**. A single `state/YYYY-MM-DD.json` guard per date is written before POST (so 20:00 and 21:00 can never both be booked); if anything goes wrong, check the booking on the website before removing the guard. A 200 may still mean further payment or checkout steps are necessary. No response body is parsed yet, but every booking response (status, headers minus cookies, body, and the request sent) is saved to `state/responses/<date>-<time>-<timestamp>.json` (git-ignored, mode 600, may contain personal data) so success detection can later be based on the real response.

Price is computed from court hourly_price * 1 hour + heating + lighting feature prices from `/courts/`, currently 1200 + 900 (Tam Isıtma) + 200 = 2300 TRY. Set `TTA_HEATING` to `HALF_HEATING` (450 TRY) or `NONE` to change heating. The price is paid from the TTA wallet: with a low balance the API answers HTTP 400 `INSUFFICIENT_WALLET_BALANCE` and nothing is booked. The backend remains authoritative about final charges. Missing lighting or heating features cause a safe failure.

**Security:** The token pasted into the conversation was exposed. Revoke it if possible, create a fresh token and keep it in `.env`. Tokens are refreshed automatically (see below). The request may also be subject to site booking rules/limits; the calendar check alone cannot guarantee booking eligibility.

## Slack notifications

Set `SLACK_WEBHOOK_URL` in `.env` (an incoming webhook; keep it secret, anyone with it can post to the channel). The bot posts:

- ✅ booking request accepted (HTTP 200), with court, date, time and price;
- ⚠️ booking request sent but not confirmed (timeout or non-200): check the website, no more attempts for that date;
- ❌ a run failed before any booking was sent (e.g. expired token, API down), with whether it will retry in 30 minutes;
- ❌ no free court at 20:00 or 21:00 by the last attempt of the day (23:31). Earlier "no slot" runs are silent;
- ℹ️ dry runs report what would have been booked, prefixed `[DRY RUN]`.

A Slack failure is logged but never stops a booking.

## Telegram notifications

Telegram gets only final results: ✅ booked, ⚠️ sent but not confirmed, and ❌ gave up for the day (no court, or a failed last attempt). Failures that retry in 30 minutes and dry runs stay Slack-only.

1. In Telegram, message @BotFather, send `/newbot`, and copy the token into `TELEGRAM_BOT_TOKEN` in `.env`.
2. The recipient opens the new bot and presses **Start** (a bot cannot message someone first).
3. `npm run telegram-chat-id` prints `TELEGRAM_CHAT_ID=...`; add it to `.env`.
4. `npm run telegram-test` sends a test message.

## Wallet balance check

At 20:00 (4 hours before the 00:01 booking run) cron runs `src/balance-check.ts`. On nights before a booking day it reads the Bilkent wallet balance from `/auth/me` and the booking price from `/courts/`. If the balance is too low, or the check fails, it sends a ⚠️ to Slack and Telegram with the amount to top up. Otherwise it only logs. Test a date with `npm run balance-check -- --date YYYY-MM-DD`.

## Token refresh

The bot refreshes its access token the same way the website does (`POST /auth/refresh`). The refresh token **rotates on every use**, so the current pair is stored in `state/tokens.json` (mode 600); `TTA_REFRESH_TOKEN` in `.env` is only the starting seed.

Getting the seed:

1. Log in on rezervasyon.tta.com.tr in a **private/incognito window**.
2. DevTools → Application → Local Storage → copy `refreshToken` (and `accessToken`) into `.env`.
3. **Close the window without logging out.** Logging out, or that browser session refreshing with the same token, can invalidate the bot's session.

The bot refreshes when the access token is within 5 minutes of expiry, retries a GET once after a 401, and also refreshes on non-booking days to keep the session alive. If the refresh token itself is rejected you get a ❌ Slack message; repeat the steps above with a new seed (a changed `TTA_REFRESH_TOKEN` automatically replaces `state/tokens.json`) and restart the service. Don't run `npm run run` while the scheduler is running: two processes refreshing at once can invalidate each other.

## Server deployment (OS cron)

Runs on your server (`ssh -p <port> root@<server>`) in `/root/tta`, server timezone Europe/Istanbul.

- Node: Ubuntu 16.04 has glibc 2.23, too old for official Node builds. Node 24 (`linux-x64-glibc-217` from unofficial-builds.nodejs.org) is in `/root/.local/node`.
- Cron: `deploy/crontab.txt` is installed in root's crontab. Each entry calls `deploy/cron-run.sh`, which uses `flock` so runs never overlap. All attempts except 23:31 pass `--not-last`.
- DNS: the server's resolver takes 5 s to give up on IPv6 (AAAA) lookups, so `src/ipv4.ts` makes the bot resolve IPv4 only.
- Log: `/root/tta/state/cron.log`.
- Skip a date: create `state/YYYY-MM-DD.json` on the server (the same guard the bot writes before a POST).
- Deploy code changes: `rsync -az -e 'ssh -p <port>' --exclude node_modules --exclude .git --exclude state --exclude .env ./ root@<server>:/root/tta/`

The server owns the rotating refresh token in `state/tokens.json`. Do not run the bot locally while the server is live: a local refresh rotates the token and logs the server out.
