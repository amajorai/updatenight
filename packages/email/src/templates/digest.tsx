import {
	Body,
	Container,
	Head,
	Html,
	Link,
	Preview,
	Section,
	Text,
} from "@react-email/components";
import type { Entry } from "@updatenight/types";
import { entryPagePath } from "@updatenight/types/entry-path";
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

interface DigestEmailProps {
	items: DigestItem[];
	/** The site address, from the sender (serverSiteUrl). */
	siteUrl: string;
	user: { name?: string; email: string };
}

const ITEM_NAME_STYLE = { color: "#fff", fontWeight: "600", fontSize: "14px" };

/** The item's name, linked to its page on the site when it has one. */
function ItemName({ item, siteUrl }: { item: DigestItem; siteUrl: string }) {
	const path = entryPagePath(item);
	if (!path) {
		return <Text style={{ ...ITEM_NAME_STYLE, margin: 0 }}>{item.name}</Text>;
	}
	return (
		<Link href={siteLink(siteUrl, path)} style={ITEM_NAME_STYLE}>
			{item.name}
		</Link>
	);
}

export function DigestEmail({ user, items, siteUrl }: DigestEmailProps) {
	return (
		<Html>
			<Head />
			<Preview>Your Update Night digest</Preview>
			<Body
				style={{
					backgroundColor: "#0a0a0a",
					fontFamily: "system-ui, sans-serif",
				}}
			>
				<Container
					style={{ maxWidth: "560px", margin: "0 auto", padding: "40px 20px" }}
				>
					<Section>
						<Text
							style={{
								color: "#F5C518",
								fontSize: "20px",
								fontWeight: "600",
								marginBottom: "8px",
							}}
						>
							Update Night
						</Text>
						<Text
							style={{ color: "#fff", fontSize: "14px", marginBottom: "24px" }}
						>
							{user.name ? `Hi ${user.name},` : "Hi,"} here is what is new.
						</Text>
						{items.map((item) => (
							<Section key={item.slug} style={{ marginBottom: "16px" }}>
								<ItemName item={item} siteUrl={siteUrl} />
								<Text
									style={{ color: "#aaa", fontSize: "13px", margin: "4px 0 0" }}
								>
									{item.tagline}
								</Text>
							</Section>
						))}
					</Section>
				</Container>
			</Body>
		</Html>
	);
}
