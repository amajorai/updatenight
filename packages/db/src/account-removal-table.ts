/**
 * What happens to every collection when an account is deleted. This is the one
 * place that decides it: a new model needs a line here, and
 * account-removal-table.test.ts fails while one is missing.
 *
 * - `remove`: the rows of the person are deleted.
 * - `takeOut`: their id leaves a list that belongs to somebody else (likes).
 * - `change`: the row stays without the person.
 * - `step`: code of its own does it, because files, counters or another
 *   service are part of it (packages/auth/src/account-removal.ts and
 *   packages/api/src/lib/account-removal).
 * - `keep`: what stays, and why.
 *
 * The rules are carried out by account-removal.ts, which adds the person's id
 * to every filter. A rule can not say "everybody".
 */

/** The rows whose `field` holds the person's id. */
export interface RowRule {
	field: string;
	/** What stands before the id in the field, "user:" and so on. */
	prefix?: string;
	/** Narrows the rule further. */
	where?: Readonly<Record<string, unknown>>;
}

export interface RowChange {
	by: RowRule;
	set?: Readonly<Record<string, unknown>>;
	unset?: readonly string[];
}

export type RemovalStep =
	| "better-auth"
	| "direct-messages"
	| "files"
	| "pro-discord"
	| "posts"
	| "refuse"
	| "webhook-deliveries";

export interface AccountDataRule {
	change?: readonly RowChange[];
	collection: string;
	keep?: string;
	remove?: readonly RowRule[];
	step?: RemovalStep;
	takeOut?: readonly string[];
}

/** The reason of a collection without a field for a member. */
export const NOTHING_PERSONAL = "Holds nothing about a member.";

const ADDRESS_ONLY =
	"Holds a mail address that is no part of an account. The unsubscribe link and the mail rules end it.";
const STAFF_RECORD =
	"Shows which member of staff did it. Kept to check admin work later.";
const PAYMENT = "A payment record, which the law asks to keep.";

const nothing = (collection: string): AccountDataRule => ({
	collection,
	keep: NOTHING_PERSONAL,
});

/** The rows a person made, named by their id in one field. */
const own = (collection: string, field = "userId"): AccountDataRule => ({
	collection,
	remove: [{ field }],
});

