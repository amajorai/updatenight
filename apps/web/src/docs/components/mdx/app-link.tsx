import defaultMdxComponents from "fumadocs-ui/mdx";
import type { ComponentProps, FC } from "react";

import { inAppPath } from "@/src/docs/lib/in-app-path";
import { appUrl } from "@/src/docs/lib/shared";

type LinkComponent = FC<ComponentProps<"a">>;

/**
 * Wraps a docs link so a link to the app is a path on this same site: it
 * opens in place, signed in. fumadocs opens only other sites in a new tab.
 */
export function withAppPaths(Link: LinkComponent): LinkComponent {
	return function AppPathLink({ href, ...props }) {
		return <Link {...props} href={href ? inAppPath(href, appUrl) : href} />;
	};
}

/** The default docs link, with links to the app made into paths. */
export const AppLink = withAppPaths(defaultMdxComponents.a as LinkComponent);
