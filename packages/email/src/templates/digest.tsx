import type { Entry } from "@updatenight/types";
import { entryPagePath } from "@updatenight/types/entry-path";
import { Card } from "../components/cards.tsx";
import { ActionButton, EmailLayout, Paragraph } from "../components/layout.tsx";
import { copyFor, type Locale } from "../copy.ts";
import { mailName } from "../mail-name.ts";
import { renderEmail } from "../render.ts";
import { siteLink } from "../site-link.ts";

export type DigestItem = Pick<
	Entry,
	| "name"
	| "tagline"
	| "kind"
	| "slug"
	| "homepageUrl"
	| "componentLibrarySlug"
	| "componentSlug"
>;

export interface DigestEmailProps {
	items: DigestItem[];
	locale?: Locale;
	name?: string;
	/** The site address, from the sender (serverSiteUrl). */
	siteUrl: string;
}

/** The newest picks, each linked to its page on the site when it has one. */
export function DigestEmail({
	items,
	locale,
	name,
	siteUrl,
}: DigestEmailProps) {
	const copy = copyFor(locale).digest;
	return (
		<EmailLayout
			heading={copy.heading}
			locale={locale}
			preview={copy.preview(items.length)}
			reason={copy.reason}
			siteUrl={siteUrl}
		>
			<Paragraph>{copy.intro(mailName(name))}</Paragraph>
			{items.map((item, index) => {
				const path = entryPagePath(item);
				return (
					<Card
						body={item.tagline}
						first={index === 0}
						href={path ? siteLink(siteUrl, path) : undefined}
						key={`${item.kind}:${item.componentLibrarySlug ?? ""}:${item.slug}`}
						label={copy.kind[item.kind] ?? item.kind}
						title={item.name}
						variant="item"
					/>
				);
			})}
			<ActionButton href={siteLink(siteUrl, "/tools")}>
				{copy.button}
			</ActionButton>
		</EmailLayout>
	);
}

export function renderDigest(props: DigestEmailProps) {
	return renderEmail(
		copyFor(props.locale).digest.subject,
		<DigestEmail {...props} />
	);
}
