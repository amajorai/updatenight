import { expo } from "@better-auth/expo";
import { isDeviceClient } from "@updatenight/config/device-clients";

type Role = "user" | "editor" | "admin";

import { checkout, polar, portal } from "@polar-sh/better-auth";
import type { Polar } from "@polar-sh/sdk";
import { client } from "@updatenight/db";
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

import {
	accountLinkingOptions,
	validateSocialUserInfo,
} from "./account-linking";
import { invitationMail, verificationMail } from "./account-mail";
import { removeAccountData } from "./account-removal";
import { captchaPlugins } from "./captcha";
import { confirmPageUrl } from "./confirm-page";
import { sessionCookieDomain } from "./cookie-domain";
import { polarClient, withAccountMetadata } from "./lib/payments";
import { passwordResetOptions } from "./password-reset";
import { planCheckoutProducts } from "./plan-products";
import { syncPolarCustomer } from "./polar-customer";
import { publisherHooks, takeBackInvitationsOf } from "./publisher-hooks";
import { mayCreatePublisher, type PublisherOwner } from "./publisher-limit";
import { clientIpOptions, rateLimitOptions } from "./rate-limit";
import { recordSignupReferral, requestHeadersOf } from "./referral-signup";
import {
	getConfiguredSocialProviders,
	socialProviderEnvironment,
} from "./social-providers";
import { teamLeave } from "./team-leave";
import { createTrustedOrigins } from "./trusted-origins";
import {
	markDeviceSession,
	twoStepAfterHook,
	twoStepBeforeHook,
} from "./two-step/hook";
import { twoStepPlugins } from "./two-step/plugins";
import { mongoTwoStepStore, type TwoStepAuthDatabase } from "./two-step/store";
import { verifiedAddressHooks } from "./verified-address";

