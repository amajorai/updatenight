import {
	ActionButton,
	EmailLayout,
	LinkFallback,
	Note,
	Paragraph,
} from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { mailName } from "../mail-name.ts";
import { renderEmail } from "../render.ts";

export interface OrganizationInvitationEmailProps {
	inviterName: string;
	locale?: Locale;
	organizationName: string;
	role: string;
	siteUrl: string;
	url: string;
}

/**
 * An invitation to an organization. The names come from other people, so
 * they are only ever text: React escapes them, and none goes into a link.
 */
export function OrganizationInvitationEmail({
	inviterName,
	locale,
	organizationName,
	role,
	siteUrl,
	url,
}: OrganizationInvitationEmailProps) {
	const all = copyFor(locale);
	const copy = all.invitation;
	return (
		<EmailLayout
			heading={copy.heading(organizationName)}
			locale={locale}
			preview={copy.preview(inviterName, organizationName)}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{copy.body(inviterName, organizationName, role)}</Paragraph>
			<Paragraph>{copy.signIn}</Paragraph>
			<ActionButton href={url}>{copy.button}</ActionButton>
			<LinkFallback href={url} label={all.common.pasteLink} />
			<Note>{copy.ignore}</Note>
		</EmailLayout>
	);
}

export function renderOrganizationInvitation(
	props: OrganizationInvitationEmailProps
) {
	const inviterName = mailName(props.inviterName) ?? "Someone";
	const organizationName = mailName(props.organizationName) ?? "a publisher";
	return renderEmail(
		copyFor(props.locale).invitation.subject(inviterName, organizationName),
		<OrganizationInvitationEmail
			{...props}
			inviterName={inviterName}
			organizationName={organizationName}
		/>
	);
}
