import {
	ActionButton,
	EmailLayout,
	Note,
	Paragraph,
} from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { renderEmail } from "../render.ts";
import { siteLink } from "../site-link.ts";

export interface FollowEmailProps {
	/** The follower's handle: their profile is /people/<handle>. */
	followerHandle: string;
	/** The follower's headline from their profile, when they wrote one. */
	followerHeadline?: string;
	followerName: string;
	locale?: Locale;
	/** The settings page where these mails are turned off. Left out, no link. */
	manageUrl?: string;
	siteUrl: string;
}

/**
 * Someone followed the reader. The names and the headline come from other
 * people, so they are only ever text, and the one link is built from the
 * handle with the site address.
 */
export function FollowEmail({
	followerHandle,
	followerHeadline,
	followerName,
	locale,
	manageUrl,
	siteUrl,
}: FollowEmailProps) {
	const copy = copyFor(locale).follow;
	const profile = siteLink(
		siteUrl,
		`/people/${encodeURIComponent(followerHandle)}`
	);
	return (
		<EmailLayout
			heading={copy.heading(followerName)}
			links={manageUrl ? [{ href: manageUrl, label: copy.turnOff }] : []}
			locale={locale}
			preview={copy.preview(followerName)}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{copy.body(followerName)}</Paragraph>
			{followerHeadline ? <Note>{followerHeadline}</Note> : null}
			<ActionButton href={profile}>{copy.button}</ActionButton>
		</EmailLayout>
	);
}

export function renderFollow(props: FollowEmailProps) {
	return renderEmail(
		copyFor(props.locale).follow.subject(props.followerName),
		<FollowEmail {...props} />
	);
}
