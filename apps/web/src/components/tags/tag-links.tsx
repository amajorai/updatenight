import { tagPath } from "@updatenight/types/tags";
import { cn } from "@updatenight/ui/lib/utils";
import Link from "next/link";
import { TAG_LINK } from "@/src/components/gallery/gallery-classes";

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
						className={cn(TAG_LINK, "min-w-0")}
						data-slot="badge"
						href={tagPath(tag)}
					>
						<span className="truncate">{`#${tag}`}</span>
					</Link>
				</li>
			))}
		</ul>
	);
}
