// The Git commit this build of the site was made from, set by next.config.ts
// (UN_GIT_SHA) and inlined at build time. Shown in the footer, served in
// /version.json and sent with every error report, so a report names the
// build it came from.

/** The full commit id, or null when the build could not tell. */
export const GIT_SHA: string | null = process.env.UN_GIT_SHA || null;

/** The short commit id people quote, or null. */
export const SHORT_SHA: string | null = GIT_SHA ? GIT_SHA.slice(0, 7) : null;
