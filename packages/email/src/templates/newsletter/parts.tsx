import { Link, Text } from "@react-email/components";
import { Block, IfDrawn, LinkedPicture, TABLE } from "../../components/box.tsx";
import { PillButton } from "../../components/button.tsx";
import { Content, type FooterLink } from "../../components/layout.tsx";
import { DIGEST_COPY, sponsoredBy, visitSponsor } from "./copy.ts";
import { ButtonRow, COLUMN_WIDTH, Frame, label } from "./parts-base.tsx";
import { COLOR, FONT } from "./theme.ts";
import type { DigestLinks, DigestSponsor, DigestUpgrade } from "./types.ts";

/**
 * The cover: the edition and the issue in one sentence, under the shared
 * logo row. The weekly cover is brand yellow, the daily one is night, so
 * the two never look alike in an inbox.
 */
export function Cover({
	edition,
	headline,
	meta,
	tone,
}: {
	edition: string;
	headline: string;
	meta: string[];
	tone: "yellow" | "night";
}) {
	const night = tone === "night";
	const text = night ? COLOR.yellow : COLOR.ink;
	const soft = night ? "#BEA653" : "#66592C";
	return (
		<Content top={28}>
			<Block
				className={night ? "un-cover un-night" : "un-cover"}
				style={{
					backgroundColor: night ? COLOR.ink : COLOR.yellow,
					borderRadius: "28px",
					padding: "26px 30px 30px",
				}}
			>
				<Text
					style={{
						...label,
						color: text,
						fontSize: "14px",
						fontWeight: 600,
					}}
				>
					{edition}
				</Text>
				<Text
					className="un-cover-title"
					style={{
						color: text,
						fontFamily: FONT.serif,
						fontSize: "44px",
						fontWeight: 400,
						letterSpacing: "-0.01em",
						lineHeight: "46px",
						margin: "40px 0 0",
					}}
				>
					{headline}
				</Text>
				<Text
					style={{
						color: soft,
						fontFamily: FONT.sans,
						fontSize: "14px",
						lineHeight: "20px",
						margin: "18px 0 0",
					}}
				>
					{meta.join("  ·  ")}
				</Text>
			</Block>
		</Content>
	);
}

/** The heading of a part of the issue, with one quiet link on the right. */
export function PartTitle({
	link,
	title,
}: {
	link?: { href: string; label: string };
	title: string;
}) {
	return (
		<Content top={48}>
			<table {...TABLE} width="100%">
				<tbody>
					<tr>
						<td style={{ verticalAlign: "bottom" }}>
							<Text
								className="un-ink"
								style={{
									color: COLOR.ink,
									fontFamily: FONT.serif,
									fontSize: "30px",
									fontWeight: 400,
									lineHeight: "33px",
									margin: 0,
								}}
							>
								{title}
							</Text>
						</td>
						{link ? (
							<td align="right" style={{ verticalAlign: "bottom" }}>
								<Text
									className="un-muted"
									style={{ ...label, lineHeight: "30px" }}
								>
									<Link
										className="un-muted"
										href={link.href}
										style={{ color: COLOR.muted }}
									>
										{link.label}
									</Link>
								</Text>
							</td>
						) : null}
					</tr>
				</tbody>
			</table>
		</Content>
	);
}

/** The side space in the box of the paid slot. */
const SPONSOR_SIDE = 24;

/** The paid slot. It always says that it is paid for. */
export function SponsorBlock({ sponsor }: { sponsor: DigestSponsor }) {
	return (
		<Content top={48}>
			<Frame
				className="un-block"
				padding={`22px ${SPONSOR_SIDE}px 24px`}
				radius={24}
			>
				<Text className="un-faint" style={{ ...label, color: COLOR.faint }}>
					{sponsoredBy(sponsor.name)}
				</Text>
				{sponsor.image ? (
					<Block above={14}>
						<IfDrawn src={sponsor.image}>
							<LinkedPicture
								alt={sponsor.name}
								href={sponsor.url}
								radius={16}
								src={sponsor.image}
								width={COLUMN_WIDTH - 2 * SPONSOR_SIDE}
							/>
						</IfDrawn>
					</Block>
				) : null}
				<Text
					className="un-ink"
					style={{
						color: COLOR.ink,
						fontFamily: FONT.sans,
						fontSize: "16px",
						lineHeight: "25px",
						margin: "12px 0 0",
					}}
				>
					{sponsor.line}
				</Text>
				<Text
					className="un-ink"
					style={{
						color: COLOR.ink,
						fontFamily: FONT.sans,
						fontSize: "15px",
						fontWeight: 600,
						lineHeight: "20px",
						margin: "10px 0 0",
					}}
				>
					<Link
						className="un-ink"
						href={sponsor.url}
						style={{ color: COLOR.ink, textDecoration: "underline" }}
					>
						{visitSponsor(sponsor.name)}
					</Link>
				</Text>
			</Frame>
		</Content>
	);
}

/** The offer of the daily edition, at the end of the free weekly. */
export function UpgradeBlock({ upgrade }: { upgrade: DigestUpgrade }) {
	return (
		<Content top={48}>
			<Block
				className="un-block un-flip"
				style={{
					backgroundColor: COLOR.ink,
					borderRadius: "32px",
					padding: "32px 32px 34px",
				}}
			>
				<Text className="un-flip-soft" style={{ ...label, color: "#BEA653" }}>
					{DIGEST_COPY.upgrade.kicker}
				</Text>
				<Text
					className="un-block-title un-flip-text"
					style={{
						color: COLOR.yellow,
						fontFamily: FONT.serif,
						fontSize: "42px",
						fontWeight: 400,
						letterSpacing: "-0.01em",
						lineHeight: "44px",
						margin: "10px 0 0",
					}}
				>
					{DIGEST_COPY.upgrade.title}
				</Text>
				<Text
					className="un-flip-soft"
					style={{
						color: "#BEA653",
						fontFamily: FONT.sans,
						fontSize: "15px",
						lineHeight: "24px",
						margin: "12px 0 0",
					}}
				>
					{DIGEST_COPY.upgrade.body}
				</Text>
				<ButtonRow
					above={22}
					button={
						<PillButton
							background={COLOR.yellow}
							color={COLOR.ink}
							href={upgrade.url}
							kind="small"
							tone="un-flip-btn"
						>
							{DIGEST_COPY.upgrade.button}
						</PillButton>
					}
					note={
						upgrade.priceLabel ? (
							<Text
								className="un-flip-soft"
								style={{ ...label, color: "#BEA653" }}
							>
								{upgrade.priceLabel}
							</Text>
						) : null
					}
				/>
			</Block>
		</Content>
	);
}

/** The footer links of an issue: the web copy, settings and the way out. */
export function footerLinks(links: DigestLinks): FooterLink[] {
	return [
		...(links.webUrl
			? [{ href: links.webUrl, label: DIGEST_COPY.footer.web }]
			: []),
		{ href: links.preferencesUrl, label: DIGEST_COPY.footer.preferences },
		{ href: links.unsubscribeUrl, label: DIGEST_COPY.footer.unsubscribe },
	];
}
