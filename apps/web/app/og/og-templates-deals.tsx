import {
	moonsSvg,
	singaporeSvg,
	svgUri,
} from "@updatenight/carousel/night/art";
import { CLAMP, Clock } from "@updatenight/carousel/night/clock";
import {
	AccentText,
	BrandRow,
	DISPLAY,
	Eyebrow,
	NUMERAL,
	Sky,
	Tile,
} from "@updatenight/carousel/night/parts";
import {
	fitTitle,
	hueFor,
	INK,
	oklch,
} from "@updatenight/carousel/night/theme";
import { SITE_HOST } from "@/src/lib/site";
import { FootRow } from "./og-foot";

const SINGAPORE = svgUri(singaporeSvg());
const MOONS = svgUri(moonsSvg(1, 1056, 150));

/** A deals campaign: the /deals poster in one frame. */
export function OgCampaign({
	dates,
	line,
	name,
	tagline,
}: {
	/** Already formatted, for example "1 Dec to 12 Dec". */
	dates: string;
	/** One real line, for example "86 deals in 9 countries". */
	line?: string;
	name: string;
	tagline: string;
}) {
	return (
		<Sky
			art={
				<div
					style={{
						position: "absolute",
						left: 0,
						bottom: 0,
						width: 1200,
						height: 320,
						display: "flex",
					}}
				>
					<div
						style={{
							position: "absolute",
							left: 0,
							bottom: 52,
							width: 1200,
							height: 268,
							display: "flex",
							backgroundImage: `radial-gradient(34% 70% at 30% 100%, ${oklch(0.8, 0.16, 60, 0.5)} 0%, rgba(0,0,0,0) 72%)`,
						}}
					/>
					<div
						style={{
							position: "absolute",
							left: 0,
							bottom: 52,
							width: 1200,
							height: 268,
							display: "flex",
							backgroundImage: `radial-gradient(40% 80% at 66% 100%, ${oklch(0.7, 0.24, 345, 0.6)} 0%, rgba(0,0,0,0) 72%)`,
						}}
					/>
					{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
					<img
						alt=""
						height={260}
						src={SINGAPORE}
						style={{
							position: "absolute",
							left: 0,
							bottom: 52,
							width: 1200,
							height: 260,
						}}
						width={1200}
					/>
					<div
						style={{
							position: "absolute",
							left: 0,
							bottom: 0,
							width: 1200,
							height: 52,
							display: "flex",
							backgroundImage: `linear-gradient(180deg, ${oklch(0.17, 0.045, 275)}, ${oklch(0.11, 0.025, 262)})`,
						}}
					/>
				</div>
			}
			glowAt={58}
			hue={340}
			padding="44px 72px 12px"
		>
			<Clock right={92} size={150} top={54} />
			<div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
				<div style={{ display: "flex", alignItems: "center", gap: 14 }}>
					<Eyebrow color="rgba(255,255,255,0.86)">Update Night Deals</Eyebrow>
					<Eyebrow color="rgba(255,255,255,0.35)">/</Eyebrow>
					<Eyebrow>{dates}</Eyebrow>
				</div>
				<AccentText
					style={{
						...NUMERAL,
						marginLeft: -6,
						fontSize: fitTitle(
							name,
							[
								[5, 236],
								[9, 168],
							],
							120
						),
						lineHeight: 0.9,
					}}
				>
					{name}
				</AccentText>
				<div
					style={{
						...CLAMP,
						maxWidth: 870,
						fontSize: 27,
						fontWeight: 500,
						lineHeight: 1.25,
						color: "rgba(255,255,255,0.82)",
						lineClamp: 1,
					}}
				>
					{tagline}
				</div>
			</div>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<span
					style={{
						display: "flex",
						fontSize: 21,
						fontWeight: 500,
						color: "rgba(255,255,255,0.6)",
					}}
				>
					{SITE_HOST}/deals
				</span>
				{line ? (
					<span
						style={{
							display: "flex",
							fontSize: 21,
							fontWeight: 600,
							color: "rgba(255,255,255,0.86)",
						}}
					>
						{line}
					</span>
				) : null}
			</div>
		</Sky>
	);
}

/** One deal, as the ticket from /deals with its tear-off stub. */
export function OgDeal({
	amount,
	amountNote = "off",
	campaign,
	ends,
	featured,
	headline,
	merchant,
	logo,
	where,
}: {
	/** The discount as shown on the stub: "40%", "S$200", "2 for 1". */
	amount: string;
	amountNote?: string;
	campaign: string;
	/** Already worded, for example "Ends 12 Dec". */
	ends?: string;
	featured?: boolean;
	headline: string;
	logo?: string;
	merchant: string;
	/** Already worded, for example "Works in Singapore and 5 more". */
	where?: string;
}) {
	const hue = hueFor(merchant);
	const notch = {
		position: "absolute",
		left: 677,
		width: 44,
		height: 44,
		borderRadius: 22,
		display: "flex",
	} as const;
	return (
		<Sky art={<div style={{ display: "flex" }} />} glowAt={50} hue={hue}>
			<BrandRow label={campaign} suffix="Deals" />
			<div style={{ display: "flex", justifyContent: "center" }}>
				<div
					style={{
						position: "relative",
						display: "flex",
						width: 1000,
						height: 316,
						borderRadius: 30,
						background: INK.paper,
						color: INK.paperInk,
						transform: "rotate(-2deg)",
						boxShadow: "0 40px 90px rgba(4,4,20,0.6)",
					}}
				>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							justifyContent: "space-between",
							width: 700,
							padding: "38px 44px 34px",
						}}
					>
						<div style={{ display: "flex", alignItems: "center", gap: 18 }}>
							<Tile
								hue={hue}
								logo={logo}
								name={merchant}
								radius={18}
								size={66}
								tone="deep"
							/>
							<span
								style={{
									...CLAMP,
									maxWidth: 380,
									fontSize: 31,
									fontWeight: 600,
									letterSpacing: "-0.02em",
									lineClamp: 1,
								}}
							>
								{merchant}
							</span>
							{featured ? (
								<span
									style={{
										display: "flex",
										padding: "6px 14px",
										borderRadius: 9999,
										background: INK.paperInk,
										color: INK.paper,
										fontSize: 17,
										fontWeight: 600,
										letterSpacing: "0.1em",
										textTransform: "uppercase",
									}}
								>
									Featured
								</span>
							) : null}
						</div>
						<div
							style={{
								...CLAMP,
								fontSize: fitTitle(
									headline,
									[
										[30, 50],
										[52, 42],
									],
									34
								),
								fontWeight: 600,
								lineHeight: 1.08,
								letterSpacing: "-0.03em",
								lineClamp: 3,
							}}
						>
							{headline}
						</div>
						<div
							style={{
								display: "flex",
								gap: 22,
								fontSize: 22,
								fontWeight: 500,
								color: oklch(0.45, 0.03, 275),
							}}
						>
							{ends ? (
								<span
									style={{
										display: "flex",
										color: INK.paperInk,
										fontWeight: 600,
									}}
								>
									{ends}
								</span>
							) : null}
							{where ? <span style={{ display: "flex" }}>{where}</span> : null}
						</div>
					</div>
					<div
						style={{
							position: "absolute",
							left: 698,
							top: 30,
							width: 0,
							height: 256,
							display: "flex",
							borderLeft: `3px dashed ${oklch(0.2, 0.03, 275, 0.22)}`,
						}}
					/>
					<div
						style={{ ...notch, top: -22, background: oklch(0.185, 0.05, 278) }}
					/>
					<div
						style={{ ...notch, bottom: -22, background: oklch(0.3, 0.1, hue) }}
					/>
					<div
						style={{
							display: "flex",
							flexDirection: "column",
							alignItems: "center",
							justifyContent: "center",
							width: 300,
							gap: 2,
						}}
					>
						<span
							style={{
								...NUMERAL,
								display: "flex",
								fontSize: fitTitle(
									amount,
									[
										[3, 150],
										[5, 112],
										[7, 84],
									],
									64
								),
								lineHeight: 0.9,
								color: oklch(0.52, 0.19, hue),
							}}
						>
							{amount}
						</span>
						<span
							style={{
								display: "flex",
								fontSize: 22,
								fontWeight: 600,
								letterSpacing: "0.16em",
								textTransform: "uppercase",
								color: oklch(0.45, 0.03, 275),
							}}
						>
							{amountNote}
						</span>
					</div>
				</div>
			</div>
			<FootRow />
		</Sky>
	);
}

/** The card a referral link unfurls to. It names nobody. */
export function OgReferral({ offer }: { offer?: string }) {
	return (
		<Sky art={<div style={{ display: "flex" }} />} glowAt={50} hue={72}>
			<BrandRow label="Invite a friend" />
			<div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
				<div
					style={{
						...DISPLAY,
						display: "flex",
						gap: 22,
						fontSize: 108,
						lineHeight: 0.92,
					}}
				>
					<span style={{ display: "flex" }}>Give a month,</span>
					<AccentText>get a month</AccentText>
				</div>
				<div
					style={{
						...CLAMP,
						maxWidth: 900,
						fontSize: 30,
						fontWeight: 500,
						lineHeight: 1.3,
						color: "rgba(255,255,255,0.78)",
						lineClamp: 2,
					}}
				>
					{offer ??
						"A friend sent you this link. Join Update Night Pro and you both get a month free."}
				</div>
			</div>
			{/* biome-ignore lint/performance/noImgElement: takumi renders to a static image, not the DOM */}
			<img
				alt=""
				height={150}
				src={MOONS}
				style={{ width: 1056, height: 150 }}
				width={1056}
			/>
			<FootRow />
		</Sky>
	);
}
