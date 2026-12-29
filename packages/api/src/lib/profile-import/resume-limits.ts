/**
 * Limits of the process that reads one PDF. This file imports nothing, so
 * the reader process loads nothing of the server.
 */

/** Pages read; a resume is shorter. */
export const MAX_PDF_PAGES = 10;
/** Characters kept of the text. */
export const MAX_RESUME_TEXT = 60_000;
/** The exit code of a file that is no readable PDF. */
export const UNREADABLE_PDF = 2;
