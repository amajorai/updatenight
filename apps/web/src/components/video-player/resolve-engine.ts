"use client";

import { createNativeEngine } from "./native-engine";
import type { PlayerEngine, SourceType } from "./player-engine";

/**
 * Le seul endroit où un moteur est choisi, et le seul qui connaisse les
 * implémentations. `player-engine.ts` reste un contrat sans aucun import :
 * c'est ce qui permet à chaque moteur de l'importer sans fermer de cycle.
 */

/**
 * Détection par l'extension. Elle se trompe sur les URL signées, sans extension
 * ou trompeuses : c'est à ça que sert la prop d'échappement `type`, qui la
 * court-circuite.
 */
export function detectSourceType(src: string): SourceType {
  const path = src.split(/[?#]/)[0].toLowerCase();
  if (path.endsWith(".m3u8")) return "hls";
  if (path.endsWith(".mpd")) return "dash";
  return "native";
}

/**
 * Le HLS et le DASH passent par Shaka — adaptatif, live et DVR, et surtout
 * l'absorption des divergences MSE d'un navigateur à l'autre. Tout le reste
 * demeure sur la balise seule : Shaka sait retomber sur `src=` là où MSE
 * manque, ce n'est pas une raison de lui faire passer les fichiers
 * progressifs, qui n'ont besoin d'aucun JavaScript de streaming.
 */
export function resolveEngine(src: string, type?: SourceType): PlayerEngine {
  // Update Night: the Shaka engine is left out (no HLS/DASH dependency). An
  // HLS playlist goes to the video element itself, which Safari and phones
  // play; elsewhere the card keeps its poster and links to the source.
  return createNativeEngine(type ?? detectSourceType(src));
}
