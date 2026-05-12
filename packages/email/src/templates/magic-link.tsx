import {
	Body,
	Button,
	Container,
	Head,
	Html,
	Preview,
	Section,
	Text,
} from "@react-email/components";

interface MagicLinkEmailProps {
	email: string;
	url: string;
}

export function MagicLinkEmail({ url, email }: MagicLinkEmailProps) {
	return (
		<Html>
			<Head />
			<Preview>Your Update Night sign-in link</Preview>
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
							Click the button below to sign in to {email}.
						</Text>
						<Button
							href={url}
							style={{
								backgroundColor: "#F5C518",
								color: "#000",
								padding: "12px 24px",
								borderRadius: "4px",
								fontWeight: "600",
								fontSize: "14px",
							}}
						>
							Sign in
						</Button>
						<Text
							style={{ color: "#666", fontSize: "12px", marginTop: "24px" }}
						>
							This link expires in 15 minutes. If you did not request this,
							ignore it.
						</Text>
					</Section>
				</Container>
			</Body>
		</Html>
	);
}
