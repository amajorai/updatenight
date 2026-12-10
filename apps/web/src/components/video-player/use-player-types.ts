// Types of `usePlayer`, split from use-player.ts for Update Night's file length
// rule. Unchanged from upstream.

import type { RefCallback, RefObject } from "react";

import type { SourceType } from "./player-engine";
import type { PlayerStateStore } from "./player-state-store";
import type { PlayheadStore } from "./playhead-store";

export interface PlayerActions {
  play(): Promise<void>;
  pause(): void;
  togglePlay(): void;
  seek(time: number): void;
  /** Avance (positif) ou recule (négatif) depuis la position réelle de l'élément. */
  seekBy(seconds: number): void;
  /** Ramène au bord du direct, et relance la lecture si elle était arrêtée. */
  goToLive(): void;
  setVolume(volume: number): void;
  /**
   * Monte ou baisse le volume d'un pas, en tenant compte du muet. La keymap et
   * le curseur de volume passent tous deux par ici : une flèche fait la même
   * chose des deux côtés.
   */
  stepVolume(delta: number): void;
  setMuted(muted: boolean): void;
  toggleMuted(): void;
  setPlaybackRate(rate: number): void;
  toggleFullscreen(): void;
  togglePictureInPicture(): void;
  selectQuality(id: string | null): void;
}

export interface UsePlayerOptions {
  src: string;
  type?: SourceType;
  /** 0 à 1. Défaut 0,5. */
  defaultVolume?: number;
  defaultMuted?: boolean;
  /** Cible du plein écran. À défaut, le `<video>` lui-même. */
  containerRef?: RefObject<HTMLElement | null>;
}

export interface UsePlayerResult {
  /**
   * À poser sur le `<video>`. C'est le hook qui fabrique la ref, et non
   * l'appelant qui lui en confie une : une callback ref adossée à un état
   * permet aux effets de suivre l'élément s'il est un jour remplacé — rendu
   * conditionnel, `key` différente. Avec un objet ref figé, ils resteraient
   * accrochés au nœud mort et le lecteur deviendrait inerte sans rien dire.
   */
  ref: RefCallback<HTMLVideoElement>;
  /** L'état, à lire par tranches. Référence stable pour la vie du composant. */
  store: PlayerStateStore;
  actions: PlayerActions;
  playhead: PlayheadStore;
}
