/**
 * The plain text version of an issue, from the same props as the HTML, so
 * it holds the same picks and every link of the HTML. Mail programs show
 * it when they do not show HTML, and spam filters read it.
 */
import {
	DIGEST_COPY,
	sponsoredBy,
	visitSponsor,
} from "@updatenight/email/templates/newsletter/render";
import type { DigestProps } from "./template-props.ts";

type Props = DigestProps["props"];
type Story = Props["stories"][number];
type Tool = Props["tools"][number];

const RULE = "----------------------------------------";

function heading(
	title: string,
	link?: { href: string; label: string }
): string[] {
	const lines = ["", title.toUpperCase()];
	if (link) {
		lines.push(`${link.label}: ${link.href}`);
	}
	return lines;
}

function storyLines(story: Story, number: number): string[] {
	return [
		"",
		...[
			`${number}. ${story.title}`,
			story.summary,
			story.sourceName,
			story.url,
		].filter(Boolean),
	];
}

function toolLines(tool: Tool): string[] {
	const facts = [tool.kindLabel, tool.note].filter(Boolean).join(", ");
	return [
		"",
		...[`${tool.name} (${facts})`, tool.tagline, tool.url].filter(Boolean),
	];
}

function siteLink(href: string | undefined, label: string) {
	return href ? { href, label } : undefined;
}

function leadLines(digest: DigestProps): string[] {
	if (digest.kind !== "weekly" || !digest.props.lead) {
		return [];
	}
	const { lead } = digest.props;
	return [
		...heading(DIGEST_COPY.leadKicker),
		...[
			lead.title,
			lead.summary,
			lead.sourceName,
			`${DIGEST_COPY.readStory}: ${lead.url}`,
		].filter(Boolean),
	];
}

function copyOf(digest: DigestProps) {
	switch (digest.kind) {
		case "weekly":
			return DIGEST_COPY.weekly;
		case "daily":
			return DIGEST_COPY.daily;
		default:
			return DIGEST_COPY.forYou;
	}
}

function storiesTitle(digest: DigestProps): string {
	if (digest.kind !== "weekly") {
		return copyOf(digest).storiesTitle;
	}
	return digest.props.lead
		? DIGEST_COPY.weekly.alsoTitle
		: DIGEST_COPY.weekly.storiesTitle;
}

function upgradeLines(digest: DigestProps): string[] {
	if (digest.kind !== "weekly" || !digest.props.upgrade) {
		return [];
	}
	const { upgrade } = DIGEST_COPY;
	return [
		...heading(upgrade.kicker),
		`${upgrade.title} ${upgrade.body}`,
		`${upgrade.button}: ${digest.props.upgrade.url}`,
	];
}

export function digestText(digest: DigestProps): string {
	const { props } = digest;
	const copy = copyOf(digest);
	const meta =
		digest.kind === "weekly" ? digest.props.rangeLabel : digest.props.dateLabel;
	const lines: string[] = [
		`Update Night ${copy.edition}, ${meta}`,
		"",
		props.headline,
	];
	if (props.preview) {
		lines.push(props.preview);
	}
	lines.push(...leadLines(digest));
	const startAt = digest.kind === "weekly" && digest.props.lead ? 2 : 1;
	if (props.stories.length > 0) {
		lines.push(
			...heading(
				storiesTitle(digest),
				siteLink(props.links.newsUrl, DIGEST_COPY.allNews)
			)
		);
		for (const [index, story] of props.stories.entries()) {
			lines.push(...storyLines(story, startAt + index));
		}
	}
	if (props.sponsor) {
		lines.push(
			...heading(sponsoredBy(props.sponsor.name)),
			props.sponsor.line,
			`${visitSponsor(props.sponsor.name)}: ${props.sponsor.url}`
		);
	}
	if (props.tools.length > 0) {
		lines.push(
			...heading(
				copy.toolsTitle,
				siteLink(props.links.directoryUrl, DIGEST_COPY.directory)
			)
		);
		for (const tool of props.tools) {
			lines.push(...toolLines(tool));
		}
	}
	if (props.trending && props.trending.length > 0) {
		lines.push(...heading(DIGEST_COPY.trendingTitle));
		for (const tool of props.trending) {
			lines.push(...toolLines(tool));
		}
	}
	lines.push(...upgradeLines(digest));
	const { footer } = DIGEST_COPY;
	lines.push(
		"",
		RULE,
		copy.reason,
		...(props.links.webUrl ? [`${footer.web}: ${props.links.webUrl}`] : []),
		`${footer.preferences}: ${props.links.preferencesUrl}`,
		`${footer.unsubscribe}: ${props.links.unsubscribeUrl}`
	);
	if (props.postalAddress) {
		lines.push(props.postalAddress);
	}
	return `${lines.join("\n")}\n`;
}
