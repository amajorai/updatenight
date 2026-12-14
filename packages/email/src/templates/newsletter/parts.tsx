import { Img, Link, Text } from "@react-email/components";
import type { FooterLink } from "../../components/layout.tsx";
import { DIGEST_COPY, sponsoredBy, visitSponsor } from "./copy.ts";
import { Band, Block, label, pill } from "./parts-base.tsx";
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
		<Band top={28}>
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
						lineHeight: 1.04,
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
		</Band>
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
		<Band top={48}>
			<table
				border={0}
				cellPadding={0}
				cellSpacing={0}
				role="presentation"
				width="100%"
			>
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
									lineHeight: 1.1,
									margin: 0,
								}}
							>
								{title}
							</Text>
						</td>
						{link ? (
							<td align="right" style={{ verticalAlign: "bottom" }}>
								<Link
									className="un-muted"
									href={link.href}
									style={{ ...label, lineHeight: "30px" }}
								>
									{link.label}
								</Link>
							</td>
						) : null}
					</tr>
				</tbody>
			</table>
		</Band>
	);
}

/** The paid slot. It always says that it is paid for. */
export function SponsorBlock({ sponsor }: { sponsor: DigestSponsor }) {
	return (
		<Band top={48}>
			<Block
				className="un-frame un-block"
				style={{
					backgroundColor: COLOR.frame,
					borderRadius: "24px",
					padding: "22px 24px 24px",
				}}
			>
				<Text className="un-faint" style={{ ...label, color: COLOR.faint }}>
					{sponsoredBy(sponsor.name)}
				</Text>
				{sponsor.image ? (
					<Link href={sponsor.url}>
						<Img
							alt={sponsor.name}
							src={sponsor.image}
							style={{
								borderRadius: "16px",
								display: "block",
								height: "auto",
								marginTop: "14px",
								width: "100%",
							}}
							width="100%"
						/>
					</Link>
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
				<Link
					className="un-ink"
					href={sponsor.url}
					style={{
						color: COLOR.ink,
						display: "inline-block",
						fontFamily: FONT.sans,
						fontSize: "15px",
						fontWeight: 600,
						marginTop: "10px",
						textDecoration: "underline",
					}}
				>
					{visitSponsor(sponsor.name)}
				</Link>
			</Block>
		</Band>
	);
}

/** The offer of the daily edition, at the end of the free weekly. */
export function UpgradeBlock({ upgrade }: { upgrade: DigestUpgrade }) {
	return (
		<Band top={48}>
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
						lineHeight: 1.04,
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
				<table
					border={0}
					cellPadding={0}
					cellSpacing={0}
					role="presentation"
					style={{ marginTop: "22px" }}
				>
					<tbody>
						<tr>
							<td>
								<Link
									className="un-flip-btn"
									href={upgrade.url}
									style={{
										...pill,
										backgroundColor: COLOR.yellow,
										color: COLOR.ink,
										fontWeight: 600,
									}}
								>
									{DIGEST_COPY.upgrade.button}
								</Link>
							</td>
							{upgrade.priceLabel ? (
								<td style={{ paddingLeft: "14px" }}>
									<Text
										className="un-flip-soft"
										style={{ ...label, color: "#BEA653" }}
									>
										{upgrade.priceLabel}
									</Text>
								</td>
							) : null}
						</tr>
					</tbody>
				</table>
			</Block>
		</Band>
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
