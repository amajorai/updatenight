# Two-step sign-in for admins

Every account with the admin or editor role needs an authenticator app or a
passkey. The API checks it on each admin route
(`packages/api/src/middleware/guards.ts` and `two-step-auth.ts`); the rules are
in `packages/auth/src/two-step/gate.ts`.

- Without a second step, every admin page shows the set-up in its place
  (`apps/web/app/admin/two-step-gate.tsx`): set it up, save the recovery
  codes, and the page opens. There is no deadline and no notice.
- Admin pages open for 7 days after a confirmation on the same session.
- Critical actions ask again, then stay quiet for 30 minutes. Everything that
  changes something is critical unless `packages/api/src/lib/admin-actions.ts`
  lists it as routine.
- Role changes and two-step resets ask every time.
- Five wrong codes pause checks for 15 minutes.
- Jobs and the CLI use their own keys and never pass through this rule.

The rule is a row in the database. While there is none, nothing is asked.

## The command

It runs in the server container, prints no names or addresses, and changes
nothing without `--write`.

```sh
# Where things stand
docker exec <server container> bun run dist/two-step.mjs
# Start the rule for everybody. With --days 3 the staff of today are spared
# for 3 days, to test it first with a new admin account
docker exec <server container> bun run dist/two-step.mjs --start --write
# Move the day until which they are spared, or remove the rule
docker exec <server container> bun run dist/two-step.mjs --enforce-at 2027-01-04 --write
docker exec <server container> bun run dist/two-step.mjs --off --write
```

## Somebody lost their phone

1. A recovery code works in place of the app or the passkey.
2. Without one, another admin resets the account and gives a reason.
3. The only admin is let back in from the server:

```sh
docker exec <server container> bun run dist/two-step.mjs --reset <email or id> --reason "Lost phone" --write
```

A reset removes the app, the passkeys, the recovery codes and every session of
that account, and leaves an audit line. The person signs in again as before
and sets up a new method before the admin pages open. Check who is asking
before you run it.
