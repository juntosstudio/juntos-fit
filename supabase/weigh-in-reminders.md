# Daily weigh-in reminders — deployment and acceptance

This is an opt-in push reminder. It does not modify check-in data.
Reminders are scheduled by the server, **not** an open browser tab.

## Before release

1. Review the code and run \`npm run test:run\`, \`npm run build\`,
   and a manual check on a real iPhone Home Screen installation.
2. Apply \`supabase/migrations/20270102000100_weigh_in_reminders.sql\`
   to the intended Supabase environment. Keep it separate from the
   optional-water-goal bug fix.
3. Generate **one stable** VAPID pair using
   \`npx web-push generate-vapid-keys\`. Never commit the private key.
4. Set the Cloudflare Pages build variable
   \`VITE_WEIGH_IN_VAPID_PUBLIC_KEY\` to the **public** key.
   Build again after setting it.
5. Set Supabase Edge Function secrets:
   - \`WEIGH_IN_VAPID_PUBLIC_KEY\` (same public key)
   - \`WEIGH_IN_VAPID_PRIVATE_KEY\` (private key)
   - \`WEIGH_IN_VAPID_SUBJECT\` (e.g. \`mailto:notifications@example.com\`)
   - \`WEIGH_IN_CRON_SECRET\` (new random secret, server-only)
6. Deploy \`supabase/functions/send-weigh-in-reminders\`. The function
   has \`verify_jwt = false\` **only because** it validates the private
   \`x-weigh-in-cron-secret\` header with timing-safe comparison.
7. Configure Supabase Cron to POST to
   \`/functions/v1/send-weigh-in-reminders\` every minute.
   Use Vault for the cron header secret. See:
   https://supabase.com/docs/guides/functions/schedule-functions
8. Deploy the website. The PWA service worker imports
   \`/weigh-in-push.js\`; an installable standalone manifest is linked
   in \`index.html\`.

## Expected behavior

- Check-In Settings: enable/disable reminders and pick a local time,
  default 7:00 AM. Settings apply per browser/device.
- Before Start Day: no reminder.
- On Start Day: reminder opens **Start Check-In → Starting Weight**.
- From the following day: reminder opens **Daily Check-In → Weight**,
  including when an unfinished check-in draft exists.
- If today's Start/Daily/Weekly check-in has already been completed:
  no new server dispatch.
- A notification tap goes to weight entry. On platforms exposing a
  **Snooze** notification action, that action opens the in-app wheel.
  iPhone Home Screen notifications may **not** show action buttons,
  so a Snooze button remains available alongside weight entry.
- Wheel: scrolling, 5-minute increments from 5 to 60, default **10**.
- **Three snoozes per day maximum**. Once the third snoozed notification
  is delivered, no more snoozes are offered.
- Only one snooze may be pending at a time. It is scheduled in the
  database; closing the app does not cancel it.
- Snoozes cannot cross midnight in the device's configured time zone.
- The previous day's snooze is never dispatched the following day.
- When a user completes the check-in, the database suppression rule
  prevents remaining scheduled snoozes from being dispatched.
- If permission is declined, no push subscription is saved.

## Testing matrix

- Initial notification with app fully closed and with app open.
- Fresh Start Day; after the first completed baseline.
- Daily check-in with an existing draft, then with a completed check-in.
- Wheel: 10 selected by default, swipe to 20, keyboard navigation.
- First/second/third snooze and the fourth attempt rejected by DB.
- Pending snooze cannot be scheduled twice; pending snooze after check-in
  completion is suppressed.
- Snooze near midnight rejected instead of rolling over.
- Subscription disabled, reenabled, and time/time-zone change.
- New version prompt/service worker activation from existing install.
- iPhone/iPad **installed to Home Screen** and desktop Chrome.

**Limit:** A push accepted by Apple/Google cannot be recalled, so a
device may still show an already-delivered notification after a
check-in. Delivery and action-button support also depend on OS/browser
permissions and network conditions.

Do not merge/deploy this PR until the migration, VAPID configuration,
cron secret, and delivery tests have been coordinated. Do not expose
any production Supabase keys or VAPID private keys in GitHub.
