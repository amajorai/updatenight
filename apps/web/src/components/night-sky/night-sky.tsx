import { skyVersion } from "@updatenight/carousel/night/sky-version";
import "./night-sky.css";

/**
 * The night sky every dark banner of the site shares, as on the share images
 * and in the newsletter. It fills a parent that is `relative isolate
 * overflow-hidden`; what stands on it is `relative` too. The horizon takes
 * the lowest 16% of the picture: leave that much room under the words.
 */
export function NightSky({
	plain = false,
	priority = false,
	seed,
	words = "across",
}: {
	/** Only the sky, without the horizon: for a strip of one line. */
	plain?: boolean;
	/** At the top of a page: load the picture at once. */
	priority?: boolean;
	/** The same seed always gets the same sky. */
	seed: string;
	/** Where the words stand on a wide screen; on a phone it is always across. */
	words?: "across" | "left";
}) {
	return (
		<div
			aria-hidden="true"
			className="un-night-sky pointer-events-none absolute inset-0"
		>
			{/* biome-ignore lint/performance/noImgElement: the optimiser would compress it again, which draws steps in the dark sky */}
			<img
				alt=""
				className={`absolute inset-0 size-full object-cover ${plain ? "object-top" : "object-bottom"}`}
				decoding="async"
				height={1260}
				loading={priority ? "eager" : "lazy"}
				src={`/night-sky/${skyVersion(seed) + 1}.webp`}
				width={2400}
			/>
			<div
				className="un-night-sky-shade absolute inset-0"
				data-plain={plain}
				data-words={words}
			/>
		</div>
	);
}
