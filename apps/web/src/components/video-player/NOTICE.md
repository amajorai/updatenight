# Video player

Vendored from videoCn (https://videocn.dev, https://github.com/romain-cll/videocn),
MIT License, copyright (c) 2026 Romain Caillé. See LICENSE in this folder.

Changes for Update Night:

- `cn` comes from `@updatenight/ui/lib/utils` and `Button` from `@updatenight/ui/components/button`.
- The Shaka engine (`shaka-engine.ts`) is left out, so the app takes no `shaka-player`
  dependency. Every source plays on the native engine.
- The folder is formatted and linted upstream's way, so Biome skips it.
- Update Night keeps every file under 500 lines, so `use-player.ts` and `player-menu.tsx`
  are split: their helpers and types live in `use-player-helpers.ts`, `use-player-types.ts`,
  `player-menu-context.ts` and `player-menu-items.tsx`. The code is unchanged apart from
  the exports and one fullscreen toggle moved into a helper.
