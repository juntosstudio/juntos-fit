# Deploy daily weigh-in reminders

1. Apply the reminder migration to a staging project first.
2. Generate a VAPID key pair with `npx web-push generate-vapid-keys`. Set the frontend build variable `VITE_WEIGH_IN_VAPID_PUBLIC_KEY` to the public key. Keep a stable pair across releases.
3. Set the Edge Function secrets `WEIGH_IN_VAPID_PUBLIC_KEY`, `WEIGH_IN_VAPID_PRIVATE_KEY`, `WEIGH_IN_VAPID_SUBJECT` (an operator contact such as a mailto URL), and `WEIGH_IN_CRON_SECRET` (a random server-only secret).
4. Deploy `send-weigh-in-reminders`, then configure Supabase Cron to POST to `/functions/v1/send-weigh-in-reminders` every minute. Store the matching cron secret in Vault and read it into the `x-weigh-in-cron-secret` header. See the [Supabase scheduling guide](https://supabase.com/docs/guides/functions/schedule-functions).
5. Build and deploy the frontend. In Check-In Settings, enable a reminder on a supported device and verify delivery with the app closed. Tap the notification and check that weight entry opens, including after sign-in and when a draft exists. Verify that completed check-ins suppress delivery, time changes take effect, and opting out stops delivery. On iPhone and iPad, test from the installed Home Screen app.

The time and time zone are saved per browser installation. To use a new time zone, update the reminder from that device. A missed dispatch can catch up within three hours of the configured time. Notifications carry no check-in data.
