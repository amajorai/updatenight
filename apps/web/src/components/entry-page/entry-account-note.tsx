"use client";

import { useAccountFirst } from "@/src/hooks/use-account-first";
import { useViewer } from "@/src/lib/use-viewer";

const NOTE_ACTION =
	"cursor-pointer rounded-sm text-foreground underline decoration-foreground/30 underline-offset-4 outline-none transition-colors hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring";

/**
 * One line under the name of a tool, for a person without an account: what an
 * account does here. Each part can be pressed and is done once they have one.
 */
export function EntryAccountNote({
	brand,
	entryId,
	name,
	signedInHint,
}: {
	brand?: { name: string; slug: string } | null;
	entryId: string;
	name: string;
	/** A session cookie came with the request. */
	signedInHint: boolean;
}) {
	const { signedIn } = useViewer(signedInHint);
	const accountFirst = useAccountFirst();
	if (signedIn) {
		return null;
	}
	return (
		<p
			className="-mt-2 mb-8 max-w-xl break-words text-[14px] text-foreground/60 leading-relaxed sm:-mt-4 sm:mb-10"
			data-testid="entry-account-note"
		>
			With a free account you can{" "}
			<button
				className={NOTE_ACTION}
				onClick={() => accountFirst({ do: "save-entry", id: entryId, name })}
				type="button"
			>
				save {name}
			</button>{" "}
			and find it on every device
			{brand && (
				<>
					, or{" "}
					<button
						className={NOTE_ACTION}
						onClick={() =>
							accountFirst({
								do: "follow",
								key: brand.slug,
								kind: "publisher",
								name: brand.name,
							})
						}
						type="button"
					>
						follow {brand.name}
					</button>{" "}
					to see its new tools and news
				</>
			)}
			.
		</p>
	);
}
