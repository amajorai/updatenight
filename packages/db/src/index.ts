import { env } from "@updatenight/env/server";
import { MongoClient } from "mongodb";
import mongoose from "mongoose";

let mongoClientInstance: MongoClient | null = null;

export function getMongoClient(): MongoClient {
	if (!mongoClientInstance) {
		mongoClientInstance = new MongoClient(env.DATABASE_URL);
	}
	return mongoClientInstance;
}

export const client: MongoClient = new Proxy({} as MongoClient, {
	get(_target, prop, receiver) {
		return Reflect.get(getMongoClient(), prop, receiver);
	},
	set(_target, prop, value) {
		return Reflect.set(getMongoClient(), prop, value);
	},
});

let connectPromise: Promise<typeof mongoose> | null = null;

export function connectMongo(): Promise<typeof mongoose> {
	if (!connectPromise) {
		connectPromise = mongoose.connect(env.DATABASE_URL).catch((error) => {
			connectPromise = null;
			throw error;
		});
	}
	return connectPromise;
}

/**
 * For a command that only reports: mongoose then makes no collections and no
 * indexes of its own, such as those of a commit that is not live yet. Goes
 * before connectMongo.
 */
export function leaveIndexesAlone(): void {
	mongoose.set("autoCreate", false);
	mongoose.set("autoIndex", false);
}

