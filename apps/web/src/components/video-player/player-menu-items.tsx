"use client";

// The items of the player menu, split from player-menu.tsx for Update Night's
// file length rule. Unchanged from upstream.

import type { ReactNode } from "react";
import { CheckIcon } from "lucide-react";

import { cn } from "@updatenight/ui/lib/utils";

import { ITEM_CLASSNAME, useMenu } from "./player-menu-context";

export interface PlayerMenuItemProps {
  /** Appelé au clic ; le menu reste ouvert, c'est à l'appelant de le fermer. */
  onSelect: () => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Un item simple, sans état coché : une ligne qui mène ailleurs, comme celles
 * du menu de réglages. Il ne ferme pas le menu — ouvrir un sous-niveau ne
 * quitte pas le popup.
 */
export function PlayerMenuItem({ onSelect, disabled, className, children }: PlayerMenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      data-slot="player-menu-item"
      data-disabled={disabled ? "" : undefined}
      disabled={disabled}
      tabIndex={-1}
      className={cn(ITEM_CLASSNAME, className)}
      onClick={onSelect}
    >
      {children}
    </button>
  );
}

export interface PlayerMenuRadioItemProps {
  checked: boolean;
  onSelect: () => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

export function PlayerMenuRadioItem({
  checked,
  onSelect,
  disabled,
  className,
  children,
}: PlayerMenuRadioItemProps) {
  const { closeMenu } = useMenu();

  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      data-slot="player-menu-item"
      // `data-disabled` porte le style repris de l'amont et sert de filtre à la
      // navigation ; `disabled` met réellement le bouton hors d'atteinte.
      data-disabled={disabled ? "" : undefined}
      disabled={disabled}
      // Le menu n'a qu'un point d'entrée au clavier, son déclencheur. À
      // l'intérieur, c'est le menu qui déplace le focus, pas la tabulation.
      tabIndex={-1}
      className={cn(ITEM_CLASSNAME, className)}
      onClick={() => {
        onSelect();
        // On ferme et on rend le focus : au clavier, l'utilisateur doit
        // retrouver le déclencheur, désormais à jour de son choix.
        closeMenu(true);
      }}
    >
      {children}
      {checked ? (
        <span className="pointer-events-none absolute right-2 flex items-center justify-center">
          <CheckIcon />
        </span>
      ) : null}
    </button>
  );
}
