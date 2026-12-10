// The shared parts of the player menu (its context, classes and focus
// helpers), split from player-menu.tsx for Update Night's file length rule.
// Unchanged from upstream apart from the exports.

import { createContext, useContext, type RefObject } from "react";

/** Où poser le focus quand le popup s'ouvre. */
export type InitialFocus = "checked" | "first" | "last";

/**
 * Les items sont retrouvés dans le DOM plutôt que tenus dans un registre :
 * quoi qu'on compose plus tard — un groupe, un fragment, un `map`, un item
 * inséré par une phase suivante — l'ordre du DOM reste l'ordre de navigation,
 * et il n'y a aucun inventaire à maintenir en parallèle.
 */
export const ITEM_SELECTOR =
  '[role="menuitemradio"]:not([data-disabled]),[role="menuitem"]:not([data-disabled])';

/**
 * Ce que le popup laisse libre de chaque côté dans sa hauteur mesurée : le
 * `mb-2` qui le décolle de son déclencheur, et autant au-dessus, pour qu'il ne
 * touche pas le bord du lecteur.
 */
export const POPUP_MARGIN = 16;

/** Au-delà, la frappe suivante repart d'une chaîne vide. */
export const TYPEAHEAD_RESET_MS = 500;

/**
 * Relevé dans le `dropdown-menu` amont. Seules les valeurs de rayon diffèrent
 * d'un cran entre `radix` et `base` : un jeu unique donne un rendu juste des
 * deux côtés.
 *
 * L'animation de *sortie* est sciemment abandonnée — la reproduire exigerait de
 * garder le nœud monté pendant la fermeture, avec tout ce que ça suppose de
 * pièges au focus. D'où l'absence de classes `data-closed:*`, qui ne
 * s'appliqueraient jamais.
 */
export const POPUP_CLASSNAME =
  "z-50 min-w-32 overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95";

/**
 * Idem. Le `w-full` est le seul ajout : l'amont rend ses items en `div`, qui
 * remplissent leur ligne d'office ; nous rendons des `button`, pour que le
 * focus DOM puisse réellement s'y poser, et il faut le leur demander.
 *
 * Le `pr-8` réserve la place de l'indicateur coché : rien ne bouge quand la
 * sélection change de ligne.
 */
export const ITEM_CLASSNAME =
  "relative flex w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

export interface PlayerMenuContextValue {
  open: boolean;
  triggerId: string;
  contentId: string;
  triggerRef: RefObject<HTMLButtonElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  /** Lu une fois par le popup à son montage, puis sans effet. */
  initialFocusRef: RefObject<InitialFocus>;
  openMenu: (initialFocus: InitialFocus) => void;
  closeMenu: (restoreFocus: boolean) => void;
}

export const PlayerMenuContext = createContext<PlayerMenuContextValue | null>(null);

export function useMenu(): PlayerMenuContextValue {
  const context = useContext(PlayerMenuContext);
  if (!context) {
    throw new Error("The menu parts must be rendered inside <PlayerMenu>.");
  }
  return context;
}

export function getItems(content: HTMLElement | null): HTMLElement[] {
  if (!content) return [];
  return Array.from(content.querySelectorAll<HTMLElement>(ITEM_SELECTOR));
}

export function focusInitialItem(content: HTMLElement | null, initialFocus: InitialFocus): void {
  const items = getItems(content);
  if (items.length === 0) return;
  if (initialFocus === "last") {
    items[items.length - 1].focus();
    return;
  }
  // Ouvrir sur la valeur courante évite d'avoir à parcourir la liste pour
  // retrouver où l'on en est. À défaut d'item coché, le premier.
  const checked = items.find((item) => item.getAttribute("aria-checked") === "true");
  (initialFocus === "checked" ? (checked ?? items[0]) : items[0]).focus();
}
