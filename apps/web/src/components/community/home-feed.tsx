"use client";

import dynamic from "next/dynamic";

/**
 * The feed as the home page shows it, in files of its own. A link to the home
 * page stands on every page, and the browser gets the files of a linked page
 * ahead of time: without this split every page would download the whole feed
 * and the picture viewer. The server still draws the feed into the page.
 */
export const HomeFeed = dynamic(() =>
	import("./feed-client").then((module) => module.FeedClient)
);
