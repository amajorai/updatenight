// Helpers of `usePlayer`, split from use-player.ts for Update Night's file
// length rule. Unchanged from upstream apart from the exports.

import type { PlayerError } from "./player-engine";

/**
 * Assez fort pour être audible sans faire sursauter, assez bas pour qu'on
 * monte le son plutôt que de couper.
 */
export const DEFAULT_VOLUME = 0.5;

/** Voir `goToLive` : la marge qui évite de se poser sur un segment absent. */
export const LIVE_EDGE_MARGIN = 1;

/**
 * Les événements qui font bouger l'état « lent ». `timeupdate` et `progress`
 * n'y sont volontairement pas : ils appartiennent au store de la tête de
 * lecture, et les faire passer par React annulerait tout l'intérêt du store.
 */
export const MEDIA_EVENTS = [
  "loadstart",
  "loadedmetadata",
  "canplay",
  "canplaythrough",
  "waiting",
  "stalled",
  "durationchange",
  "play",
  "playing",
  "pause",
  "ended",
  "seeking",
  "seeked",
  "emptied",
  "volumechange",
  "ratechange",
] as const;

/**
 * Safari n'a jamais retiré ses préfixes, et l'iPhone n'a jamais eu l'API
 * standard du tout. On teste la présence des méthodes plutôt que la marque du
 * navigateur : le jour où WebKit s'aligne, ce code n'a pas à changer.
 */
interface WebkitFullscreenElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface WebkitFullscreenDocument {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

/**
 * Sur iPhone, seule la vidéo passe en plein écran, et c'est le système qui la
 * rend : notre interface disparaît le temps du plein écran. C'est un repli, pas
 * un choix — on ne l'utilise que s'il est la seule option.
 */
interface WebkitFullscreenVideo {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
}

export type FullscreenMode = "element" | "webkit" | "video" | "none";

function webkitDocument(): Document & WebkitFullscreenDocument {
  return document as Document & WebkitFullscreenDocument;
}

function webkitVideo(video: HTMLVideoElement): HTMLVideoElement & WebkitFullscreenVideo {
  return video as HTMLVideoElement & WebkitFullscreenVideo;
}

export function detectFullscreenMode(target: HTMLElement, video: HTMLVideoElement): FullscreenMode {
  if (typeof target.requestFullscreen === "function") return "element";
  const prefixed = target as HTMLElement & WebkitFullscreenElement;
  if (typeof prefixed.webkitRequestFullscreen === "function") return "webkit";
  if (typeof webkitVideo(video).webkitEnterFullscreen === "function") return "video";
  return "none";
}

export function isFullscreenActive(target: HTMLElement, video: HTMLVideoElement): boolean {
  const doc = webkitDocument();
  const active = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  // Un autre élément de la page peut être en plein écran sans que ça nous
  // concerne ; on ne répond vrai que si c'est bien notre cible.
  if (active) return active === target || active.contains(target);
  // Plein écran natif iOS : le document n'en sait rien, seule la vidéo le sait.
  return webkitVideo(video).webkitDisplayingFullscreen === true;
}

/**
 * Plein écran et Picture-in-Picture rejettent quand le geste utilisateur
 * manque ou quand l'utilisateur refuse. Ce n'est pas une erreur du lecteur : le
 * `PlayerState.error` est réservé à ce qui empêche la lecture.
 */
export function ignoreRejection(result: unknown): void {
  if (result instanceof Promise) void result.catch(() => undefined);
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 1);
}

export function toPlayerError(error: MediaError | null): PlayerError {
  // Les navigateurs remplissent rarement `message`, et jamais dans la langue de
  // l'hôte : c'est le `code` qui porte l'information exploitable.
  const message = error?.message || "Playback failed.";
  if (error) {
    if (error.code === error.MEDIA_ERR_ABORTED) return { code: "aborted", message };
    if (error.code === error.MEDIA_ERR_NETWORK) return { code: "network", message };
    if (error.code === error.MEDIA_ERR_DECODE) return { code: "decode", message };
  }
  // `MEDIA_ERR_SRC_NOT_SUPPORTED`, et le cas où l'élément a émis `error` sans
  // exposer de `MediaError` : dans les deux cas le navigateur ne sait pas lire
  // cette source.
  return { code: "unsupported", message };
}

export function engineErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "The video engine could not load the source.";
}

/**
 * Entre en plein écran ou en sort, selon le mode détecté au montage. Sorti de
 * `usePlayer` pour Update Night, qui garde ses fichiers sous 500 lignes.
 */
export function toggleFullscreenOf(
  target: HTMLElement,
  video: HTMLVideoElement,
  mode: FullscreenMode,
): void {
  const doc = webkitDocument();
  const prefixedVideo = webkitVideo(video);

  if (isFullscreenActive(target, video)) {
    if (typeof doc.exitFullscreen === "function") ignoreRejection(doc.exitFullscreen());
    else if (typeof doc.webkitExitFullscreen === "function") doc.webkitExitFullscreen();
    else prefixedVideo.webkitExitFullscreen?.();
    return;
  }

  switch (mode) {
    case "element":
      ignoreRejection(target.requestFullscreen());
      break;
    case "webkit":
      (target as HTMLElement & WebkitFullscreenElement).webkitRequestFullscreen?.();
      break;
    case "video":
      prefixedVideo.webkitEnterFullscreen?.();
      break;
    default:
      break;
  }
}
