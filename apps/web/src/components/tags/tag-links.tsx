import { tagPath } from "@updatenight/types/tags";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { TAG } from "@/src/components/gallery/gallery-classes";

/**
 * The tags of an item as links to their pages. `tags` are main forms:
 * `normalizeTags` for an entry, `normalizeNewsTopics` for a story.
 */
export function TagLinks({
	className,
	tags,
}: {
	className?: string;
	tags: readonly string[];
}) {
	if (tags.length === 0) {
		return null;
	}
	return (
		<ul aria-label="Tags" className={cn("flex flex-wrap gap-1.5", className)}>
			{tags.map((tag) => (
				<li className="flex min-w-0" key={tag}>
					<Link
						className={cn(
							TAG,
							"min-w-0 outline-none transition-colors hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						)}
						href={tagPath(tag)}
					>
						<span className="truncate">{`#${tag}`}</span>
					</Link>
				</li>
			))}
		</ul>
	);
}
