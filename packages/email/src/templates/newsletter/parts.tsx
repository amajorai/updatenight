import {
	Body,
	Container,
	Head,
	Html,
	Img,
	Link,
	Preview,
	Text,
} from "@react-email/components";
import type { CSSProperties, ReactNode } from "react";
import {
	COLOR,
	FONT,
	FONT_SHEET,
	LOGO,
	NEWSLETTER_CSS,
	WIDTH,
} from "./theme.ts";
import type {
	DigestLinks,
	DigestSponsor,
	DigestStory,
	DigestTool,
	DigestUpgrade,
} from "./types.ts";

const LOGO_WIDTH = 136;
const LOGO_HEIGHT = 34;
const MARK_SIZE = 28;
const CARDS_PER_ROW = 2;
// Spaces that a mail app keeps: plain ones fold into one.
const SPACER = String.fromCharCode(160).repeat(3);

const label: CSSProperties = {
	color: COLOR.muted,
	fontFamily: FONT.sans,
	fontSize: "13px",
	fontWeight: 500,
	lineHeight: "18px",
	margin: 0,
};

const pill: CSSProperties = {
	backgroundColor: COLOR.ink,
	borderRadius: "999px",
	color: COLOR.page,
	display: "inline-block",
	fontFamily: FONT.sans,
	fontSize: "15px",
	fontWeight: 500,
	lineHeight: "20px",
	padding: "12px 22px",
};

/** One table cell that fills the row: the only box mail apps lay out alike. */
export function Block({
	children,
	className,
	style,
}: {
	children: ReactNode;
	className?: string;
	style?: CSSProperties;
}) {
	return (
		<table
			border={0}
			cellPadding={0}
			cellSpacing={0}
			role="presentation"
			style={{ borderCollapse: "separate" }}
			width="100%"
		>
			<tbody>
				<tr>
					<td className={className} style={style}>
						{children}
					</td>
				</tr>
			</tbody>
		</table>
	);
}

/** The page of every issue: fonts, the dark colours and the centred column. */
export function Shell({
	children,
	preview,
}: {
	children: ReactNode;
	preview: string;
}) {
	return (
		<Html lang="en">
			<Head>
				<meta content="light dark" name="color-scheme" />
				<meta content="light dark" name="supported-color-schemes" />
				<link href={FONT_SHEET} rel="stylesheet" />
				<style>{NEWSLETTER_CSS}</style>
			</Head>
			<Preview>{preview}</Preview>
			<Body
				className="un-page"
				style={{
					backgroundColor: COLOR.page,
					fontFamily: FONT.sans,
					margin: 0,
					padding: 0,
				}}
			>
				<Container
					style={{ margin: "0 auto", maxWidth: `${WIDTH}px`, width: "100%" }}
				>
					{children}
				</Container>
			</Body>
		</Html>
	);
}

/** A band of the page with the side margins of the issue. */
export function Band({
	children,
	top = 0,
}: {
	children: ReactNode;
	top?: number;
}) {
	return (
		<Block className="un-pad" style={{ padding: `${top}px 24px 0` }}>
			{children}
		</Block>
	);
}

/**
 * The cover: the name, the edition and the issue in one sentence. The weekly
 * cover is brand yellow, the daily one is night, so the two never look alike
 * in an inbox.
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
	const soft = night ? "rgba(255, 223, 112, 0.72)" : "rgba(24, 20, 9, 0.66)";
	return (
		<Band top={16}>
			<Block
				className={night ? "un-cover un-night" : "un-cover"}
				style={{
					backgroundColor: night ? COLOR.ink : COLOR.yellow,
					borderRadius: "32px",
					padding: "28px 32px 34px",
				}}
			>
				<table
					border={0}
					cellPadding={0}
					cellSpacing={0}
					role="presentation"
					width="100%"
				>
					<tbody>
						<tr>
							<td style={{ verticalAlign: "middle" }}>
								<Img
									alt="Update Night"
									height={LOGO_HEIGHT}
									src={night ? LOGO.yellow : LOGO.ink}
									style={{ display: "block" }}
									width={LOGO_WIDTH}
								/>
							</td>
							<td align="right" style={{ verticalAlign: "middle" }}>
								<Text
									style={{
										...label,
										color: text,
										fontSize: "14px",
									}}
								>
									{edition}
								</Text>
							</td>
						</tr>
					</tbody>
				</table>
				<Text
					className="un-cover-title"
					style={{
						color: text,
						fontFamily: FONT.serif,
						fontSize: "52px",
						fontWeight: 400,
						letterSpacing: "-0.01em",
						lineHeight: 1.02,
						margin: "72px 0 0",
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

/** A picture in the soft frame of the site. */
function Framed({
	alt,
	height,
	href,
	src,
}: {
	alt: string;
	height?: number;
	href: string;
	src: string;
}) {
	return (
		<Block
			className="un-frame"
			style={{
				backgroundColor: COLOR.frame,
				borderRadius: "26px",
				padding: "8px",
			}}
		>
			<Link href={href}>
				<Img
					alt={alt}
					src={src}
					style={{
						borderRadius: "18px",
						display: "block",
						height: height ? `${height}px` : "auto",
						objectFit: "cover",
						width: "100%",
					}}
					width="100%"
				/>
			</Link>
		</Block>
	);
}

