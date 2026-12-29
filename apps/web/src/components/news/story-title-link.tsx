import type { NewsCompiled } from "@updatenight/types/news";
import Link from "next/link";
import type { ReactNode } from "react";
import { newsItemPath, withRef } from "@/src/lib/news";

const TITLE_LINK =
	"outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring";

/**
 * The link on a story's title, stretched over the whole row or card. A story
 * opens its source in a new tab. A story with an article of our own opens
 * that article here, in the same tab.
 */
export function StoryTitleLink({
	children,
	story,
}: {
	children: ReactNode;
	story: { _id: string; compiled?: NewsCompiled; sourceUrl: string };
}) {
	if (story.compiled) {
		return (
			<Link className={TITLE_LINK} href={newsItemPath(story._id)}>
				{children}
			</Link>
		);
	}
	return (
		<a
			className={TITLE_LINK}
			href={withRef(story.sourceUrl)}
			rel="noopener noreferrer"
			target="_blank"
		>
			{children}
			<span className="sr-only"> (opens in a new tab)</span>
		</a>
	);
}
