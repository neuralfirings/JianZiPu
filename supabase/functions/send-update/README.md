# send-update: email an update from Review › Feedback, or a Change Request's review

The Builder's Review › Feedback → **Email the N selected…** (or **Email them an update…**) writes
each person an email on their messages, a tab each. **Send now** sends it through this Edge
Function and [Resend](https://resend.com), then adds "Emailed an update on <date>" to each
message's note. The function:

- answers only the Builder's admins (`profiles.role = 'admin'`), read from the caller's sign-in;
- sends only to the person who sent those messages (every id in `ids` must be from `to`), or, for
  Review's **Save decisions…** (`request`: a Change Request's id, no `ids`), only to that request's
  author (their `profiles.email`);
- sends from the dialog's **From** (`hi@jianzipufont.com` to start), replies going there too,
  with a copy to **BCC** (`hi@jianzipufont.com` to start, up to 5 addresses).

`check.ts` holds the checks (`deno test supabase/functions/send-update`).

## Setup (once)

1. **Resend**: it uses the Change Request emails' `RESEND_API_KEY` (`../notify/README.md`), so
   nothing new is needed. Resend sends only from a domain verified there (`jianzipufont.com`):
   the dialog warns when From is somewhere else.
2. **Deploy**: `supabase functions deploy send-update`. Or in the dashboard: make one file of it
   (`deno bundle supabase/functions/send-update/index.ts -o send-update-index.ts`), then Edge
   Functions → Deploy a new function → Via Editor, name it `send-update`, paste the file over
   `index.ts` and deploy. Leave **Enforce JWT verification** on: only signed-in people reach it,
   and the function checks they are admins.
3. **Replies**: they go to the From address, so it needs an inbox (or forwarding) at
   `hi@jianzipufont.com`.

Until it's deployed, Send now says "Supabase has no send-update function yet"; **Copy email**
still copies the email to paste into a new message.
