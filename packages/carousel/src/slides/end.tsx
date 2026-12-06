import { shortLink, tidy } from "../text";
import { accentFor, INK, PAD, SIZES, WIDTH } from "../theme";
import type { EndSlide, SlidePlace } from "../types";
import { CITY_HEIGHT, Clock, Night } from "./night";
import { Chip, clamp, DISPLAY, SITE_HOST, TOP_BAR, TopBar } from "./parts";

/** The last slide: where to read more and a follow line. */
export function End({ place, slide }: { place: SlidePlace; slide: EndSlide }) {
	const portrait = place.format === "portrait";
	const accent = accentFor(place.index);
	const address = shortLink(slide.url) || SITE_HOST;
	const follow = tidy(slide.followLine) || "Follow for a new update every day.";
	const handle = tidy(slide.handle);
	const headline = portrait ? 112 : 92;
	const pad = PAD[place.format];
	const offset = portrait ? 270 : 160;
	const top = pad + TOP_BAR[place.format] + offset;
	const bottom = SIZES[place.format].height - CITY_HEIGHT[place.format];
	return (
		<Night
			accent={accent}
			city
			place={place}
			quiet={[[pad - 18, top - 14, WIDTH - pad + 18, bottom]]}
		>
			<Clock
				right={PAD[place.format]}
				size={portrait ? 190 : 140}
				top={portrait ? 150 : 116}
			/>
			<TopBar place={place} />
			<div
				style={{
					...DISPLAY,
					display: "flex",
					flexDirection: "column",
					marginTop: offset,
					fontSize: headline,
					letterSpacing: "-0.045em",
					lineHeight: 1,
				}}
			>
				<span style={{ display: "flex" }}>That's the update.</span>
				<span style={{ display: "flex", color: INK.textQuiet }}>
					See you tomorrow.
				</span>
			</div>
			<div
				style={{
					...clamp(2),
					marginTop: portrait ? 44 : 30,
					fontSize: portrait ? 40 : 36,
					lineHeight: 1.28,
					color: INK.textSoft,
				}}
			>
				Every tool and story from today, with links:
			</div>
			<div style={{ display: "flex", marginTop: portrait ? 26 : 20 }}>
				<span
					style={{
						...clamp(1),
						padding: portrait ? "24px 48px" : "18px 38px",
						borderRadius: 9999,
						backgroundImage: accent.fill,
						fontSize: portrait ? 72 : 58,
						fontWeight: 600,
						letterSpacing: "-0.035em",
						lineHeight: 1.1,
						color: INK.paperInk,
						boxShadow: "0 24px 60px rgba(2,3,16,0.45)",
					}}
				>
					{address}
				</span>
			</div>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					gap: 18,
					marginTop: portrait ? 44 : 30,
				}}
			>
				<span
					style={{
						...clamp(2),
						flexShrink: 1,
						fontSize: portrait ? 36 : 32,
						fontWeight: 500,
						lineHeight: 1.25,
					}}
				>
					{follow}
				</span>
				{handle ? <Chip size={portrait ? 30 : 28}>{handle}</Chip> : null}
			</div>
		</Night>
	);
}
