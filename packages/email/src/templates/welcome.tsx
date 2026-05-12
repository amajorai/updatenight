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

interface WelcomeEmailProps {
	name?: string;
}

export function WelcomeEmail({ name }: WelcomeEmailProps) {
	return (
		<Html>
			<Head />
			<Preview>Welcome to Update Night</Preview>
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
							style={{ color: "#fff", fontSize: "16px", marginBottom: "16px" }}
						>
							{name ? `Hi ${name},` : "Hi,"} welcome aboard.
						</Text>
						<Text
							style={{ color: "#aaa", fontSize: "14px", lineHeight: "1.6" }}
						>
							You now have access to the AI dev tool catalog, the news timeline,
							and your personal library. Three free searches per day to start.
							Upgrade any time for unlimited access.
						</Text>
						<Text
							style={{ color: "#aaa", fontSize: "14px", marginTop: "24px" }}
						>
							<Link
								href="https://updatenight.com?ref=updatenight"
								style={{ color: "#F5C518" }}
							>
								Browse the catalog
							</Link>
						</Text>
					</Section>
				</Container>
			</Body>
		</Html>
	);
}
