import { expo } from "@better-auth/expo";

type Role = "user" | "editor" | "admin";

import { checkout, polar, portal } from "@polar-sh/better-auth";
import { client, Subscription } from "@updatenight/db";
import { env } from "@updatenight/env/server";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { admin, organization, username } from "better-auth/plugins";

import { polarClient } from "./lib/payments";

export function createAuth() {
	return betterAuth({
		database: mongodbAdapter(client.db()),
		user: {
			additionalFields: {
				role: {
					type: "string",
					defaultValue: "user",
				},
			},
		},
		trustedOrigins: [
			env.CORS_ORIGIN,
			"updatenight://",
			...(env.NODE_ENV === "development"
				? [
						"exp://",
						"exp://**",
						"exp://192.168.*.*:*/**",
						"http://localhost:8081",
					]
				: []),
		],
		emailAndPassword: {
			enabled: true,
		},
		socialProviders: {
			github: {
				clientId: process.env.GITHUB_CLIENT_ID ?? "",
				clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
			},
			google: {
				clientId: process.env.GOOGLE_CLIENT_ID ?? "",
				clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
			},
		},
		emailVerification: {
			sendVerificationEmail: async ({ user, url }) => {
				const { sendMagicLink } = await import("@updatenight/email");
				await sendMagicLink({ email: user.email }, url);
			},
		},
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		advanced: {
			defaultCookieAttributes: {
				sameSite: "none",
				secure: true,
				httpOnly: true,
			},
		},
		plugins: [
			admin({
				adminRoles: ["admin"],
				defaultRole: "user",
			}),
			username(),
			organization({
				teams: {
					enabled: true,
				},
				// Only users on the team tier (or lifetime) can create orgs
				allowUserToCreateOrganization: async (user) => {
					const role = (user as { role?: string }).role;
					if (role === "admin" || role === "editor") {
						return true;
					}
					const sub = await Subscription.findOne({ userId: user.id }).lean();
					return sub?.tier === "team" || sub?.tier === "lifetime";
				},
				// Up to 20 members per org on the team plan
				membershipLimit: 20,
				// 7-day invitation expiry
				invitationExpiresIn: 60 * 60 * 24 * 7,
				sendInvitationEmail: async ({
					email,
					inviter,
					organization: org,
					role,
					invitationUrl,
				}) => {
					const { resend } = await import("@updatenight/email/client");
					await resend.emails.send({
						from: "Update Night <hello@updatenight.com>",
						to: email,
						subject: `${inviter.user.name} invited you to ${org.name} on Update Night`,
						html: `<p>${inviter.user.name} has invited you to join <strong>${org.name}</strong> as ${role}.</p><p><a href="${invitationUrl}">Accept invitation</a></p>`,
					});
				},
			}),
			polar({
				client: polarClient,
				createCustomerOnSignUp: true,
				enableCustomerPortal: true,
				use: [
					checkout({
						products: [
							{ productId: process.env.POLAR_PRODUCT_PRO ?? "", slug: "pro" },
							{
								productId: process.env.POLAR_PRODUCT_STUDIO ?? "",
								slug: "studio",
							},
							{
								productId: process.env.POLAR_PRODUCT_TEAM ?? "",
								slug: "team",
							},
							{
								productId: process.env.POLAR_PRODUCT_LIFETIME ?? "",
								slug: "lifetime",
							},
						],
						successUrl: env.POLAR_SUCCESS_URL,
						authenticatedUsersOnly: true,
					}),
					portal(),
				],
			}),
			expo(),
		],
	});
}

export const auth = createAuth();

export type { Role } from "@updatenight/types";

export function getSession(req: Request) {
	return auth.api.getSession({ headers: req.headers });
}

export async function requireUser(req: Request) {
	const session = await getSession(req);
	if (!session?.user) {
		throw new Response("Unauthorized", { status: 401 });
	}
	return session.user;
}

export async function requireRole(req: Request, role: Role) {
	const user = await requireUser(req);
	const roleOrder: Record<Role, number> = { user: 0, editor: 1, admin: 2 };
	const userRole = (user as { role?: Role }).role ?? "user";
	if (roleOrder[userRole] < roleOrder[role]) {
		throw new Response("Forbidden", { status: 403 });
	}
	return user;
}
