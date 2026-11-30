import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { communityEventRoutes } from "./community-event-routes.ts";
import { communityFeedRoutes } from "./community-feed-routes.ts";
import { communityProfileRoutes } from "./community-profile-routes.ts";
import { communityProjectRoutes } from "./community-project-routes.ts";

const community = new Hono<AppEnv>();

// Each group is a sub-router mounted at "/" in the original registration
// order: feed, projects and talent, profile and people, events. Every route
// keeps its own guards and validators inside its group module.
community.route("/", communityFeedRoutes);
community.route("/", communityProjectRoutes);
community.route("/", communityProfileRoutes);
community.route("/", communityEventRoutes);

export { community };
