import { LOGO_DATA_URI } from "../logo";
import { fitHeading, shortLink, tidy } from "../text";
import { GAP, INK, INNER, TYPE } from "../theme";
import type { EndSlide, SlidePlace } from "../types";
import {
	clamp,
	DISPLAY,
	DISPLAY_TYPE,
	Foot,
	Frame,
	SITE_HOST,
	SITE_NAME,
	Space,
	Text,
} from "./parts";

/** The sizes the address may take: one line, as large as it fits. */
const ADDRESS: [number, number][] = [
	[112, 1],
	[96, 1],
	[80, 1],
	[64, 1],
	[52, 1],
];

const FOLLOW = "Follow for a new update every day.";

/** The side of the Update Night mark, the end slide's picture. */
const MARK = { portrait: 200, square: 152 } as const;

/**
 * The mark's file has room on its left; pulling it this share of its side
 * to the left lines the mark up with the text under it.
 */
const MARK_INSET = 0.18;

/** The last slide: the Update Night mark, where to read more and a follow line. */
export function End({ place, slide }: { place: SlidePlace; slide: EndSlide }) {
	const { format } = place;
	const gap = GAP[format];
	const type = TYPE[format];
	const address = shortLink(slide.url) || tidy(slide.url) || SITE_HOST;
	const fit = fitHeading(address, INNER, ADDRESS, DISPLAY_TYPE);
	return (
		<Frame place={place}>
			<Space />
			<img
				alt={SITE_NAME}
				height={MARK[format]}
				src={LOGO_DATA_URI}
				style={{
					flexShrink: 0,
					width: MARK[format],
					height: MARK[format],
					marginLeft: -Math.round(MARK[format] * MARK_INSET),
					marginBottom: gap.block,
				}}
				width={MARK[format]}
			/>
			<Text lines={2} size={type.text}>
				That's the update. Every tool and story from today, with links:
			</Text>
			<div
				style={{
					...DISPLAY,
					...clamp(1),
					flexShrink: 0,
					marginTop: gap.tight,
					marginBottom: gap.block,
					fontSize: fit.size,
					lineHeight: 1.05,
				}}
			>
				{address}
			</div>
			<Text after={gap.block} color={INK.text} lines={2} size={type.text}>
				{tidy(slide.followLine) || FOLLOW}
			</Text>
			<Foot left={tidy(slide.handle)} place={place} />
		</Frame>
	);
}
