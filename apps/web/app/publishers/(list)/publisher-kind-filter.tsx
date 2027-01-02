import Link from "next/link";
import { pillClass } from "@/src/components/gallery/gallery-classes";

/** The two lists of publishers: tool makers (the default) and news outlets. */
export type PublisherKind = "makers" | "outlets";

/** The kind a `?kind=` value asks for; anything else is the default list. */
export function publisherKind(
	value: string | string[] | undefined
): PublisherKind {
	const kind = Array.isArray(value) ? value[0] : value;
	return kind === "outlets" ? "outlets" : "makers";
}

/** Address of one list; the default list is the plain page. */
export function publishersHref(kind: PublisherKind): string {
	return kind === "outlets" ? "/publishers?kind=outlets" : "/publishers";
}

/** What each list says when empty. */
export const PUBLISHER_LIST_COPY: Record<
	PublisherKind,
	{ empty: string; emptyTitle: string }
> = {
	makers: {
		empty:
			"Companies and makers appear here once their tools are in the catalog.",
		emptyTitle: "No publishers yet",
	},
	outlets: {
		empty: "Sites and accounts appear here once their stories are in the news.",
		emptyTitle: "No news outlets yet",
	},
};

const PILLS: { kind: PublisherKind; label: string }[] = [
	{ kind: "makers", label: "Tool makers" },
	{ kind: "outlets", label: "News outlets" },
];

/** One pill per list, each a real link, in the style of the news filter. */
export function PublisherKindFilter({ active }: { active: PublisherKind }) {
	return (
		<nav
			aria-label="Kinds of publishers"
			className="mb-8 flex gap-1.5"
			data-tab-row=""
		>
			{PILLS.map((pill) => (
				<Link
					aria-current={pill.kind === active ? "page" : undefined}
					className={pillClass(pill.kind === active)}
					data-tab={pill.kind}
					href={publishersHref(pill.kind)}
					key={pill.kind}
				>
					{pill.label}
				</Link>
			))}
		</nav>
	);
}