export type {
	AdminMailChange,
	AdminMailRecord,
	AdminMailStore,
	AdminMailUser,
} from "./admin-mail.ts";
export { HandleTakenError, mongoAdminMailStore } from "./admin-mail.ts";
export type { CatalogStoreSyncResult } from "./catalog-store-sync.ts";
export { syncCatalogStore } from "./catalog-store-sync.ts";
export type {
	CreateDealInput,
	CreateDealOptions,
	CreateDealResult,
	DateInput,
	DealDocumentFields,
} from "./deals.ts";
export {
	buildDealDocument,
	campaignSchedule,
	createDeal,
	DealInputError,
	initialDealStatus,
	normalizeDealCountries,
} from "./deals.ts";
export type { DuplicateEntry } from "./entry-duplicates.ts";
export {
	findDuplicateEntry,
	isDedupeKeyConflict,
} from "./entry-duplicates.ts";
export {
	LIBRARY_ITEM_SOURCES,
	LIBRARY_ITEM_TYPES,
} from "./library-item-kinds.ts";
export { AdminMailAddress } from "./models/admin-mail-address.model.ts";
export type { AgentActivityRecord } from "./models/agent-activity.model.ts";
export { AgentActivity } from "./models/agent-activity.model.ts";
export type { AgentPendingActionRecord } from "./models/agent-pending-action.model.ts";
export { AgentPendingAction } from "./models/agent-pending-action.model.ts";
export { AgentSettings } from "./models/agent-settings.model.ts";
export type { AlertSettingsRecord } from "./models/alert-settings.model.ts";
export { AlertSettings } from "./models/alert-settings.model.ts";
export type {
	ArticleDraftRecord,
	ArticleRecord,
} from "./models/article.model.ts";
export { Article, ArticleDraft } from "./models/article.model.ts";
export { AuditLog } from "./models/audit-log.model.ts";
export { Account, Session, User, Verification } from "./models/auth.model.ts";
export { Brand } from "./models/brand.model.ts";
export { BrandClaim } from "./models/brand-claim.model.ts";
export type { BuildEventRecord } from "./models/build-event.model.ts";
export { BuildEvent } from "./models/build-event.model.ts";
export type { BuilderProfileRecord } from "./models/builder-profile.model.ts";
export { BuilderProfile } from "./models/builder-profile.model.ts";
export { Campaign } from "./models/campaign.model.ts";
export { Candidate } from "./models/candidate.model.ts";
export { Collection } from "./models/collection.model.ts";
export type { CommunityPostRecord } from "./models/community-post.model.ts";
export {
	COMMUNITY_POST_TEXT_INDEX,
	CommunityPost,
} from "./models/community-post.model.ts";
export type { ContentViewKind } from "./models/content-view.model.ts";
export {
	CONTENT_VIEW_KINDS,
	ContentView,
} from "./models/content-view.model.ts";
export { CrossPostJob } from "./models/cross-post-job.model.ts";
export { Deal } from "./models/deal.model.ts";
export type { DirectConversationRecord } from "./models/direct-conversation.model.ts";
export { DirectConversation } from "./models/direct-conversation.model.ts";
export type { DirectMessageRecord } from "./models/direct-message.model.ts";
export { DirectMessage } from "./models/direct-message.model.ts";
export type {
	DomainRatingCheckRecord,
	DomainRatingRecord,
} from "./models/domain-rating.model.ts";
export {
	DomainRating,
	DomainRatingCheck,
} from "./models/domain-rating.model.ts";
export type { DomainVerificationRecord } from "./models/domain-verification.model.ts";
export { DomainVerification } from "./models/domain-verification.model.ts";
export { ENTRY_TEXT_INDEX, Entry } from "./models/entry.model.ts";
export type { EntryFileBundleRecord } from "./models/entry-file-bundle.model.ts";
export { EntryFileBundle } from "./models/entry-file-bundle.model.ts";
export type { EntryPictureChangeRecord } from "./models/entry-picture-change.model.ts";
export { EntryPictureChange } from "./models/entry-picture-change.model.ts";
export type { EventWebhookRecord } from "./models/event-webhook.model.ts";
export { EventWebhook } from "./models/event-webhook.model.ts";
export type { EventWebhookDeliveryRecord } from "./models/event-webhook-delivery.model.ts";
export { EventWebhookDelivery } from "./models/event-webhook-delivery.model.ts";
export type { EventWebhookStateRecord } from "./models/event-webhook-state.model.ts";
export { EventWebhookState } from "./models/event-webhook-state.model.ts";
export { ExtractionCache } from "./models/extraction-cache.model.ts";
export type { FeedReadingRecord } from "./models/feed-reading.model.ts";
export { FeedReading } from "./models/feed-reading.model.ts";
export type { FeedSignalRecord } from "./models/feed-signal.model.ts";
export {
	FEED_SIGNAL_ACTIONS,
	FEED_SIGNAL_TARGETS,
	FeedSignal,
} from "./models/feed-signal.model.ts";
export type { FollowRecord } from "./models/follow.model.ts";
export { Follow } from "./models/follow.model.ts";
export type { FollowDayRecord } from "./models/follow-day.model.ts";
export { FollowDay } from "./models/follow-day.model.ts";
export type { ItemReactionRecord } from "./models/item-reaction.model.ts";
export {
	ITEM_REACTION_TYPES,
	ItemReaction,
} from "./models/item-reaction.model.ts";
export type { JobRecord } from "./models/job.model.ts";
export { Job } from "./models/job.model.ts";
export type { JobNoticeRecord } from "./models/job-notice.model.ts";
export { JobNotice } from "./models/job-notice.model.ts";
export type { LaunchRecord } from "./models/launch.model.ts";
export { Launch } from "./models/launch.model.ts";
export type { LibraryItemRecord } from "./models/library-item.model.ts";
export { LibraryItem } from "./models/library-item.model.ts";
export { LinkedSocialAccount } from "./models/linked-social-account.model.ts";
export { MastodonApp } from "./models/mastodon-app.model.ts";
export { MerchantContact } from "./models/merchant-contact.model.ts";
export { MessageSettings } from "./models/message-settings.model.ts";
export { NEWS_TEXT_INDEX, News } from "./models/news.model.ts";
export { NewsletterDelivery } from "./models/newsletter-delivery.model.ts";
export { NewsletterIssue } from "./models/newsletter-issue.model.ts";
export { NewsletterMailbox } from "./models/newsletter-mailbox.model.ts";
export { NewsletterSubscriber } from "./models/newsletter-subscriber.model.ts";
export { OrgTool } from "./models/org-tool.model.ts";
export { OutboundEmail } from "./models/outbound-email.model.ts";
export {
	OutreachApiToken,
	OutreachReply,
	OutreachSuppression,
} from "./models/outreach-inbox.model.ts";
export { OutreachMessage } from "./models/outreach-message.model.ts";
export { OutreachEvent, OutreachState } from "./models/outreach-state.model.ts";
export { OutreachTarget } from "./models/outreach-target.model.ts";
export type { PhoneDeviceRecord } from "./models/phone-device.model.ts";
export { PhoneDevice } from "./models/phone-device.model.ts";
export type { PostCheckRecord } from "./models/post-check.model.ts";
export { PostCheck } from "./models/post-check.model.ts";
export type { PostDraftRecord } from "./models/post-draft.model.ts";
export { PostDraft } from "./models/post-draft.model.ts";
export type { PostRevisionRecord } from "./models/post-revision.model.ts";
export { PostRevision } from "./models/post-revision.model.ts";
export type { PostUploadRecord } from "./models/post-upload.model.ts";
export { PostUpload } from "./models/post-upload.model.ts";
export type { ProDiscordSeatRecord } from "./models/pro-discord-seat.model.ts";
export { ProDiscordSeat } from "./models/pro-discord-seat.model.ts";
export type { ProgressDraftRecord } from "./models/progress-draft.model.ts";
export { ProgressDraft } from "./models/progress-draft.model.ts";
export type { PushSubscriptionRecord } from "./models/push-subscription.model.ts";
export { PushSubscription } from "./models/push-subscription.model.ts";
export { RawSource } from "./models/raw-source.model.ts";
export { Referral, ReferralCode } from "./models/referral.model.ts";
export type { ReportRecord } from "./models/report.model.ts";
export { Report } from "./models/report.model.ts";
export { Save } from "./models/save.model.ts";
export type { SavedItemRecord } from "./models/saved-item.model.ts";
export {
	SAVED_ITEM_TYPES,
	SavedItem,
} from "./models/saved-item.model.ts";
export { ScrapeJob } from "./models/scrape-job.model.ts";
export type {
	SecurityAdvisoryRecord,
	SecurityFeedStateRecord,
} from "./models/security-advisory.model.ts";
export {
	SecurityAdvisory,
	SecurityFeedState,
} from "./models/security-advisory.model.ts";
export type { SelfLibraryRecord } from "./models/self-library.model.ts";
export {
	SELF_LIBRARY_PICK_KINDS,
	SelfLibrary,
} from "./models/self-library.model.ts";
export type { SharedStackRecord } from "./models/shared-stack.model.ts";
export { SharedStack } from "./models/shared-stack.model.ts";
export type { ShowcaseProjectRecord } from "./models/showcase-project.model.ts";
export { ShowcaseProject } from "./models/showcase-project.model.ts";
export { SocialDispatch } from "./models/social-dispatch.model.ts";
export { SocialLinkState } from "./models/social-link-state.model.ts";
export { Sponsorship } from "./models/sponsorship.model.ts";
export { Subscription } from "./models/subscription.model.ts";
export type { TodoGithubRecord } from "./models/todo-github.model.ts";
export { TodoGithub } from "./models/todo-github.model.ts";
export type { TodoItemRecord } from "./models/todo-item.model.ts";
export { TodoItem } from "./models/todo-item.model.ts";
export { ToolRequest } from "./models/tool-request.model.ts";
export type { TregSocialPlatform } from "./models/treg-config.model.ts";
export {
	TREG_SOCIAL_PLATFORMS,
	TregConfig,
} from "./models/treg-config.model.ts";
export { TrendingCandidate } from "./models/trending-candidate.model.ts";
export {
	UPDATE_REQUEST_REASONS,
	UpdateRequest,
} from "./models/update-request.model.ts";
export type { UsageDayRecord } from "./models/usage-day.model.ts";
export { UsageDay } from "./models/usage-day.model.ts";
export { UserBlock } from "./models/user-block.model.ts";
export { View } from "./models/view.model.ts";
export { Waitlist } from "./models/waitlist.model.ts";
export {
	bootstrapPg,
	connectPg,
	deleteEntryChunks,
	embeddedEntryIds,
	getCachedQueryEmbedding,
	hasEntryVectors,
	searchByVector,
	setCachedQueryEmbedding,
	upsertChunks,
	upsertEmbedding,
} from "./pg.ts";
export type {
	AttributionResult,
	DeviceSignal,
	ReferralRecord,
	ReferralStore,
	ReferralUser,
	RewardClaim,
} from "./referrals.ts";
export {
	attributeSignup,
	claimReferralReward,
	ensureReferralCode,
	hashReferralSignal,
	isReferredAndUnpaid,
	listDueReferrals,
	mongoReferralStore,
	REFERRAL_CLAIM_WINDOW_HOURS,
	recordReferredOrderPaid,
	recordReferredOrderRefunded,
	referralCodeExists,
	rejectReferral,
	releaseReferralReward,
	requestAddress,
} from "./referrals.ts";
