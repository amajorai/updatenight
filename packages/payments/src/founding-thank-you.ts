/** Thanks a new founding member by mail. A mail that fails never fails the payment. */
export async function maybeSendFoundingThankYou(userId: string): Promise<void> {
	try {
		const { User } = await import("@updatenight/db");
		const buyer = await User.findById(userId)
			.select("email name")
			.lean<{ email?: string | null; name?: string | null } | null>();
		if (!buyer?.email) {
			console.warn(
				"[payments] founding thank-you mail not sent: the account has no address"
			);
			return;
		}
		// biome-ignore lint/suspicious/noExplicitAny: dynamic import of email package
		const emailPkg = await import("@updatenight/email" as any);
		await emailPkg.sendFoundingThankYou({
			email: buyer.email,
			name: buyer.name ?? undefined,
		});
	} catch (error) {
		// failing email must not break webhook response
		console.error(
			`[payments] founding thank-you mail not sent: ${error instanceof Error ? error.name : "error"}`
		);
	}
}