/** By the name of the model. */
export const ACCOUNT_DATA: Readonly<Record<string, AccountDataRule>> = {
	Account: { collection: "account", step: "better-auth" },
	AdminMailAddress: { collection: "admin_mail_addresses", step: "refuse" },
	AgentActivity: own("agentactivities"),
	AgentConversation: own("agentconversations"),
	AgentPendingAction: own("agentpendingactions"),
	AgentSettings: own("agentsettings"),
	AgentTask: own("agenttasks"),
	AlertSettings: own("alertsettings"),
	Article: own("articles", "authorId"),
	ArticleDraft: own("article_drafts"),
	AuditLog: { collection: "auditlogs", keep: STAFF_RECORD },
	Brand: {
		collection: "brands",
		keep: "Belongs to a team or to the catalog. A team with no other member gives it back (solo teams).",
	},
	BrandClaim: {
		collection: "brandclaims",
		keep: "Shows on what grounds a team was given a publisher page.",
	},
	BuilderProfile: own("builderprofiles"),
	BuildEvent: {
		...own("buildevents", "organizerId"),
		takeOut: ["participantIds"],
	},
	Campaign: nothing("campaigns"),
	Candidate: nothing("candidates"),
	// The rows go with their files, so a file that fails keeps its row.
	ChatPicture: { collection: "chat_pictures", step: "files" },
	Collection: own("collections"),
	// Own posts and the reactions first; the likes on the posts of others here.
	CommunityPost: {
		collection: "communityposts",
		step: "posts",
		takeOut: ["likedBy"],
	},
	ContentView: {
		change: [{ by: { field: "userId" }, set: { userId: null } }],
		collection: "contentviews",
		keep: "Opens of the person's page name the page, not the person, and end after 90 days.",
	},
	CrossPostJob: own("cross_post_jobs"),
	Deal: {
		change: [{ by: { field: "proposedBy" }, unset: ["proposedBy"] }],
		collection: "deals",
	},
	DirectConversation: {
		collection: "direct_conversations",
		step: "direct-messages",
	},
	DirectMessage: { collection: "direct_messages", step: "direct-messages" },
	DomainRating: nothing("domainratings"),
	DomainRatingCheck: nothing("domainratingchecks"),
	DomainVerification: {
		collection: "domainverifications",
		keep: "The proof of a team's domain belongs to the team.",
		remove: [{ field: "orgId", prefix: "user:" }],
	},
	Entry: {
		collection: "entries",
		keep: "The catalog is not one person's content. Only staff add to it by hand.",
	},
	EntryFileBundle: nothing("entryfilebundles"),
	EntryPictureChange: nothing("entrypicturechanges"),
	// Its deliveries name only the webhook, so they go first.
	EventWebhook: { ...own("eventwebhooks"), step: "webhook-deliveries" },
	EventWebhookDelivery: {
		collection: "eventwebhookdeliveries",
		step: "webhook-deliveries",
	},
	EventWebhookState: nothing("eventwebhookstates"),
	ExtractionCache: nothing("extractioncaches"),
	FeedReading: own("feedreadings"),
	FeedSignal: own("feedsignals"),
	Follow: {
		collection: "follows",
		remove: [
			{ field: "followerId" },
			{ field: "targetId", where: { targetKind: "person" } },
		],
	},
	FollowDay: {
		collection: "followdays",
		remove: [{ field: "targetId", where: { targetKind: "person" } }],
	},
	InsightState: nothing("insightstates"),
	ItemReaction: { collection: "itemreactions", takeOut: ["likedBy"] },
	Job: {
		collection: "jobs",
		keep: "A job belongs to the team that posted it. The jobs of a team with no other member go (solo teams).",
	},
	JobNotice: own("jobnotices"),
	Launch: {
		change: [
			{
				by: { field: "ownerId", where: { polarOrderId: { $ne: null } } },
				set: { likedBy: [], status: "canceled" },
				unset: ["checkoutUrl", "holdExpiresAt", "openFor", "place"],
			},
		],
		collection: "launches",
		keep: `A paid launch day: ${PAYMENT}`,
		remove: [{ field: "ownerId", where: { polarOrderId: null } }],
		takeOut: ["likedBy"],
	},
	LibraryItem: own("library_items"),
	LinkedSocialAccount: own("linked_social_accounts"),
	MastodonApp: nothing("mastodon_apps"),
	MerchantContact: { collection: "merchantcontacts", keep: ADDRESS_ONLY },
	MessageSettings: { collection: "message_settings", step: "direct-messages" },
	News: nothing("news"),
	NewsletterDelivery: {
		collection: "newsletterdeliveries",
		keep: ADDRESS_ONLY,
	},
	NewsletterIssue: { collection: "newsletterissues", keep: STAFF_RECORD },
	NewsletterMailbox: { collection: "newslettermailboxes", keep: ADDRESS_ONLY },
	// The reader stays subscribed: only the tie to the account goes, and the
	// edition that is made from what the account likes.
	NewsletterSubscriber: {
		change: [
			{ by: { field: "userId" }, set: { forYou: false }, unset: ["userId"] },
		],
		collection: "newslettersubscribers",
	},
	OrgTool: {
		collection: "orgtools",
		keep: "Belongs to a team. The tools of a team with no other member go (solo teams).",
	},
	OutboundEmail: { collection: "outboundemails", keep: ADDRESS_ONLY },
	OutreachApiToken: {
		...own("outreachapitokens"),
		keep: `Who turned off the token of somebody else: ${STAFF_RECORD}`,
	},
	OutreachEvent: { collection: "outreachevents", keep: STAFF_RECORD },
	OutreachMessage: { collection: "outreachmessages", keep: STAFF_RECORD },
	OutreachReply: { collection: "outreachreplies", keep: STAFF_RECORD },
	OutreachState: nothing("outreachstates"),
	OutreachSuppression: {
		collection: "outreachsuppressions",
		keep: STAFF_RECORD,
	},
	OutreachTarget: { collection: "outreachtargets", keep: ADDRESS_ONLY },
	PhoneDevice: own("phonedevices"),
	PostCheck: nothing("postchecks"),
	PostDraft: own("post_drafts"),
	PostRevision: {
		...own("post_revisions", "authorId"),
		keep: `Who of the staff changed or took out a version of somebody else: ${STAFF_RECORD}`,
	},
	PostUpload: { collection: "post_uploads", step: "files" },
	PostVisit: nothing("postvisits"),
	// The place in the Discord group is given back before the row goes.
	ProDiscordSeat: { ...own("prodiscordseats"), step: "pro-discord" },
	ProgressDraft: own("progressdrafts"),
	PushSubscription: own("pushsubscriptions"),
	RawSource: nothing("rawsources"),
	Referral: {
		change: [{ by: { field: "referredUserId" }, unset: ["ipHash"] }],
		collection: "referrals",
		keep: `An invitation that led to an order or belongs to the other person: ${PAYMENT}`,
		remove: [{ field: "referredUserId", where: { orderId: null } }],
	},
	ReferralCode: own("referralcodes"),
	Report: {
		collection: "reports",
		keep: "A moderation record. Reports about direct messages go with the messages.",
	},
	Save: {
		collection: "saves",
		keep: "A save in the library of a team belongs to the team.",
		remove: [{ field: "userId", where: { organizationId: null } }],
	},
	SavedItem: own("saveditems"),
	ScrapeJob: nothing("scrapejobs"),
	SearchQuota: own("searchquotas", "userOrSession"),
	SecurityAdvisory: nothing("securityadvisories"),
	SecurityFeedState: nothing("securityfeedstates"),
	SelfLibrary: own("selflibraries"),
	Session: { collection: "session", step: "better-auth" },
	SharedStack: own("sharedstacks", "ownerId"),
	ShowcaseProject: own("showcaseprojects", "ownerId"),
	SocialDispatch: { collection: "social_dispatches", keep: STAFF_RECORD },
	SocialLinkState: own("social_link_states"),
	Sponsorship: { collection: "sponsorships", keep: PAYMENT },
	// A plan that renews is ended before anything is deleted.
	Subscription: { collection: "subscriptions", keep: PAYMENT },
	TodoGithub: own("todogithubs"),
	TodoItem: own("todoitems"),
	ToolRequest: {
		change: [{ by: { field: "userId" }, unset: ["note", "userId"] }],
		collection: "toolrequests",
		keep: `Who decided on a request: ${STAFF_RECORD}`,
	},
	TregConfig: { collection: "treg_configs", keep: STAFF_RECORD },
	TrendingCandidate: nothing("trendingcandidates"),
	TwoStepAccount: own("two_step_accounts", "_id"),
	TwoStepPolicy: {
		collection: "two_step_policy",
		takeOut: ["noticeUserIds"],
	},
	TwoStepProof: own("two_step_proofs"),
	UpdateRequest: {
		change: [{ by: { field: "userId" }, unset: ["comment", "userId"] }],
		collection: "updaterequests",
	},
	UsageDay: own("usagedays"),
	// The account itself, last of all.
	User: { collection: "user", step: "better-auth" },
	UserBlock: { collection: "user_blocks", step: "direct-messages" },
	UserInsightDay: own("userinsightdays"),
	Verification: own("verification", "value"),
	View: {
		change: [{ by: { field: "userId" }, set: { userId: null } }],
		collection: "views",
	},
	Waitlist: { collection: "waitlists", keep: ADDRESS_ONLY },
};

/**
 * Collections of the auth server that have no model here. `organization` and
 * `team` hold no id of a person; those of a team with no other member are
 * deleted by account-removal-teams.ts.
 */
export const AUTH_DATA: readonly AccountDataRule[] = [
	own("deviceCode"),
	own("invitation", "inviterId"),
	own("passkey"),
	own("teamMember"),
	own("twoFactor"),
	// Last: a team is found by the member rows, also on a second try.
	own("member"),
];
