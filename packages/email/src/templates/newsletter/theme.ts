// The look of the newsletter is the look of every Update Night mail
// (src/theme.ts): a white page, ink words, one block of brand yellow, serif
// headlines and real pictures. These are the names the newsletter parts use.

import { light, SANS, SERIF } from "../../theme.ts";

export const COLOR = {
	page: light.page,
	ink: light.ink,
	muted: light.muted,
	faint: light.faint,
	frame: light.surface,
	border: light.border,
	yellow: light.yellow,
} as const;

export const FONT = {
	serif: SERIF,
	sans: SANS,
} as const;
