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

interface PasswordLinkEmailProps {
	email: string;
	url: string;
}

// Sent by POST /api/auth/request-password-reset, which answers for any
// address. It serves "Forgot password" and "Set a password" alike, so it
// reads right for an account that has a password and for one made with
// GitHub or Google, and says that nothing changes unless it is opened.
export function PasswordLinkEmail({ url, email }: PasswordLinkEmailProps) {
	return (
		<Html>
			<Head />
			<Preview>Set a new password for your Update Night account</Preview>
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
							Someone asked to set a password for the Update Night account of{" "}
							{email}. If it was you, choose your password with the button
							below. You can then sign in with this address and the password, as
							well as with GitHub if it is connected.
						</Text>
						<Text
							style={{ color: "#fff", fontSize: "14px", marginBottom: "24px" }}
						>
							Setting it signs out every device, so only you keep access.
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
							Choose a password
						</Button>
						<Text
							style={{ color: "#666", fontSize: "12px", marginTop: "24px" }}
						>
							If it was not you, ignore this email; nothing changes. This link
							expires in 1 hour.
						</Text>
					</Section>
				</Container>
			</Body>
		</Html>
	);
}
