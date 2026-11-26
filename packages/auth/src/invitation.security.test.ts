import { expect, mock, test } from "bun:test";

let invitation: (params: unknown) => Promise<void>;
let sent: { html: string } | undefined;
mock.module("@updatenight/db", () => ({
	client: { db: () => ({}) },
	Subscription: {},
}));
mock.module("@updatenight/env/server", () => ({
	env: { CORS_ORIGIN: "https://site.test" },
}));
mock.module("better-auth", () => ({
	betterAuth: (options: unknown) => options,
}));
mock.module("better-auth/adapters/mongodb", () => ({
	mongodbAdapter: () => ({}),
}));
mock.module("better-auth/plugins", () => ({
	admin: () => ({}),
	bearer: () => ({}),
	deviceAuthorization: () => ({}),
	username: () => ({}),
	organization: (options: { sendInvitationEmail: typeof invitation }) => {
		invitation = options.sendInvitationEmail;
		return {};
	},
}));
mock.module("@better-auth/expo", () => ({ expo: () => ({}) }));
mock.module("@polar-sh/better-auth", () => ({
	polar: () => ({}),
	portal: () => ({}),
	checkout: () => ({}),
}));
mock.module("@updatenight/email/client", () => ({
	resend: {
		emails: {
			send: (value: { html: string }) => {
				sent = value;
				return Promise.resolve({});
			},
		},
	},
}));
const { createAuth } = await import("./index");
createAuth();
test("invitation callback escapes each HTML sink and retains a normal invitation", async () => {
	await invitation({
		email: "member@example.com",
		inviter: { user: { name: '<img src=x onerror="alert(1)">' } },
		organization: { name: "<script>attack</script>" },
		role: "owner & editor",
		invitationUrl: 'https://site.test/invite?q=" onclick="alert(1)',
	});
	expect(sent?.html).not.toContain("<img");
	expect(sent?.html).not.toContain("<script>");
	expect(sent?.html).toContain("&lt;img");
	expect(sent?.html).toContain("owner &amp; editor");
	expect(sent?.html).toContain("q=&quot; onclick=&quot;alert(1)");
	await invitation({
		email: "member@example.com",
		inviter: { user: { name: "Alice" } },
		organization: { name: "Workspace" },
		role: "member",
		invitationUrl: "https://site.test/invite/123",
	});
	expect(sent?.html).toBe(
		'<p>Alice has invited you to join <strong>Workspace</strong> as member.</p><p><a href="https://site.test/invite/123">Accept invitation</a></p>'
	);
});
