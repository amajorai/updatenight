import {
	SHARED_STACK_ID_PATTERN,
	type SharedStack,
} from "@updatenight/types/stack";
import { notFound } from "next/navigation";
import { isNotFoundError } from "@/src/lib/api-error";
import { publicFetch } from "@/src/lib/public-api";
import { stackItemCount } from "@/src/lib/shared-stacks";
import { ogLogoHosts } from "../../og-facts";
import { loadOgLogo } from "../../og-logo";
import { renderOg } from "../../og-render";
import { OG_STACK_TILES, OgStack } from "../../og-templates-stack";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// A stack's title and items can change, so its card is always drawn from
// what the API says now, never from a kept answer.
export const revalidate = 0;

/** What the card reads of an item's catalog entry: its maker's logo. */
type OgStackData = SharedStack<{ brand?: { logo?: string } | null }>;

async function fetchOgStack(id: string): Promise<OgStackData | null> {
	if (!SHARED_STACK_ID_PATTERN.test(id)) {
		return null;
	}
	try {
		return await publicFetch<OgStackData>(`/api/stacks/${id}`, { revalidate });
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}

export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ id: string }> }
) {
	const { id } = await params;
	const stack = await fetchOgStack(id);
	if (!stack) {
		notFound();
	}

	const hosts = ogLogoHosts();
	const items = await Promise.all(
		stack.items.slice(0, OG_STACK_TILES).map(async (item) => ({
			id: item.entryId,
			logo: await loadOgLogo(item.entry?.brand?.logo, hosts),
			name: item.name,
		}))
	);

	return renderOg(
		<OgStack
			count={stackItemCount(
				stack.items.length + (stack.known?.elsewhere.length ?? 0)
			)}
			items={items}
			owner={stack.owner.name}
			seed={id}
			title={stack.title}
		/>
	);
}
