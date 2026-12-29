# Update Night: rules for agents

## Lint and format

The repo uses Ultracite (Biome).

- Fix: `bun x ultracite fix`
- Check: `bun x ultracite check`

Run the fix before committing.

## Tests

- Assertions go inside `it()` or `test()` blocks; no `.only` or `.skip` in committed code.
- Models that try many orders of double requests are in `packages/api/tear` (`docs/ops/break-tests.md`). Run them after a change of a limit, a counter or the private library.

## Checks and deploys

The repository is public, so every push to `master` is checked on free GitHub-hosted runners (`.github/workflows/ci.yml`): types, tests, lint and the line limit, one job each. Do not propose a paid CI service, a larger runner or a new server for CI.

- To check a large change before you push it, start `.github/workflows/try.yml` by hand with the change as a patch. Its header shows the three commands.
- The checks that gate a deploy run on GitHub Actions, inside the image builds of `apps/server` and `apps/web` (`.github/workflows/images.yml`, `scripts/verify.ts --image server` and `--image web`). A failed check gives no image and the running version stays up. The production host builds nothing, it only pulls: a build there once took the site down.
- Before a merge to `master`, run `bun run verify` (lint, types, tests). Before a release, run `bun run verify:full`.
- A push does not go live by itself: a maintainer switches the site to the built images (`docs/ops/deploys.md`). Do not use `bun run deploy`, it builds on the production host. To run your own copy, see the self-hosting docs in `apps/web/content/docs/self-hosting`.
- On a server, read container logs only with `scripts/ops/container-logs.sh` (`docs/ops/container-logs.md`): a whole `docker logs` can use up the host's memory.
- `scripts/bun-version-pins.test.ts` fails if a workflow uses another runner, another Bun version, a secret or an action without a pinned commit.

---

## Modern web platform

This project's Baseline target is Baseline Widely available. Follow Chrome's [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance): native platform features first, polyfills only behind a feature check.

- Before building UI (dialogs, popovers, forms, motion, images, scrolling), look the task up: `bunx modern-web-guidance@latest search "<what you are building>"`, then `bunx modern-web-guidance@latest retrieve <guide-id>`.
- After UI changes, run `bunx modern-web-guidance@latest legacy-scan apps/web` (and the app you touched) and fix what it reports, or note why a finding does not apply.
- A custom `keydown` handler that acts on Enter must skip IME composition, or Chinese, Japanese and Korean typists send half-typed text: `if (e.nativeEvent.isComposing || e.keyCode === 229) return;`
- Prefer `toSorted()` over `[...arr].sort()`, `AbortSignal.timeout(ms)` over an AbortController plus `setTimeout`, and `scrollbar-width` / `scrollbar-color` over `::-webkit-scrollbar`.
- Modals use `<dialog>` with `showModal()`; menus, tooltips and toasts use the `popover` attribute. The LCP image gets `fetchpriority="high"` and is never lazy-loaded.
