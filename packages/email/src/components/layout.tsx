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
	FONT_CSS_URL,
	light,
	logoUrl,
	MONO,
	RESPONSIVE_CSS,
	SANS,
	SERIF,
	size,
} from "../theme.ts";

/** Class of the parts left out of the plain text version: the logo link and the link fallback. */
export const SKIP_IN_TEXT_CLASS = "un-skip-text";

export interface EmailLayoutProps {
	children: ReactNode;
	/** The big serif line at the top of the card. */
	heading: string;
	locale?: Locale;
	/** The inbox preview line. */
	preview: string;
	/** One short line in the footer: why this address got this mail. */
	reason: string;
	/** The site address, without a trailing slash (serverSiteUrl). */
	siteUrl: string;
}

/**
 * The one shell of every Update Night mail: a white card on warm paper (ink
 * card on black in dark mode), the mark and the name in the serif, a serif
 * headline, the body, then a quiet footer that says who we are, why this
 * mail came, and that a reply reaches us.
 */
export function EmailLayout({
	children,
	heading,
	locale = "en",
	preview,
	reason,
	siteUrl,
}: EmailLayoutProps) {
	const copy = copyFor(locale).layout;
	const home = siteLink(siteUrl);
	return (
		<Html dir="ltr" lang={locale}>
			<Head>
				<meta content="light dark" name="color-scheme" />
				<meta content="light dark" name="supported-color-schemes" />
				<link href={FONT_CSS_URL} rel="stylesheet" />
				<style>{RESPONSIVE_CSS}</style>
			</Head>
			<Preview>{preview}</Preview>
			<Body className="un-body" style={styles.body}>
				<Container className="un-page" style={styles.page}>
					<Section className="un-card" style={styles.card}>
						<Row>
							<Column style={{ width: `${size.logo + 12}px` }}>
								<Link className={SKIP_IN_TEXT_CLASS} href={home}>
									<Img
										alt=""
										height={size.logo}
										src={logoUrl(siteUrl)}
										style={styles.logo}
										width={size.logo}
									/>
								</Link>
							</Column>
							<Column>
								<Text className="un-name" style={styles.name}>
									{BRAND_NAME}
								</Text>
							</Column>
						</Row>
						<Heading as="h1" className="un-h1" style={styles.h1}>
							{heading}
						</Heading>
						{children}
					</Section>
					<Section style={styles.footer}>
						<Text className="un-foot" style={styles.footText}>
							<Link href={home} style={styles.footLink}>
								{BRAND_NAME}
							</Link>
							, {copy.tagline}
						</Text>
						<Text className="un-foot" style={styles.footText}>
							{reason} {copy.reply}
						</Text>
					</Section>
				</Container>
			</Body>
		</Html>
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

/** A small label over a list. */
export function Eyebrow({ children }: { children: ReactNode }) {
	return (
		<Text className="un-muted" style={styles.eyebrow}>
			{children}
		</Text>
	);
}

/** One row of a list: a bold name (linked when it has a page) and a line under it. */
export function ListItem({
	body,
	href,
	label,
	title,
}: {
	body?: string;
	href?: string;
	/** A small word after the name, such as the kind of an entry. */
	label?: string;
	title: string;
}) {
	return (
		<Section className="un-rule" style={styles.item}>
			<Text style={styles.itemTitle}>
				{href ? (
					<Link className="un-strong" href={href} style={styles.itemLink}>
						{title}
					</Link>
				) : (
					<span className="un-strong" style={{ color: light.heading }}>
						{title}
					</span>
				)}
				{label ? (
					<span className="un-muted" style={styles.itemLabel}>
						{"  "}
						{label}
					</span>
				) : null}
			</Text>
			{body ? (
				<Text className="un-text" style={styles.itemBody}>
					{body}
				</Text>
			) : null}
		</Section>
	);
}

/** A thin line between parts of the card. */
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
		padding: "32px 12px",
	},
	card: {
		backgroundColor: light.card,
		border: `1px solid ${light.border}`,
		borderRadius: size.radius,
		padding: "36px 40px 32px",
	},
	logo: {
		display: "block",
		borderRadius: "9px",
	},
	name: {
		margin: 0,
		fontFamily: SERIF,
		fontSize: "21px",
		lineHeight: "36px",
		color: light.heading,
	},
	h1: {
		margin: "28px 0 14px",
		fontFamily: SERIF,
		fontWeight: 400,
		fontSize: "36px",
		lineHeight: "1.12",
		letterSpacing: "-0.01em",
		color: light.heading,
	},
	text: {
		margin: "0 0 14px",
		fontFamily: SANS,
		fontSize: "15px",
		lineHeight: "24px",
		color: light.text,
	},
	note: {
		margin: "0 0 10px",
		fontFamily: SANS,
		fontSize: "13px",
		lineHeight: "20px",
		color: light.muted,
	},
	buttonRow: {
		margin: "22px 0 24px",
	},
	button: {
		backgroundColor: light.yellow,
		color: light.ink,
		borderRadius: "999px",
		padding: "13px 26px",
		fontFamily: SANS,
		fontSize: "15px",
		fontWeight: 600,
		lineHeight: "20px",
		textDecoration: "none",
	},
	box: {
		backgroundColor: light.surface,
		border: `1px solid ${light.border}`,
		borderRadius: "12px",
		padding: "12px 14px",
		margin: "0 0 16px",
	},
	boxLink: {
		fontFamily: MONO,
		fontSize: "12px",
		lineHeight: "18px",
		color: light.ink,
		wordBreak: "break-all",
		textDecoration: "none",
	},
	eyebrow: {
		margin: "22px 0 4px",
		fontFamily: SANS,
		fontSize: "12px",
		fontWeight: 600,
		letterSpacing: "0.08em",
		textTransform: "uppercase",
		color: light.muted,
	},
	item: {
		borderTop: `1px solid ${light.border}`,
		padding: "12px 0 2px",
	},
	itemTitle: {
		margin: "0 0 2px",
		fontFamily: SANS,
		fontSize: "15px",
		fontWeight: 600,
		lineHeight: "22px",
	},
	itemLink: {
		color: light.heading,
		textDecoration: "underline",
		textDecorationColor: light.yellow,
		textUnderlineOffset: "3px",
	},
	itemLabel: {
		fontSize: "12px",
		fontWeight: 400,
		color: light.muted,
	},
	itemBody: {
		margin: "0 0 10px",
		fontFamily: SANS,
		fontSize: "14px",
		lineHeight: "21px",
		color: light.text,
	},
	rule: {
		borderColor: light.border,
		margin: "24px 0 18px",
	},
	footer: {
		padding: "18px 28px 8px",
	},
	footText: {
		margin: "0 0 6px",
		fontFamily: SANS,
		fontSize: "12px",
		lineHeight: "18px",
		color: light.muted,
		textAlign: "center",
	},
	footLink: {
		color: light.muted,
		textDecoration: "underline",
	},
} satisfies Record<string, CSSProperties>;
