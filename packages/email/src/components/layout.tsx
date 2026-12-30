import {
	Body,
	Button,
	Column,
	Container,
	Head,
	Heading,
	Hr,
	Html,
	Img,
	Link,
	Preview,
	Row,
	Section,
	Text,
} from "@react-email/components";
import type { CSSProperties, ReactNode } from "react";
import { copyFor, type Locale } from "../copy.ts";
import { siteLink } from "../site-link.ts";
import {
	BRAND_NAME,
	COMPANY_LINE,
	EMAIL_CSS,
	FONT_CSS_URL,
	light,
	logoUrl,
	MONO,
	SANS,
	SERIF,
	size,
} from "../theme.ts";

/** Class of the parts left out of the plain text version: the logo link and the link fallback. */
export const SKIP_IN_TEXT_CLASS = "un-skip-text";

/** A link in the footer, such as "Unsubscribe". */
export interface FooterLink {
	href: string;
	label: string;
}

export interface FooterProps {
	/** Links in one row: the web copy, settings, the way out. Left out, no row. */
	links?: FooterLink[];
	/** Words before the links, such as "Don't want these?". */
	linksLead?: string;
	/** A 1 by 1 picture that counts opens. Left out, nothing is counted. */
	pixelUrl?: string;
	/** Who sends this and where. Left out, the company line. */
	postalAddress?: string;
	/** One short line: why this address got this mail. */
	reason: string;
	/** Say that a reply reaches us. Off for mail whose replies nobody reads. */
	replyLine?: boolean;
}

export interface BaseLayoutProps {
	children: ReactNode;
	footer: FooterProps;
	/**
	 * Link the mark to the home page. Off for the newsletter, where every
	 * link is a counted one and is also in the plain text.
	 */
	homeLink?: boolean;
	locale?: Locale;
	/** The inbox preview line. */
	preview: string;
	/** The site address, without a trailing slash (serverSiteUrl). */
	siteUrl: string;
}

/**
 * The frame of every Update Night mail, transactional or newsletter: one
 * fluid column up to 600px on a white page, the mark and the name at the
 * top, the body, then a footer that says why this mail came, gives the way
 * out where there is one, and who sends it.
 */
export function BaseLayout({
	children,
	footer,
	homeLink = true,
	locale = "en",
	preview,
	siteUrl,
}: BaseLayoutProps) {
	const mark = (
		<Img
			alt=""
			height={size.logo}
			src={logoUrl(siteUrl)}
			style={styles.logo}
			width={size.logo}
		/>
	);
	return (
		<Html dir="ltr" lang={locale}>
			<Head>
				<meta content="width=device-width, initial-scale=1" name="viewport" />
				<meta content="light dark" name="color-scheme" />
				<meta content="light dark" name="supported-color-schemes" />
				<link href={FONT_CSS_URL} rel="stylesheet" />
				<style>{EMAIL_CSS}</style>
			</Head>
			<Preview>{preview}</Preview>
			<Body className="un-body" style={styles.body}>
				<Container className="un-page" style={styles.page}>
					<Section className="un-pad" style={styles.header}>
						<Row>
							<Column style={{ width: `${size.logo + 12}px` }}>
								{homeLink ? (
									<Link
										aria-label={BRAND_NAME}
										className={SKIP_IN_TEXT_CLASS}
										href={siteLink(siteUrl)}
									>
										{mark}
									</Link>
								) : (
									mark
								)}
							</Column>
							<Column>
								<Text className="un-name" style={styles.name}>
									{BRAND_NAME}
								</Text>
							</Column>
						</Row>
					</Section>
					{children}
					<Footer {...footer} locale={locale} />
				</Container>
			</Body>
		</Html>
	);
}

