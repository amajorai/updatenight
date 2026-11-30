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

interface VerifyAccountEmailProps {
	email: string;
	url: string;
}

// Sent by POST /api/auth/send-verification-email, which answers for any
// address. So the mail must say plainly that somebody made an account, and
// must not read like a sign-in link the reader asked for.
export function VerifyAccountEmail({ url, email }: VerifyAccountEmailProps) {
	return (
		<Html>
			<Head />
			<Preview>
				Someone created an Update Night account with this address
			</Preview>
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
							Someone created an Update Night account with {email}. Click the
							button below only if it was you.
						</Text>
						<Text
							style={{ color: "#fff", fontSize: "14px", marginBottom: "24px" }}
						>
							Confirming signs you in, removes the password the account was
							created with and signs out every other device, so only you keep
							access.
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
							It was me, confirm this address
						</Button>
						<Text
							style={{ color: "#666", fontSize: "12px", marginTop: "24px" }}
						>
							If it was not you, do not click and ignore this email; the account
							stays unconfirmed. This link expires in 1 hour.
						</Text>
					</Section>
				</Container>
			</Body>
		</Html>
	);
}