export function createAuth() {
	const socialProviders = getConfiguredSocialProviders(
		socialProviderEnvironment(env)
	);
	const cookieDomain = sessionCookieDomain(env);

	// The database of the server made below, for the callbacks in its options.
	let serverContext:
		| (() => Promise<{ adapter: TwoStepAuthDatabase }>)
		| undefined;
	const contextOfServer = () => {
		if (!serverContext) {
			throw new Error("The auth server is not made yet");
		}
		return serverContext();
	};

	const twoStepStore = mongoTwoStepStore(
		async () => (await contextOfServer()).adapter
	);

	// Who is signed in, for the callbacks in the options of the server below.
	let signedInUserId: (headers: Headers) => Promise<string | undefined> = () =>
		Promise.resolve(undefined);

	// A mail that fails takes the invitation back and tells the inviter
	// (account-mail.ts).
	const invitations = invitationMail({
		cancel: async (id) => {
			const { adapter } = await contextOfServer();
			await adapter.update({
				model: "invitation",
				where: [{ field: "id", value: id }],
				update: { status: "canceled" },
			});
		},
		// biome-ignore lint/suspicious/noExplicitAny: better-auth org plugin callback type mismatch
		send: async (params: any) => {
			const { email, id, inviter, organization: org, role } = params;
			// The names are only ever text in the mail: the template escapes
			// them and puts none of them into a link.
			const { sendOrganizationInvitation } = await import("@updatenight/email");
			return await sendOrganizationInvitation({
				email,
				inviterName: String(inviter.user.name),
				organizationName: String(org.name),
				role: String(role),
				// better-auth hands over the id only; the page is the web app's.
				url: `${env.CORS_ORIGIN}/accept-invitation/${encodeURIComponent(String(id))}`,
			});
		},
	});

	const instance = betterAuth({
		database: mongodbAdapter(client.db()),
		user: {
			// No field here may come from a request: POST /update-user and
			// sign-up take every additional field that is not input false. The
			// role is already input false through the admin plugin, whose field
			// wins; it is said here too so that removing the plugin does not
			// open it. personalOrgId is written by the server only (the create
			// hook below and the quota code). welcomeClosedAt is written only
			// by POST /api/profile/welcome-closed, for the signed-in account
			// itself; it is declared here so the session of that account
			// carries it and the home page leaves the welcome banner out on
			// every device.
			// A provider creates or joins an account only with an address it
			// has verified (account-linking.ts).
			validateUserInfo: validateSocialUserInfo,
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
				welcomeClosedAt: {
					type: "date",
					required: false,
					input: false,
				},
			},
		},
		// One address is one account: GitHub or Google joins the account of
		// its verified address, whichever way that account was made
		// (account-linking.ts).
		account: {
			accountLinking: accountLinkingOptions,
		},
		session: {
			additionalFields: {
				// Set by the server for the CLI and the other device clients. No
				// default: a session made from another one must keep its value.
				viaDevice: { type: "boolean", required: false, input: false },
			},
		},
		databaseHooks: {
			session: { create: { before: markDeviceSession } },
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
						} catch (error) {
							// failing email must not break signup
							console.error(
								`[auth] welcome mail not sent: ${error instanceof Error ? error.name : "error"}`
							);
						}

						try {
							await syncPolarCustomer(user, { createMissing: true });
						} catch {
							// failing Polar customer creation must not break signup
						}
					},
				},
				// Everything of the member goes before the user row: a failure
				// stops the removal, and trying again finishes the rest.
				delete: {
					before: (user) => removeAccountData(client.db(), user.id),
				},
				// Removes an unproven password, the two-step methods and the
				// sessions when an address becomes verified, unless the member
				// did it while signed in (verified-address.ts).
				update: verifiedAddressHooks({
					forgetMethods: twoStepStore.forgetMethods,
					signedInUserId: (headers) => signedInUserId(headers),
					syncCustomer: (user) =>
						syncPolarCustomer(user, { createMissing: false }),
				}),
			},
		},
		trustedOrigins: createTrustedOrigins({
			CORS_EXTENSION_ORIGINS: process.env.CORS_EXTENSION_ORIGINS,
			CORS_ORIGIN: env.CORS_ORIGIN,
			LEGACY_WEB_ORIGIN_UNTIL: env.LEGACY_WEB_ORIGIN_UNTIL,
			NODE_ENV: env.NODE_ENV,
		}),
		emailAndPassword: {
			enabled: true,
			// The emailed link of "Forgot password" and of "Set a password"
			// for an account made with a provider (password-reset.ts).
			...passwordResetOptions({
				forgetMethods: twoStepStore.forgetMethods,
				markVerified: async (userId) => {
					const { adapter } = await contextOfServer();
					await adapter.update({
						model: "user",
						where: [{ field: "id", value: userId }],
						update: { emailVerified: true, updatedAt: new Date() },
					});
				},
				sendLink: async (user, url) => {
					const { sendPasswordLink } = await import("@updatenight/email");
					await sendPasswordLink(user, url);
				},
				syncCustomer: (user) =>
					syncPolarCustomer(user, { createMissing: false }),
			}),
		},
		socialProviders: {
			...socialProviders,
		},
		emailVerification: {
			// POST /send-verification-email mails any unverified account
			// without a session, so the mail says that an account was made
			// and asks the reader to click only if it was them. A mail that
			// fails is told to the signed-in owner only (account-mail.ts). The
			// link opens a page with a button (confirm-page.ts).
			sendVerificationEmail: verificationMail({
				send: async (email, url) => {
					const { sendAccountVerification } = await import(
						"@updatenight/email"
					);
					return await sendAccountVerification(
						{ email },
						confirmPageUrl(url, env.CORS_ORIGIN)
					);
				},
				signedInUserId: (headers) => signedInUserId(headers),
			}),
			// A new account with a password gets the mail at once.
			sendOnSignUp: true,
			// Verifying without being signed in removes the password set
			// before and revokes the sessions (verified-address.ts). Signing
			// in whoever confirmed gives that person the one session that is
			// kept; without it the owner of the address would be left
			// without any way in.
			autoSignInAfterVerification: true,
		},
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		rateLimit: rateLimitOptions,
		advanced: {
			ipAddress: clientIpOptions,
			defaultCookieAttributes: {
				sameSite: env.NODE_ENV === "production" ? "none" : "lax",
				secure: env.NODE_ENV === "production",
				httpOnly: true,
			},
			// The web app reads the session on its own host (cookie-domain.ts).
			...(cookieDomain && {
				crossSubDomainCookies: { enabled: true, domain: cookieDomain },
			}),
		},
		// A sign-in with a code or a passkey counts as confirmed for the admin
		// pages (two-step/hook.ts).
		hooks: {
			after: twoStepAfterHook(() => twoStepStore),
			before: twoStepBeforeHook,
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
				// Organizations are publishers. Every signed-in account may
				// create them, up to the limit of its plan (publisher-limit.ts),
				// which the hooks below (publisher-hooks.ts) check so the refusal
				// can say the limit in plain words.
				allowUserToCreateOrganization: async (user) =>
					mayCreatePublisher(user as PublisherOwner),
				organizationHooks: {
					...publisherHooks,
					afterCreateInvitation: invitations.afterCreateInvitation,
				},
				// Up to 20 members per org on the team plan
				membershipLimit: 20,
				// 7-day invitation expiry
				invitationExpiresIn: 60 * 60 * 24 * 7,
				// Sign-up does not verify the address, so anybody could make an
				// account with an invited address. Only a verified address may
				// see, accept or reject an invitation sent to it.
				requireEmailVerificationOnInvitation: true,
				sendInvitationEmail: invitations.sendInvitationEmail,
			}),
			// The open invitations of an admin who leaves go with them.
			teamLeave(takeBackInvitationsOf),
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
				// Only the CLI, the browser extension and the MCP server may
				// start a device sign-in (packages/config/src/device-clients.ts).
				validateClient: isDeviceClient,
				verificationUri: `${env.CORS_ORIGIN}/device`,
				schema: undefined,
			}),
			// Cloudflare Turnstile on email sign-up, email sign-in, the password
			// link and the verification mail; left out while
			// TURNSTILE_SECRET_KEY is not set (captcha.ts).
			...captchaPlugins(env.TURNSTILE_SECRET_KEY),
			...twoStepPlugins(env.CORS_ORIGIN),
		],
	});
	serverContext = () => instance.$context;
	signedInUserId = async (headers) =>
		(await instance.api.getSession({ headers }))?.user.id;
	return instance;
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
