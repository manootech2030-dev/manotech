# MuziPlay Telegram support bot

Acknowledgement engine for @MuziPlayBot. One reply per conversation burst, after a
short delay, in the customer's own language. No menus, no canned answers.

- `src/index.js` - webhook handler, KV queue, once-a-minute cron that sends the reply.
- KV binding `KV`, cron `* * * * *`.
- Secrets: `BOT_TOKEN` (Telegram bot token, set in the dashboard), `WEBHOOK_SECRET` and
  `ADMIN_KEY` (set in the dashboard).

Admin (status, webhook setup) lives at `/admin?key=<ADMIN_KEY>&op=status|setwebhook`.
