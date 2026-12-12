import { adsFlagOn } from "@updatenight/config/ads";

/**
 * The docs say what makers can buy only while the advertising plans are on
 * (NEXT_PUBLIC_ADS_ENABLED, the same switch as the web app's ads-flag).
 * A page wraps that part in <AdsOnly>...</AdsOnly>. At build time this remark
 * plugin unwraps the block while the plans are on, so its headings join the
 * table of contents, and drops it while they are off, so the page, its
 * search entries and its Markdown copy (llms.txt) never mention them.
 */

export const ADS_ONLY_TAG = "AdsOnly";

interface MdNode {
	children?: MdNode[];
	name?: unknown;
	type?: string;
}

function isAdsOnly(node: MdNode): boolean {
	return (
		(node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
		node.name === ADS_ONLY_TAG
	);
}

function keepOrDrop(node: MdNode, ads: boolean): void {
	if (!node.children) {
		return;
	}
	node.children = node.children.flatMap((child) => {
		keepOrDrop(child, ads);
		if (!isAdsOnly(child)) {
			return [child];
		}
		return ads ? (child.children ?? []) : [];
	});
}

export function remarkAdsOnly(
	options: { ads?: boolean } = {}
): (tree: MdNode) => void {
	const ads = options.ads ?? adsFlagOn(process.env.NEXT_PUBLIC_ADS_ENABLED);
	return (tree: MdNode) => {
		keepOrDrop(tree, ads);
	};
}