function sourceLine(story: DigestStory): string {
	return story.category
		? `${story.sourceName}  ·  ${story.category}`
		: story.sourceName;
}

/** The story of the issue: big picture, serif headline, why it matters. */
export function LeadStory({
	kicker,
	story,
}: {
	kicker: string;
	story: DigestStory;
}) {
	return (
		<Band top={44}>
			<Text className="un-muted" style={label}>
				{kicker}
			</Text>
			{story.image ? (
				<div style={{ marginTop: "14px" }}>
					<Framed alt="" href={story.url} src={story.image} />
				</div>
			) : null}
			<Link href={story.url}>
				<Text
					className="un-ink un-lead-title"
					style={{
						color: COLOR.ink,
						fontFamily: FONT.serif,
						fontSize: "40px",
						fontWeight: 400,
						letterSpacing: "-0.01em",
						lineHeight: 1.06,
						margin: "22px 0 0",
					}}
				>
					{story.title}
				</Text>
			</Link>
			<Text
				className="un-muted"
				style={{
					color: COLOR.muted,
					fontFamily: FONT.sans,
					fontSize: "16px",
					lineHeight: "26px",
					margin: "14px 0 0",
				}}
			>
				{story.summary}
			</Text>
			{story.whyItMatters ? (
				<div style={{ marginTop: "18px" }}>
					<Block
						className="un-frame"
						style={{
							backgroundColor: COLOR.frame,
							borderRadius: "20px",
							padding: "16px 20px 18px",
						}}
					>
						<Text className="un-muted" style={label}>
							Why it matters
						</Text>
						<Text
							className="un-ink"
							style={{
								color: COLOR.ink,
								fontFamily: FONT.sans,
								fontSize: "15px",
								lineHeight: "24px",
								margin: "4px 0 0",
							}}
						>
							{story.whyItMatters}
						</Text>
					</Block>
				</div>
			) : null}
			<table
				border={0}
				cellPadding={0}
				cellSpacing={0}
				role="presentation"
				style={{ marginTop: "20px" }}
			>
				<tbody>
					<tr>
						<td>
							<Link className="un-btn" href={story.url} style={pill}>
								Read the story
							</Link>
						</td>
						<td style={{ paddingLeft: "14px" }}>
							<Text
								className="un-faint"
								style={{ ...label, color: COLOR.faint }}
							>
								{sourceLine(story)}
							</Text>
						</td>
					</tr>
				</tbody>
			</table>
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
		<Band top={56}>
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
									fontSize: "32px",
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

function StoryRow({ index, story }: { index: number; story: DigestStory }) {
	return (
		<table
			border={0}
			cellPadding={0}
			cellSpacing={0}
			role="presentation"
			style={{ marginTop: "26px" }}
			width="100%"
		>
			<tbody>
				<tr>
					<td
						className="un-faint un-num"
						style={{
							color: COLOR.faint,
							fontFamily: FONT.serif,
							fontSize: "30px",
							lineHeight: "30px",
							verticalAlign: "top",
							width: "42px",
						}}
					>
						{index}
					</td>
					<td style={{ verticalAlign: "top" }}>
						<Link href={story.url}>
							<Text
								className="un-ink un-story-title"
								style={{
									color: COLOR.ink,
									fontFamily: FONT.serif,
									fontSize: "25px",
									fontWeight: 400,
									lineHeight: 1.14,
									margin: 0,
								}}
							>
								{story.title}
							</Text>
						</Link>
						<Text
							className="un-muted"
							style={{
								color: COLOR.muted,
								fontFamily: FONT.sans,
								fontSize: "15px",
								lineHeight: "23px",
								margin: "8px 0 0",
							}}
						>
							{story.summary}
						</Text>
						<Text
							className="un-faint"
							style={{ ...label, color: COLOR.faint, margin: "8px 0 0" }}
						>
							{sourceLine(story)}
						</Text>
					</td>
					{story.image ? (
						<td
							className="un-thumb-cell"
							style={{
								paddingLeft: "18px",
								verticalAlign: "top",
								width: "124px",
							}}
						>
							<div
								className="un-frame"
								style={{
									backgroundColor: COLOR.frame,
									borderRadius: "20px",
									padding: "5px",
								}}
							>
								<Link href={story.url}>
									<Img
										alt=""
										className="un-thumb"
										height={86}
										src={story.image}
										style={{
											borderRadius: "15px",
											display: "block",
											height: "86px",
											objectFit: "cover",
											width: "114px",
										}}
										width={114}
									/>
								</Link>
							</div>
						</td>
					) : null}
				</tr>
			</tbody>
		</table>
	);
}

/** The numbered stories. `startAt` is 2 when a lead story came first. */
export function StoryList({
	startAt = 1,
	stories,
}: {
	startAt?: number;
	stories: DigestStory[];
}) {
	return (
		<Band>
			{stories.map((story, offset) => (
				<StoryRow index={startAt + offset} key={story.url} story={story} />
			))}
		</Band>
	);
}

function ToolCard({ tool }: { tool: DigestTool }) {
	return (
		<td
			className="un-frame un-card"
			style={{
				backgroundColor: COLOR.frame,
				borderRadius: "24px",
				padding: "8px",
				verticalAlign: "top",
			}}
		>
			{tool.image ? (
				<Link href={tool.url}>
					<Img
						alt=""
						src={tool.image}
						style={{
							borderRadius: "16px",
							display: "block",
							height: "150px",
							objectFit: "cover",
							width: "100%",
						}}
						width="100%"
					/>
				</Link>
			) : null}
			<div style={{ padding: "14px 10px 12px" }}>
				<Text className="un-faint" style={{ ...label, color: COLOR.faint }}>
					{tool.note ? `${tool.kindLabel}  ·  ${tool.note}` : tool.kindLabel}
				</Text>
				<Link href={tool.url}>
					<Text
						className="un-ink"
						style={{
							color: COLOR.ink,
							fontFamily: FONT.sans,
							fontSize: "17px",
							fontWeight: 600,
							letterSpacing: "-0.01em",
							lineHeight: "22px",
							margin: "4px 0 0",
						}}
					>
						{tool.name}
					</Text>
				</Link>
				<Text
					className="un-muted"
					style={{
						color: COLOR.muted,
						fontFamily: FONT.sans,
						fontSize: "14px",
						lineHeight: "21px",
						margin: "4px 0 0",
					}}
				>
					{tool.tagline}
				</Text>
			</div>
		</td>
	);
}

function pairs(tools: DigestTool[]): DigestTool[][] {
	const rows: DigestTool[][] = [];
	for (let start = 0; start < tools.length; start += CARDS_PER_ROW) {
		rows.push(tools.slice(start, start + CARDS_PER_ROW));
	}
	return rows;
}

/** Tools as picture cards, two to a row, one to a row on a phone. */
export function ToolGrid({ tools }: { tools: DigestTool[] }) {
	return (
		<Band top={8}>
			{pairs(tools).map((row) => (
				<table
					border={0}
					cellPadding={0}
					cellSpacing={0}
					className="un-cards"
					key={row[0]?.url}
					role="presentation"
					style={{
						borderCollapse: "separate",
						marginTop: "12px",
						tableLayout: "fixed",
					}}
					width="100%"
				>
					<tbody>
						<tr>
							{row[0] ? <ToolCard tool={row[0]} /> : null}
							<td className="un-gap" style={{ width: "12px" }} />
							{row[1] ? <ToolCard tool={row[1]} /> : <td className="un-gap" />}
						</tr>
					</tbody>
				</table>
			))}
		</Band>
	);
}

function ToolLine({ tool }: { tool: DigestTool }) {
	return (
		<table
			border={0}
			cellPadding={0}
			cellSpacing={0}
			role="presentation"
			style={{ marginTop: "8px" }}
			width="100%"
		>
			<tbody>
				<tr>
					{tool.image ? (
						<td style={{ verticalAlign: "top", width: "92px" }}>
							<Link href={tool.url}>
								<Img
									alt=""
									height={58}
									src={tool.image}
									style={{
										borderRadius: "12px",
										display: "block",
										height: "58px",
										objectFit: "cover",
										width: "78px",
									}}
									width={78}
								/>
							</Link>
						</td>
					) : null}
					<td style={{ verticalAlign: "top" }}>
						<Link href={tool.url}>
							<Text
								className="un-ink"
								style={{
									color: COLOR.ink,
									fontFamily: FONT.sans,
									fontSize: "16px",
									fontWeight: 600,
									letterSpacing: "-0.01em",
									lineHeight: "22px",
									margin: 0,
								}}
							>
								{tool.name}
								<span
									className="un-faint"
									style={{
										color: COLOR.faint,
										fontSize: "13px",
										fontWeight: 500,
									}}
								>
									{`${SPACER}${tool.note ?? tool.kindLabel}`}
								</span>
							</Text>
						</Link>
						<Text
							className="un-muted"
							style={{
								color: COLOR.muted,
								fontFamily: FONT.sans,
								fontSize: "14px",
								lineHeight: "21px",
								margin: "2px 0 0",
							}}
						>
							{tool.tagline}
						</Text>
					</td>
				</tr>
			</tbody>
		</table>
	);
}

/** Tools as short lines in one soft block: the daily list and the trending one. */
export function ToolLines({ tools }: { tools: DigestTool[] }) {
	return (
		<Band top={20}>
			<Block
				className="un-frame un-block"
				style={{
					backgroundColor: COLOR.frame,
					borderRadius: "24px",
					padding: "14px 22px 24px",
				}}
			>
				{tools.map((tool) => (
					<div key={tool.url} style={{ paddingTop: "10px" }}>
						<ToolLine tool={tool} />
					</div>
				))}
			</Block>
		</Band>
	);
}

/** The paid slot. It always says that it is paid for. */
export function SponsorBlock({ sponsor }: { sponsor: DigestSponsor }) {
	return (
		<Band top={56}>
			<Block
				className="un-frame un-block"
				style={{
					backgroundColor: COLOR.frame,
					borderRadius: "24px",
					padding: "22px 24px 24px",
				}}
			>
				<Text className="un-faint" style={{ ...label, color: COLOR.faint }}>
					{`Sponsored by ${sponsor.name}`}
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
					{`Visit ${sponsor.name}`}
				</Link>
			</Block>
		</Band>
	);
}

/** The offer of the daily edition, at the end of the free weekly. */
export function UpgradeBlock({ upgrade }: { upgrade: DigestUpgrade }) {
	return (
		<Band top={56}>
			<Block
				className="un-block un-flip"
				style={{
					backgroundColor: COLOR.ink,
					borderRadius: "32px",
					padding: "32px 32px 34px",
				}}
			>
				<Text
					className="un-flip-soft"
					style={{ ...label, color: "rgba(255, 223, 112, 0.72)" }}
				>
					Update Night Daily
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
					Get it every morning.
				</Text>
				<Text
					className="un-flip-soft"
					style={{
						color: "rgba(255, 223, 112, 0.72)",
						fontFamily: FONT.sans,
						fontSize: "15px",
						lineHeight: "24px",
						margin: "12px 0 0",
					}}
				>
					Five stories and the new tools of the day, in two minutes. The weekly
					stays free.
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
									Go daily
								</Link>
							</td>
							{upgrade.priceLabel ? (
								<td style={{ paddingLeft: "14px" }}>
									<Text
										className="un-flip-soft"
										style={{ ...label, color: "rgba(255, 223, 112, 0.72)" }}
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

const footerLink: CSSProperties = {
	color: COLOR.muted,
	fontFamily: FONT.sans,
	fontSize: "13px",
	lineHeight: "20px",
	textDecoration: "underline",
};

/** The end of every issue: why it came, and the way out. */
export function Footer({
	links,
	pixelUrl,
	postalAddress,
	reason,
}: {
	links: DigestLinks;
	pixelUrl?: string;
	postalAddress?: string;
	reason: string;
}) {
	return (
		<Block className="un-pad" style={{ padding: "64px 24px 48px" }}>
			<Img
				alt="Update Night"
				className="un-light-only"
				height={MARK_SIZE}
				src={LOGO.markInk}
				style={{ display: "block" }}
				width={MARK_SIZE}
			/>
			<Img
				alt="Update Night"
				className="un-dark-only"
				height={MARK_SIZE}
				src={LOGO.markWhite}
				style={{ display: "none" }}
				width={MARK_SIZE}
			/>
			<Text
				className="un-muted"
				style={{
					color: COLOR.muted,
					fontFamily: FONT.sans,
					fontSize: "13px",
					lineHeight: "20px",
					margin: "16px 0 0",
				}}
			>
				{reason}
			</Text>
			<Text style={{ margin: "10px 0 0" }}>
				<Link className="un-muted" href={links.webUrl} style={footerLink}>
					Read on the web
				</Link>
				<span>{SPACER}</span>
				<Link
					className="un-muted"
					href={links.preferencesUrl}
					style={footerLink}
				>
					Change what you get
				</Link>
				<span>{SPACER}</span>
				<Link
					className="un-muted"
					href={links.unsubscribeUrl}
					style={footerLink}
				>
					Unsubscribe
				</Link>
			</Text>
			{postalAddress ? (
				<Text
					className="un-faint"
					style={{
						color: COLOR.faint,
						fontFamily: FONT.sans,
						fontSize: "12px",
						lineHeight: "18px",
						margin: "14px 0 0",
					}}
				>
					{postalAddress}
				</Text>
			) : null}
			{pixelUrl ? (
				<Img
					alt=""
					height={1}
					src={pixelUrl}
					style={{ display: "block" }}
					width={1}
				/>
			) : null}
		</Block>
	);
}