/** The end of every mail: why it came, the links, a reply line and the sender. */
export function Footer({
	links,
	linksLead,
	locale,
	pixelUrl,
	postalAddress = COMPANY_LINE,
	reason,
	replyLine = true,
}: FooterProps & { locale?: Locale }) {
	const copy = copyFor(locale).layout;
	return (
		<Section className="un-pad" style={styles.footer}>
			<Hr className="un-rule" style={styles.footRule} />
			<Text className="un-foot" style={styles.footText}>
				{reason}
				{replyLine ? ` ${copy.reply}` : ""}
			</Text>
			{links && links.length > 0 ? (
				<Text className="un-foot" style={styles.footText}>
					{linksLead ? `${linksLead} ` : null}
					{links.map((link, index) => (
						<span key={link.href}>
							{index > 0 ? <span>{SPACER}</span> : null}
							<Link
								className="un-foot"
								href={link.href}
								style={styles.footLink}
							>
								{link.label}
							</Link>
						</span>
					))}
				</Text>
			) : null}
			<Text className="un-faint" style={styles.footFaint}>
				{copy.tagline}
				<br />
				{postalAddress}
			</Text>
			{pixelUrl ? (
				<Img
					alt=""
					height={1}
					src={pixelUrl}
					style={{ display: "block" }}
					width={1}
				/>
			) : null}
		</Section>
	);
}

/** Spaces a mail app keeps between footer links: plain ones fold into one. */
export const SPACER = String.fromCharCode(160).repeat(3);

/** A part of the body with the side space of the mail. */
export function Content({
	children,
	top = 0,
}: {
	children: ReactNode;
	top?: number;
}) {
	return (
		<Section className="un-pad" style={{ ...styles.content, paddingTop: top }}>
			{children}
		</Section>
	);
}

export interface EmailLayoutProps {
	children: ReactNode;
	/** The big serif line at the top. */
	heading: string;
	/** Footer links, such as a way to turn a kind of mail off. */
	links?: FooterLink[];
	locale?: Locale;
	/** The inbox preview line. */
	preview: string;
	/** One short line in the footer: why this address got this mail. */
	reason: string;
	/** The site address, without a trailing slash (serverSiteUrl). */
	siteUrl: string;
}

/** A mail about one thing: the frame, a serif headline and the body. */
export function EmailLayout({
	children,
	heading,
	links,
	locale = "en",
	preview,
	reason,
	siteUrl,
}: EmailLayoutProps) {
	return (
		<BaseLayout
			footer={{ links, reason }}
			locale={locale}
			preview={preview}
			siteUrl={siteUrl}
		>
			<Content>
				<Heading as="h1" className="un-h1" style={styles.h1}>
					{heading}
				</Heading>
				{children}
			</Content>
		</BaseLayout>
	);
}

/** A body paragraph. */
export function Paragraph({ children }: { children: ReactNode }) {
	return (
		<Text className="un-text" style={styles.text}>
			{children}
		</Text>
	);
}

/** A quiet line: what a link does, how long it lasts, what to do if it was not you. */
export function Note({ children }: { children: ReactNode }) {
	return (
		<Text className="un-muted" style={styles.note}>
			{children}
		</Text>
	);
}

/** Bold words inside a paragraph. */
export function Strong({ children }: { children: ReactNode }) {
	return (
		<strong className="un-strong" style={{ color: light.heading }}>
			{children}
		</strong>
	);
}

/** The one action of a mail: a yellow pill with ink words. */
export function ActionButton({
	children,
	href,
}: {
	children: ReactNode;
	href: string;
}) {
	return (
		<Section style={styles.buttonRow}>
			<Button className="un-button" href={href} style={styles.button}>
				{children}
			</Button>
		</Section>
	);
}

/** The action's link written out, for when a button does not open. */
export function LinkFallback({ href, label }: { href: string; label: string }) {
	return (
		<>
			<Text
				className={`un-muted ${SKIP_IN_TEXT_CLASS}`}
				style={{ ...styles.note, marginBottom: 6 }}
			>
				{label}
			</Text>
			<Section className={`un-box ${SKIP_IN_TEXT_CLASS}`} style={styles.box}>
				<Link className="un-link" href={href} style={styles.boxLink}>
					{href}
				</Link>
			</Section>
		</>
	);
}

