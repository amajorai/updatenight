import { twMerge } from "tailwind-merge";

import { formatStarCount, GITHUB_URL, githubLabel } from "@/lib/github";

/*
 * The star button of the docs header: a star and the repository's star
 * count, the same pill as on Alchemy. It opens the repository on GitHub.
 * Layouts render it only for a repository that visitors can open (see
 * lib/github.ts), with the count GitHub gave.
 */

/** The outline star of lucide, which this app does not install. */
function Star({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
    </svg>
  );
}

/**
 * The star and its number. With no stars yet it invites the first one
 * instead of showing a zero.
 */
export function StarCount({ stars }: { stars: number }) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums">
      <Star className="size-3.5 transition-colors duration-200 group-hover:fill-amber-400 group-hover:text-amber-400" />
      {stars ? formatStarCount(stars) : "Star"}
    </span>
  );
}

/** The header pill: star and count, no GitHub mark. Opens the repository. */
export function GithubLink({
  stars,
  className,
}: {
  stars: number;
  className?: string;
}) {
  return (
    <a
      aria-label={githubLabel(stars)}
      className={twMerge(
        "group inline-flex h-8 shrink-0 items-center gap-2 rounded-full bg-fd-secondary px-3 font-medium text-[13px] text-fd-muted-foreground outline-none transition-colors hover:bg-[color-mix(in_oklch,var(--color-fd-secondary),var(--color-fd-foreground)_5%)] hover:text-fd-foreground focus-visible:ring-2 focus-visible:ring-fd-ring focus-visible:ring-offset-2 focus-visible:ring-offset-fd-background",
        className,
      )}
      href={GITHUB_URL}
      rel="noopener"
      target="_blank"
    >
      <StarCount stars={stars} />
    </a>
  );
}
