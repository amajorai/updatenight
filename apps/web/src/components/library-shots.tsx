import type { LibraryPreviewShot } from "@/src/lib/catalog-entry";
import { componentMediaUrl } from "@/src/lib/component-media";

const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

/** The shots that are safe to show: a real picture URL on a plain hex colour. */
export function usableLibraryShots(
	shots: LibraryPreviewShot[] | undefined
): LibraryPreviewShot[] {
	return (shots ?? []).filter(
		(shot) =>
			HEX_COLOUR.test(shot.background) && Boolean(componentMediaUrl(shot.url))
	);
}

function ShotTile({
	className,
	shot,
}: {
	className?: string;
	shot: LibraryPreviewShot;
}) {
	return (
		<div
			className={`flex min-h-0 min-w-0 items-center justify-center overflow-hidden p-1.5 ${className ?? ""}`}
			style={{ backgroundColor: shot.background }}
		>
			{/* biome-ignore lint/performance/noImgElement: captured previews are served from the asset bucket */}
			{/* biome-ignore lint/correctness/useImageSize: sized by the tile */}
			<img
				alt={`${shot.name} component preview`}
				className="max-h-full max-w-full object-contain"
				loading="lazy"
				src={shot.url}
			/>
		</div>
	);
}

/**
 * A library card's picture: photos of its own components, one large and up
 * to two small, so the card shows what is inside rather than a share image.
 */
export function LibraryShots({ shots }: { shots: LibraryPreviewShot[] }) {
	const [lead, ...rest] = shots;
	if (!lead) {
		return null;
	}
	if (rest.length === 0) {
		return <ShotTile className="size-full p-3" shot={lead} />;
	}
	return (
		<div
			className={`grid size-full gap-[2px] bg-background ${rest.length === 1 ? "grid-cols-2" : "grid-cols-[3fr_2fr] grid-rows-2"}`}
		>
			<ShotTile
				className={rest.length === 1 ? "" : "row-span-2 p-2.5"}
				shot={lead}
			/>
			{rest.map((shot) => (
				<ShotTile key={shot.url} shot={shot} />
			))}
		</div>
	);
}
