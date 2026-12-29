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
	/**
	 * The follower's handle: their profile is /people/<handle>. Null when they
	 * have no public profile; the button then opens the reader's followers.
	 */
	followerHandle: string | null;
	/** The follower's headline from their profile, when they wrote one. */
	followerHeadline?: string;
	followerName: string;
	locale?: Locale;
	/** The page that turns these mails off. Left out, no link. */
	manageUrl?: string;
	/** The handle of the reader, who is the one followed. */
	ownHandle: string;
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
	ownHandle,
	siteUrl,
}: FollowEmailProps) {
	const copy = copyFor(locale).follow;
	const target = siteLink(
		siteUrl,
		followerHandle
			? `/people/${encodeURIComponent(followerHandle)}`
			: `/people/${encodeURIComponent(ownHandle)}/followers`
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
			<ActionButton href={target}>
				{followerHandle ? copy.button : copy.followersButton}
			</ActionButton>
		</EmailLayout>
	);
}

export function renderFollow(props: FollowEmailProps) {
	return renderEmail(
		copyFor(props.locale).follow.subject(props.followerName),
		<FollowEmail {...props} />
	);
}
