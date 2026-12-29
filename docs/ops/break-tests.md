# Break tests with Tear

The models in `packages/api/tear/*.tear.ts` call our own services with many
random actions, often two at the same moment, and check the rules after every
step. They find double requests that pass a limit or upset a counter. The tool
is [Tear](https://github.com/anomalyco/tear) (`@anomaly/tear`, pinned).

They run on tables in memory (`memory-db.ts`). No database, no network and no
keys are used, so they can never reach the live site. The unique indexes come
from the real schemas. The memory tables are not MongoDB: check a finding that
depends on an index or a transaction on a throwaway MongoDB too.

| File | Test ids | What must hold |
|---|---|---|
| `library.tear.ts` | `library` | one save per person and entry, the folder limit, no save in a deleted folder |
| `pages.tear.ts` | `saved-pages`, `post-drafts` | one item per page, no more drafts than the limit |
| `counts.tear.ts` | `counts` | views, shares and followers match what happened |
| `threads.tear.ts` | `threads` | reply counts match the thread, no reply without its parent |
| `two-step.tear.ts` | `two-step` | a code works once, wrong codes pause the checks |
| `limits.tear.ts` | `chat-quota`, `referral-cap` | the weekly chats, the yearly cap of free months |

## Run them

```sh
cd packages/api
bun run test:tear                                   # all of them
bun run test:tear tear/library.tear.ts --test library
bun run test:tear tear/library.tear.ts --test library --plant-bug
```

The last one breaks a rule on purpose and must fail. If it passes, the model
does not check anything any more. `bun test` and the image builds do not run
the models. Exit codes: 0 nothing found, 1 a rule was broken, 2 no clear
answer, 3 the run itself did not work (a wrong path, a failed import).

## Read a failure

- `failed: assert:<rule>` names the rule that was broken.
- `steps` is the shortest way there that Tear found. `[a | b]` means that both
  were sent at the same moment.
- `replay` ends with a token, `tpbt1_...`. It repeats the same failure:

```sh
SKIP_ENV_VALIDATION=1 bunx tear test tear/library.tear.ts --test library --replay TOKEN --twice
```

Then read the service with those steps in hand. A real bug gets its own issue
with the rule, the steps and the token, and its fix gets a normal `bun test`.
Until it is fixed the model stays red. A token stops working when the model
changes. If the rule in the model is wrong, change the model and say why.
