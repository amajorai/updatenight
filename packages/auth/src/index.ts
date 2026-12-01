function escapeInvitationHtml(value: unknown): string {
	return String(value).replace(
		/[&<>"']/g,
		(character) =>
			({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
				character
			] ?? character
	);
}

import { expo } from "@better-auth/expo";
import { configuredExtensionOrigins } from "@updatenight/config/security";
import {
	type SubscriptionAccess,
	tierOfSubscription,
} from "@updatenight/config/subscription";

type Role = "user" | "editor" | "admin";

import { checkout, polar, portal } from "@polar-sh/better-auth";
import type { Polar } from "@polar-sh/sdk";
import { client, Subscription } from "@updatenight/db";
import { env } from "@updatenight/env/server";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import {
	admin,
	bearer,
	deviceAuthorization,
	organization,
	username,
} from "better-auth/plugins";

import { polarClient, withAccountMetadata } from "./lib/payments";
import { planCheckoutProducts } from "./plan-products";
import { recordSignupReferral, requestHeadersOf } from "./referral-signup";
import { getConfiguredSocialProviders } from "./social-providers";

interface PolarAccount {
	email: string;
	emailVerified?: boolean | null;
	id: string;
	name?: string | null;
}

// Ties an account to the Polar customer of its email address. The customer
// that carries the account id as its external id is the account's customer:
// the customer portal opens by that id and every plan event names the account
// by it, and Polar does not let an external id be changed once it is set.
//
// The Polar organization is shared with other products, and sign-up with
// email and password does not verify the address. So a customer that existed
// before the account is linked only when the account's address is verified:
// otherwise anybody could type the address of an existing customer and get
// that customer's orders, invoices and later plans. A customer that already
// carries an external id is never touched.
async function syncPolarCustomer(
	user: PolarAccount,
	options: { createMissing: boolean }
): Promise<void> {
	const { result } = await polarClient.customers.list({ email: user.email });
	const existing = result.items[0];
	if (!existing) {
		if (options.createMissing) {
			await polarClient.customers.create({
				email: user.email,
				name: user.name ?? undefined,
				externalId: user.id,
			});
		}
		return;
	}
	if (!existing.externalId && user.emailVerified === true) {
		await polarClient.customers.update({
			id: existing.id,
			customerUpdate: { externalId: user.id },
		});
	}
}

// What the cleanup at verification needs of the auth server's internal
// adapter, and the session a request has just set, if any.
interface VerificationContext {
	context: {
		internalAdapter: {
			deleteAccount: (accountId: string) => Promise<unknown>;
			deleteSessions: (tokens: string[]) => Promise<unknown>;
			findAccounts: (
				userId: string
			) => Promise<{ id: string; providerId: string }[]>;
			listSessions: (userId: string) => Promise<{ token: string }[]>;
			updateUser: (
				userId: string,
				data: { emailVerified: boolean }
			) => Promise<unknown>;
		};
		newSession?: { session?: { token?: string; userId?: string } } | null;
	};
}

// Requests that write emailVerified true. The before hook of a user update
// sees the data but not the user, the after hook sees the user but not the
// data; better-auth hands both the same context object of the request.
const verifyingRequests = new WeakSet<object>();

// An account made with email and password is not verified, so its password
// and its sessions may belong to anybody who typed the address. When the
// address is proven (the link in the verification email, or a provider
// sign-in that vouches for it), that password is removed and every session
// is revoked except the one this request has just given to whoever proved
// it. If that fails, the account is set back to unverified and the request
// fails, so it is never left verified with the old password valid.
async function secureNewlyVerifiedAccount(
	userId: string,
	request: VerificationContext
): Promise<void> {
	const adapter = request.context.internalAdapter;
	const kept = request.context.newSession?.session;
	const keptToken = kept?.userId === userId ? kept.token : undefined;
	try {
		for (const account of await adapter.findAccounts(userId)) {
			if (account.providerId === "credential") {
				await adapter.deleteAccount(account.id);
			}
		}
		const revoked = (await adapter.listSessions(userId))
			.map((session) => session.token)
			.filter((token) => token !== keptToken);
		if (revoked.length > 0) {
			await adapter.deleteSessions(revoked);
		}
	} catch (error) {
		console.error(
			`[auth] removing the password and sessions of user ${userId} at email verification failed; setting the account back to unverified`
		);
		try {
			await adapter.updateUser(userId, { emailVerified: false });
		} catch {
			console.error(
				`[auth] user ${userId} could not be set back to unverified after a failed cleanup at email verification; check the account by hand`
			);
		}
		throw error;
	}
}

export function createAuth() {
	const socialProviders = getConfiguredSocialProviders({
		githubClientId: env.GITHUB_CLIENT_ID,
		githubClientSecret: env.GITHUB_CLIENT_SECRET,
		googleClientId: env.GOOGLE_CLIENT_ID,
		googleClientSecret: env.GOOGLE_CLIENT_SECRET,
	});

	return betterAuth({
		database: mongodbAdapter(client.db()),
		user: {
			// Neither field may come from a request: POST /update-user and
			// sign-up take every additional field that is not input false. The
			// role is already input false through the admin plugin, whose field
			// wins; it is said here too so that removing the plugin does not
			// open it. personalOrgId is written by the server only (the create
			// hook below and the quota code).
			additionalFields: {
				role: {
					type: "string",
					defaultValue: "user",
					input: false,
				},
				personalOrgId: {
					type: "string",
					defaultValue: "",
					required: false,
					input: false,
				},
			},
		},
		databaseHooks: {
			user: {
				create: {
					after: async (user, context) => {
						const db = client.db();
						const orgId = crypto.randomUUID();
						const now = new Date();
						const displayName =
							user.name ?? (user.email as string).split("@")[0];
						const slug = `personal-${user.id.slice(0, 8).toLowerCase()}`;

						await db.collection("organization").insertOne({
							id: orgId,
							name: displayName,
							slug,
							isPersonal: true,
							searchWindowStart: "",
							searchWindowUsed: 0,
							searchWeekUsed: 0,
							searchWeekReset: "",
							chatWindowStart: "",
							chatWindowUsed: 0,
							chatWeekUsed: 0,
							chatWeekReset: "",
							createdAt: now,
							updatedAt: now,
						});

						await db.collection("member").insertOne({
							id: crypto.randomUUID(),
							userId: user.id,
							organizationId: orgId,
							role: "owner",
							createdAt: now,
							updatedAt: now,
						});

						await db.collection("user").updateOne(
							// biome-ignore lint/suspicious/noExplicitAny: MongoDB query, ObjectId type mismatch
							{ _id: user.id as any },
							{ $set: { personalOrgId: orgId } }
						);

						try {
							// First touch: the referral cookie of the sign-up request,
							// when there is one. The cookie only names a code; the
							// referrer is looked up on the server.
							await recordSignupReferral(user.id, requestHeadersOf(context));
						} catch {
							// failing attribution must not break signup
						}

						try {
							const { sendWelcome } = await import("@updatenight/email");
							await sendWelcome({
								email: user.email as string,
								name: user.name ?? (user.email as string).split("@")[0],
							});
						} catch {
							// failing email must not break signup
						}

						try {
							await syncPolarCustomer(user, { createMissing: true });
						} catch {
							// failing Polar customer creation must not break signup
						}
					},
				},
				update: {
					// better-auth 1.6.9 writes emailVerified true only for an
					// account that is not verified yet: the link in the
					// verification email (updateUserByEmail) and a provider
					// sign-in that vouches for the address (updateUser). An
					// admin edit that sends emailVerified true is treated the
					// same way. Outside a request there is nothing to clean up
					// with, so such a write is refused.
					before: (data, context) => {
						if (data?.emailVerified !== true) {
							return Promise.resolve();
						}
						if (!context?.context?.internalAdapter) {
							return Promise.reject(
								new Error(
									"An address can only be marked verified inside an auth request"
								)
							);
						}
						verifyingRequests.add(context);
						return Promise.resolve();
					},
					// The moment an address becomes verified. Only then may the
					// account be linked to a Polar customer that existed before
					// it, and only after what was set before is removed.
					after: async (user, context) => {
						if (
							user?.emailVerified === true &&
							user.id &&
							context &&
							verifyingRequests.has(context)
						) {
							verifyingRequests.delete(context);
							await secureNewlyVerifiedAccount(user.id, context);
						}
						if (!(user?.emailVerified === true && user.email && user.id)) {
							return;
						}
						try {
							await syncPolarCustomer(user, { createMissing: false });
						} catch {
							// failing Polar must not break email verification or sign-in
						}
					},
				},
			},
		},
		trustedOrigins: [
			env.CORS_ORIGIN,
			"updatenight://",
			...configuredExtensionOrigins(process.env.CORS_EXTENSION_ORIGINS),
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
			...socialProviders,
		},
		emailVerification: {
			// POST /send-verification-email mails any unverified account
			// without a session, so the mail says that an account was made
			// and asks the reader to click only if it was them.
			sendVerificationEmail: async ({ user, url }) => {
				const { sendAccountVerification } = await import("@updatenight/email");
				await sendAccountVerification({ email: user.email }, url);
			},
			// Verifying removes the password set before and revokes the
			// sessions (see secureNewlyVerifiedAccount). Signing in whoever
			// clicked the link gives that person the one session that is
			// kept; without it the owner of the address would be left
			// without any way in.
			autoSignInAfterVerification: true,
		},
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		advanced: {
			defaultCookieAttributes: {
				sameSite: env.NODE_ENV === "production" ? "none" : "lax",
				secure: env.NODE_ENV === "production",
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
				schema: {
					organization: {
						// The quota counters and isPersonal are written by the
						// server only (quota.ts, the user create hook). Without
						// input false, /organization/create and
						// /organization/update would take them from the body, so
						// an owner could reset the counters of the own
						// organization.
						additionalFields: {
							isPersonal: {
								type: "boolean",
								defaultValue: false,
								required: false,
								input: false,
							},
							searchWindowStart: {
								type: "string",
								defaultValue: "",
								required: false,
								input: false,
							},
							searchWindowUsed: {
								type: "number",
								defaultValue: 0,
								required: false,
								input: false,
							},
							searchWeekUsed: {
								type: "number",
								defaultValue: 0,
								required: false,
								input: false,
							},
							searchWeekReset: {
								type: "string",
								defaultValue: "",
								required: false,
								input: false,
							},
							chatWindowStart: {
								type: "string",
								defaultValue: "",
								required: false,
								input: false,
							},
							chatWindowUsed: {
								type: "number",
								defaultValue: 0,
								required: false,
								input: false,
							},
							chatWeekUsed: {
								type: "number",
								defaultValue: 0,
								required: false,
								input: false,
							},
							chatWeekReset: {
								type: "string",
								defaultValue: "",
								required: false,
								input: false,
							},
						},
					},
				},
				teams: {
					enabled: true,
				},
				// Only users on the team tier (or lifetime) can create orgs manually
				allowUserToCreateOrganization: async (user) => {
					const role = (user as { role?: string }).role;
					if (role === "admin" || role === "editor") {
						return true;
					}
					const sub = (await Subscription.findOne({
						userId: user.id,
					}).lean()) as SubscriptionAccess | null;
					// The plan as it is right now: an ended, canceled or unknown
					// plan is free and cannot create organizations.
					const tier = tierOfSubscription(sub);
					return tier === "team" || tier === "lifetime";
				},
				// Up to 20 members per org on the team plan
				membershipLimit: 20,
				// 7-day invitation expiry
				invitationExpiresIn: 60 * 60 * 24 * 7,
				// biome-ignore lint/suspicious/noExplicitAny: better-auth org plugin callback type mismatch
				sendInvitationEmail: async (params: any) => {
					const {
						email,
						inviter,
						organization: org,
						role,
						invitationUrl,
					} = params;
					const { resend } = await import("@updatenight/email/client");
					await resend.emails.send({
						from: "Update Night <hello@updatenight.com>",
						to: email,
						subject: `${inviter.user.name} invited you to ${org.name} on Update Night`,
						html: `<p>${escapeInvitationHtml(inviter.user.name)} has invited you to join <strong>${escapeInvitationHtml(org.name)}</strong> as ${escapeInvitationHtml(role)}.</p><p><a href="${escapeInvitationHtml(invitationUrl)}">Accept invitation</a></p>`,
					});
				},
			}),
			polar({
				client: polarClient,
				enableCustomerPortal: true,
				use: [
					// The checkout route gets a client that writes the signed-in
					// account into the checkout metadata, as POST
					// /api/billing/checkout does.
					(client: Polar) =>
						checkout({
							// Only the plans that are for sale. Studio and Team have
							// no slug any more; their subscribers keep the portal below.
							products: planCheckoutProducts(),
							successUrl: env.POLAR_SUCCESS_URL,
							authenticatedUsersOnly: true,
						})(withAccountMetadata(client)),
					portal(),
				],
			}),
			expo(),
			bearer(),
			deviceAuthorization({
				verificationUri: `${env.CORS_ORIGIN}/device`,
				schema: undefined,
			}),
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

// The rank of every role this code knows. It is a Map and not an object, so
// a stored role that is named like an object member ("constructor",
// "__proto__") has no rank either.
const ROLE_RANK: ReadonlyMap<unknown, number> = new Map<unknown, number>([
	["user", 0],
	["editor", 1],
	["admin", 2],
]);

export async function requireRole(req: Request, role: Role) {
	const user = await requireUser(req);
	// An account without a stored role counts as a user. A stored role this
	// code does not know has no rank and is refused, whatever role is asked
	// for; so is every account when the role asked for has no rank.
	const held = ROLE_RANK.get((user as { role?: unknown }).role ?? "user");
	const needed = ROLE_RANK.get(role);
	if (held === undefined || needed === undefined || held < needed) {
		throw new Response("Forbidden", { status: 403 });
	}
	return user;
}
