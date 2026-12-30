# Outreach: replies and opt-outs

Two ways out of an outreach mail reach the app. Both work while sending is off,
and nothing here turns sending on.

- **The opt-out link** in the mail headers. Mail programs show it as their own
  unsubscribe button. The API answers it at `/api/outreach/opt-out`, the page is
  `/outreach/unsubscribe`.
- **A reply.** Cloudflare Email Routing receives the mail and hands it to our
  Email Worker (`scripts/ops/outreach-mail-worker.ts`). The Worker posts it,
  signed, to `/api/outreach/webhooks/mail` and forwards every mail to a fallback
  mailbox.

## The opt-out link

The server needs `NEWSLETTER_TOKEN_SECRET` (at least 32 characters) and an https
`BETTER_AUTH_URL`. Without both no outreach mail goes, and Admin, Outreach shows
"Opt-out link: Not set". When the secret changes, keep the old value in
`NEWSLETTER_TOKEN_SECRET_PREVIOUS`, or the links in sent mails stop working.

```sh
# 400 is right: the key is there and "x" is no real link. 503 means no key
curl -s -o /dev/null -w '%{http_code}\n' "$API_URL/api/outreach/opt-out/unsubscribe?token=x"
```

## Set up the replies

Write down the present routing rule of the sender address first: that is the way
back. The Worker needs three values:

| Name | Kind | Value |
|------|------|-------|
| `APP_URL` | Variable | The https address of the API, without a path |
| `FALLBACK_ADDRESS` | Secret | A mailbox that a person reads |
| `OUTREACH_INBOUND_SECRET` | Secret | The same value as on the server |

1. Make the secret with `openssl rand -base64 48`. Put it in the server settings
   as `OUTREACH_INBOUND_SECRET` and restart the server.
2. In Cloudflare, Email Routing, Destination addresses: add the fallback mailbox
   and confirm the mail that Cloudflare sends to it. Forwards go to a confirmed
   address only.
3. Put the Worker in place, from the root of a checkout of the released commit:

   ```sh
   npx wrangler deploy scripts/ops/outreach-mail-worker.ts \
     --name outreach-mail --compatibility-date 2026-12-01 \
     --var "APP_URL:$API_URL"
   # Each asks for its value, so it does not stay in the shell history
   npx wrangler secret put OUTREACH_INBOUND_SECRET --name outreach-mail
   npx wrangler secret put FALLBACK_ADDRESS --name outreach-mail
   ```

4. In Email Routing, Routing rules: set the action of the outreach sender address
   to "Send to a Worker" and choose `outreach-mail`. Leave the other addresses
   and the catch-all rule as they are.

## Test it

```sh
# 401 is right: the secret is set and this post has no signature. 503 means no secret
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$API_URL/api/outreach/webhooks/mail"
# The Worker's own lines while you send the two mails below
npx wrangler tail outreach-mail
```

Use a throwaway mailbox on a domain of our own, never one of a shared mail
provider: the opt-out below also blocks its whole domain for outreach, and no
admin button takes it back.

1. **A reply.** Mail "Sounds good, thanks." to the sender address. It shows in
   Admin, Outreach, under the replies, and in the fallback mailbox.
2. **An opt-out.** Mail "No thanks." to the sender address. The reply shows as an
   opt-out, and the address and its domain show under the opt-outs.

The link itself has no live test yet: links exist only in mails that were sent,
and sending is off. The tests cover it. Check it on the first real mail.

## A reply from another address

People also answer from a mailbox we did not write to. The app looks for the
project by the mail that the reply answers, then by the subject. When exactly one
project fits, the reply counts as its own: a no stops that project and its domain,
and any other answer cancels the follow-up.

When none or several fit, the reply shows "Needs a look" in Admin, Outreach. The
follow-ups that it could be about wait, at most five for one reply, and the reply
names them. If it is a no, add the domain of the project to the opt-outs. Then
choose "Mark handled": that lets the other follow-ups go on.

useSend does not tell us the Message-ID of a sent mail. SES does, in its notices
to `/api/outreach/webhooks/ses`, so the match by the answered mail needs the topics
in `OUTREACH_SNS_TOPIC_ARNS`. Without them only the subject counts.

## When the app is down

The Worker tries twice, then forwards the mail with the header
`X-Outreach-App: failed`. The app does not get that mail later: a person reads it
in the fallback mailbox and adds an opt-out by hand in Admin, Outreach. When the
forward fails too, Cloudflare gives the sending server a passing error, so that it
tries again.

A mail over 1 MB is cut for the app. The fallback mailbox gets all of it. A mail
that comes twice counts once.

## Undo

1. Set the routing rule of the sender address back to what it was.
2. `npx wrangler delete --name outreach-mail`
3. Empty `OUTREACH_INBOUND_SECRET` on the server and restart it. The address
   answers 503 again.
