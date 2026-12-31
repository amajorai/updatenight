import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { communityArticleRoutes } from "./community-article-routes.ts";
import { communityDraftRoutes } from "./community-draft-routes.ts";
import { communityEventRoutes } from "./community-event-routes.ts";
import { communityFeedRoutes } from "./community-feed-routes.ts";
import { communityHistoryRoutes } from "./community-history-routes.ts";
import { communityItemRoutes } from "./community-item-routes.ts";
import { communityLiveCountRoutes } from "./community-live-counts.ts";
import { communityMapRoutes } from "./community-map-routes.ts";
import { communityPersonRoutes } from "./community-person-routes.ts";
import { communityPhotoRoutes } from "./community-photo-routes.ts";
import { communityProfileRoutes } from "./community-profile-routes.ts";
import { communityProjectDomainRoutes } from "./community-project-domain-routes.ts";
import { communityProjectRoutes } from "./community-project-routes.ts";
import { communityQuickSearchRoutes } from "./community-quick-search.ts";
import { communityReactionRoutes } from "./community-reaction-routes.ts";
import { communitySectionRoutes } from "./community-section-routes.ts";
import { profileImportRoutes } from "./profile-import-routes.ts";

const community = new Hono<AppEnv>();

// Each group is a sub-router mounted at "/" in the original registration
// order: feed, projects and talent, profile and people, events. Every route
// keeps its own guards and validators inside its group module.
community.route("/", communityFeedRoutes);
// Emoji reactions, and the author's switch for them.
community.route("/", communityReactionRoutes);
// Photos of posts, and changes to a post by its author.
community.route("/", communityPhotoRoutes);
// The earlier versions of a post.
community.route("/", communityHistoryRoutes);
community.route("/", communityProjectRoutes);
// The proof of a project's domain, which its owner makes and checks.
community.route("/", communityProjectDomainRoutes);
community.route("/", communityProfileRoutes);
// The rest of each tab of a person's page.
community.route("/", communityPersonRoutes);
// Suggestions for a profile from GitHub, links or a resume, and the projects
// a member picked from them.
community.route("/", profileImportRoutes);
community.route("/", communityMapRoutes);
community.route("/", communityEventRoutes);
// Likes and replies on the news and catalog rows of the feed.
community.route("/", communityItemRoutes);
// The live like and reply counts of the rows on screen.
community.route("/", communityLiveCountRoutes);
// How many real entries each section has, for search and the nav.
community.route("/", communitySectionRoutes);
// The search of the composer: posts, replies, people and projects.
community.route("/", communityQuickSearchRoutes);
// The posts a member saved to finish later, which only they can read.
community.route("/", communityDraftRoutes);
// Long-form articles, each with its post in the feed.
community.route("/", communityArticleRoutes);

export { community };
