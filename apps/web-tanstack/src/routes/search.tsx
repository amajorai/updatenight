import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Button } from "@updatenight/ui/components/button";
import { EntryCard } from "@updatenight/ui/components/entry-card";
import { Grid } from "@updatenight/ui/components/grid";
import { Input } from "@updatenight/ui/components/input";
import { UpgradeCard } from "@updatenight/ui/components/upgrade-card";
import { authMiddleware } from "@/middleware/auth";
import { parseAsString, useQueryState } from "nuqs";
import { useEffect, useState } from "react";

type SearchEntry = {
	_id: string;
	kind: "tool" | "skill" | "mcp";
	slug: string;
	name: string;
	tagline: string;
	pricing: "free" | "freemium" | "paid" | "open-source" | "unknown";
	categories: string[];
	ogImage?: string;
	sponsored: boolean;
	featured: boolean;
};

type ApiSearchItem = {
	entryId: string;
	score: number;
	kind: string;
	slug: string;
	name: string;
	tagline: string;
	categories: string[];
	tags?: string[];
	pricing: string;
	ogImage?: string;
	status: string;
};

type ApiSearchResponse =
	| { blurred: true; count: number }
	| { items: ApiSearchItem[]; total: number; query: string; blurred: boolean };

const doSearch = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.inputValidator((data: { q: string; kind?: string }) => data)
	.handler(async ({ data, context }) => {
		if (!data.q.trim()) {
			return { items: [] as SearchEntry[], blurred: false, query: "" };
		}
		try {
			const cookieHeader = context.headers.get("cookie") ?? "";

			const body: Record<string, unknown> = { q: data.q };
			if (data.kind) {
				body.kind = data.kind;
			}

			const res = await fetch(
				`${process.env.VITE_SERVER_URL ?? ""}/api/search`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Origin: new URL(process.env.VITE_SERVER_URL ?? "http://localhost:3000").origin,
						...(cookieHeader ? { cookie: cookieHeader } : {}),
					},
					body: JSON.stringify(body),
				},
			);

			if (!res.ok) {
				return { items: [] as SearchEntry[], blurred: false, query: data.q };
			}

			const json = (await res.json()) as ApiSearchResponse;

			if ("blurred" in json && json.blurred) {
				return { items: [] as SearchEntry[], blurred: true, query: data.q };
			}

			const full = json as {
				items: ApiSearchItem[];
				total: number;
				query: string;
				blurred: boolean;
			};

			const items: SearchEntry[] = full.items.map((e) => ({
				_id: e.entryId,
				kind: e.kind as "tool" | "skill" | "mcp",
				slug: e.slug,
				name: e.name,
				tagline: e.tagline,
				pricing: e.pricing as
					| "free"
					| "freemium"
					| "paid"
					| "open-source"
					| "unknown",
				categories: e.categories,
				ogImage: e.ogImage,
				sponsored: false,
				featured: false,
			}));

			return { items, blurred: false, query: data.q };
		} catch {
			return { items: [] as SearchEntry[], blurred: false, query: data.q };
		}
	});

export const Route = createFileRoute("/search")({
	validateSearch: (s: Record<string, unknown>) => ({
		q: (s.q as string) ?? "",
		kind: s.kind as string | undefined,
	}),
	loaderDeps: ({ search }) => ({ q: search.q, kind: search.kind }),
	loader: ({ deps }) =>
		deps.q
			? doSearch({ data: { q: deps.q, kind: deps.kind } })
			: Promise.resolve({
					items: [] as SearchEntry[],
					blurred: false,
					query: "",
				}),
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData?.query
					? `"${loaderData.query}" — Update Night Search`
					: "Search — Update Night",
			},
		],
	}),
	component: SearchPage,
});

function renderResults({
	blurred,
	items,
	query,
	onUpgrade,
}: {
	blurred: boolean;
	items: SearchEntry[];
	query: string;
	onUpgrade: () => void;
}) {
	if (blurred) {
		return (
			<UpgradeCard
				matchCount={items.length}
				onUpgrade={onUpgrade}
				resetTime="00:00"
			/>
		);
	}
	if (items.length > 0) {
		return (
			<Grid cols={3}>
				{items.map((entry) => (
					<EntryCard entry={entry} key={entry._id} />
				))}
			</Grid>
		);
	}
	if (query) {
		return (
			<div className="py-16 text-center text-sm text-foreground/40">
				No results for &quot;{query}&quot;. Try different keywords.
			</div>
		);
	}
	return (
		<div className="py-16 text-center text-sm text-foreground/40">
			Enter a search term above.
		</div>
	);
}

function SearchPage() {
	const { items, blurred, query } = Route.useLoaderData();
	const navigate = useNavigate();
	const [urlQ] = useQueryState("q", parseAsString.withDefault(""));
	const [input, setInput] = useState(query);

	useEffect(() => {
		setInput(urlQ);
	}, [urlQ]);

	function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		if (!input.trim()) return;
		navigate({ to: "/search", search: { q: input.trim(), kind: undefined } });
	}

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<form className="mb-2 flex gap-2" onSubmit={handleSubmit}>
				<Input
					className="flex-1"
					inputSize="lg"
					onChange={(e) => setInput(e.target.value)}
					placeholder="Search tools, skills, MCP servers..."
					type="search"
					value={input}
				/>
				<Button disabled={!input.trim()} size="lg" type="submit">
					Search
				</Button>
			</form>
			{query && (
				<p className="mb-8 text-foreground/40 text-xs">
					{items.length} result{items.length === 1 ? "" : "s"} for{" "}
					<span className="text-foreground/70">&quot;{query}&quot;</span>
				</p>
			)}

			{renderResults({
				blurred,
				items,
				query,
				onUpgrade: () => navigate({ to: "/pricing" }),
			})}
		</div>
	);
}
