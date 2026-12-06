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

/** The last slide: where to read more and a follow line. */
export function End({ place, slide }: { place: SlidePlace; slide: EndSlide }) {
	const { format } = place;
	const gap = GAP[format];
	const type = TYPE[format];
	const address = shortLink(slide.url) || tidy(slide.url) || SITE_HOST;
	const fit = fitHeading(address, INNER, ADDRESS, DISPLAY_TYPE);
	return (
		<Frame place={place}>
			<Space />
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