/** Words someone else wrote, such as a reply, in a soft box. */
export function Quote({ children }: { children: ReactNode }) {
	return (
		<Section className="un-box" style={styles.quote}>
			<Text className="un-text" style={{ ...styles.text, margin: 0 }}>
				{children}
			</Text>
		</Section>
	);
}

/** A small label over a list. */
export function Eyebrow({ children }: { children: ReactNode }) {
	return (
		<Text className="un-muted" style={styles.eyebrow}>
			{children}
		</Text>
	);
}

/** A thin line between parts of the body. */
export function Rule() {
	return <Hr className="un-rule" style={styles.rule} />;
}

const styles = {
	body: {
		backgroundColor: light.page,
		margin: 0,
		padding: 0,
		fontFamily: SANS,
		WebkitFontSmoothing: "antialiased",
	},
	page: {
		width: "100%",
		maxWidth: `${size.width}px`,
		margin: "0 auto",
		padding: 0,
	},
	header: {
		padding: `32px ${size.gutter}px 0`,
	},
	content: {
		padding: `0 ${size.gutter}px`,
	},
	logo: {
		display: "block",
		borderRadius: "8px",
	},
	name: {
		margin: 0,
		fontFamily: SERIF,
		fontSize: "21px",
		lineHeight: `${size.logo}px`,
		color: light.heading,
	},
	h1: {
		margin: "36px 0 16px",
		fontFamily: SERIF,
		fontWeight: 400,
		fontSize: "36px",
		lineHeight: "1.1",
		letterSpacing: "-0.01em",
		color: light.heading,
		wordBreak: "break-word",
	},
	// A long address in what somebody wrote never makes a mail wider than a phone.
	text: {
		margin: "0 0 16px",
		fontFamily: SANS,
		fontSize: "16px",
		lineHeight: "26px",
		color: light.text,
		wordBreak: "break-word",
	},
	note: {
		margin: "0 0 10px",
		fontFamily: SANS,
		fontSize: "14px",
		lineHeight: "21px",
		color: light.muted,
		wordBreak: "break-word",
	},
	buttonRow: {
		margin: "24px 0 28px",
	},
	button: {
		backgroundColor: light.yellow,
		color: light.ink,
		borderRadius: "999px",
		padding: "14px 28px",
		fontFamily: SANS,
		fontSize: "16px",
		fontWeight: 600,
		lineHeight: "20px",
		textDecoration: "none",
	},
	box: {
		backgroundColor: light.surface,
		border: `1px solid ${light.border}`,
		borderRadius: "12px",
		padding: "12px 14px",
		margin: "0 0 18px",
	},
	boxLink: {
		fontFamily: MONO,
		fontSize: "12px",
		lineHeight: "18px",
		color: light.ink,
		wordBreak: "break-all",
		textDecoration: "none",
	},
	quote: {
		backgroundColor: light.surface,
		border: `1px solid ${light.border}`,
		borderRadius: "16px",
		padding: "16px 18px",
		margin: "4px 0 8px",
	},
	eyebrow: {
		margin: "28px 0 0",
		fontFamily: SANS,
		fontSize: "13px",
		fontWeight: 600,
		lineHeight: "18px",
		color: light.muted,
	},
	rule: {
		borderColor: light.border,
		margin: "24px 0 18px",
	},
	footer: {
		padding: `40px ${size.gutter}px 40px`,
	},
	footRule: {
		borderColor: light.border,
		margin: "0 0 20px",
	},
	footText: {
		margin: "0 0 8px",
		fontFamily: SANS,
		fontSize: "13px",
		lineHeight: "20px",
		color: light.muted,
	},
	footFaint: {
		margin: "12px 0 0",
		fontFamily: SANS,
		fontSize: "12px",
		lineHeight: "18px",
		color: light.faint,
	},
	footLink: {
		color: light.muted,
		textDecoration: "underline",
	},
} satisfies Record<string, CSSProperties>;
