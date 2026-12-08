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
import { siteLink } from "../site-link.ts";

interface FoundingThankYouEmailProps {
	name?: string;
	/** The site address, from the sender (serverSiteUrl). */
	siteUrl: string;
}

export function FoundingThankYouEmail({ name, siteUrl }: FoundingThankYouEmailProps) {
	return (
		<Html>
			<Head />
			<Preview>You are a founding member of Update Night</Preview>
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
							style={{ color: "#fff", fontSize: "14px", marginBottom: "16px" }}
						>
							{name ? `Hi ${name},` : "Hi,"} you are now a founding member.
						</Text>
						<Text
							style={{ color: "#aaa", fontSize: "14px", lineHeight: "1.6" }}
						>
							Lifetime Pro access. A founding badge when public profiles launch.
							Thank you for being here early. This catalog grows with you.
						</Text>
						<Text
							style={{ color: "#aaa", fontSize: "14px", marginTop: "24px" }}
						>
							<Link
								href={siteLink(siteUrl)}
								style={{ color: "#F5C518" }}
							>
								Start browsing
							</Link>
						</Text>
					</Section>
				</Container>
			</Body>
		</Html>
	);
}
