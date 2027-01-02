// How the popup's own menus are searched, walked with the keyboard and placed.

export interface PickOption<T extends string = string> {
  label: string;
  value: T;
}

/** A menu this long gets a search field. */
export const SEARCH_FROM = 13;

const PAGE = 8;
/** The space between a menu and its button, and to the edge of the popup. */
const GAP = 4;
const EDGE = 8;
const TALLEST = 280;

/** The choices that hold every typed word, in their own order. */
export function findPicks<O extends PickOption>(options: readonly O[], typed: string): readonly O[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length === 0
    ? options
    : options.filter((option) => words.every((word) => option.label.toLowerCase().includes(word)));
}

/** Where a key moves to, or null for a key that does not move. */
export function movePick(at: number, last: number, key: string): number | null {
  switch (key) {
    case "ArrowDown":
      return Math.min(at + 1, last);
    case "ArrowUp":
      return Math.max(at - 1, 0);
    case "PageDown":
      return Math.min(at + PAGE, last);
    case "PageUp":
      return Math.max(at - PAGE, 0);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}

/** The next choice that starts with a typed letter, or -1. */
export function pickByLetter(options: readonly PickOption[], at: number, letter: string): number {
  const wanted = letter.toLowerCase();
  const matches = options.flatMap((option, index) => (option.label.toLowerCase().startsWith(wanted) ? [index] : []));
  return matches.find((index) => index > at) ?? matches[0] ?? -1;
}

interface Box {
  bottom: number;
  left: number;
  top: number;
}

interface Size {
  height: number;
  width: number;
}

/** Below the button, or above it where there is more room, and never cut off. */
export function placeMenu(button: Box, menu: Size, screen: Size) {
  const below = screen.height - button.bottom - GAP - EDGE;
  const above = button.top - GAP - EDGE;
  const up = below < Math.min(menu.height, TALLEST) && above > below;
  const left = Math.max(EDGE, Math.min(button.left, screen.width - menu.width - EDGE));
  return {
    bottom: up ? `${screen.height - button.top + GAP}px` : "auto",
    left: `${left}px`,
    maxHeight: `${Math.min(TALLEST, up ? above : below)}px`,
    top: up ? "auto" : `${button.bottom + GAP}px`,
  };
}
