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

interface DigestEmailProps {
	items: Pick<Entry, "name" | "tagline" | "kind" | "slug" | "homepageUrl">[];
	user: { name?: string; email: string };
}

export function DigestEmail({ user, items }: DigestEmailProps) {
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
								<Link
									href={`https://updatenight.com/${item.kind}s/${item.slug}?ref=updatenight`}
									style={{ color: "#fff", fontWeight: "600", fontSize: "14px" }}
								>
									{item.name}
								</Link>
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
