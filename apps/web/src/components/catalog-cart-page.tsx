"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { Textarea } from "@updatenight/ui/components/textarea";
import {
	ArrowUpRight,
	Check,
	Clipboard,
	FolderOpen,
	Plus,
	ShoppingCart,
	Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import {
	buildCatalogCartPrompt,
	type CatalogCartItem,
	MAX_CART_INSTRUCTIONS_LENGTH,
	MAX_CART_ITEM_INSTRUCTIONS_LENGTH,
} from "@/src/lib/catalog-cart";

const KIND_LABELS: Record<CatalogCartItem["kind"], string> = {
	component: "Component",
	"component-library": "Component library",
	mcp: "MCP server",
	skill: "Skill",
	tool: "Tool",
};
const TRAILING_SLASHES = /\/+$/u;
const CART_GUIDE_URL = process.env.NEXT_PUBLIC_DOCS_URL
	? `${process.env.NEXT_PUBLIC_DOCS_URL.replace(TRAILING_SLASHES, "")}/docs/user-guide/cart`
	: undefined;

export function CatalogCartPage() {
	const {
		clearCart,
		items,
		hydrated,
		projectInstructions,
		projectInstructionsEnabled,
		removeItem,
		selectAll,
		setItemInstructions,
		setItemSelected,
		setProjectInstructions,
		setProjectInstructionsEnabled,
	} = useCatalogCart();
	const [instructionsOpen, setInstructionsOpen] = useState<Set<string>>(
		() => new Set()
	);
	const [previewOpen, setPreviewOpen] = useState(false);
	const [copied, setCopied] = useState(false);
	const [copyError, setCopyError] = useState(false);
	const [siteUrl, setSiteUrl] = useState("https://updatenight.com");
	const selectedCount = items.filter((item) => item.selected).length;
	const allSelected = items.length > 0 && selectedCount === items.length;
	const prompt = buildCatalogCartPrompt({
		items,
		projectInstructions: projectInstructionsEnabled ? projectInstructions : "",
		siteUrl,
	});

	useEffect(() => setSiteUrl(window.location.origin), []);

	async function copyPrompt() {
		setCopied(false);
		setCopyError(false);
		try {
			await navigator.clipboard.writeText(prompt);
			setCopied(true);
		} catch {
			setCopyError(true);
			setPreviewOpen(true);
		}
	}

	function toggleItemInstructions(id: string) {
		setInstructionsOpen((current) => {
			const next = new Set(current);
			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}
			return next;
		});
	}

	return (
		<div className="container mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
			<div className="mb-7 flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className="mb-2 text-muted-foreground text-xs uppercase tracking-[0.18em]">
						Directory
					</p>
					<h1 className="font-semibold text-3xl tracking-tight">Cart</h1>
					<p className="mt-2 text-muted-foreground text-sm">
						Collect tools and components, then make a prompt for your coding
						agent.
					</p>
				</div>
				{items.length > 0 && (
					<Button
						className="text-muted-foreground"
						onClick={clearCart}
						size="sm"
						type="button"
						variant="ghost"
					>
						<Trash2 aria-hidden="true" className="size-3.5" />
						Clear cart
					</Button>
				)}
			</div>

			{!hydrated && (
				<div
					aria-live="polite"
					className="rounded-2xl border border-border bg-card/50 px-6 py-12 text-center text-muted-foreground text-sm"
				>
					Loading your cart...
				</div>
			)}
			<div hidden={!hydrated}>
				{items.length === 0 ? (
					<div className="rounded-2xl border border-border border-dashed bg-card/50 px-6 py-16 text-center">
						<div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl border border-border bg-background">
							<ShoppingCart
								aria-hidden="true"
								className="size-5 text-muted-foreground"
							/>
						</div>
						<h2 className="font-semibold text-lg">Your cart is empty</h2>
						<p className="mx-auto mt-2 max-w-md text-muted-foreground text-sm">
							Add tools, skills, MCP servers, component libraries, or individual
							components from the directory.
						</p>
						<Button
							className="mt-5"
							render={<Link href="/directory" />}
							size="sm"
						>
							<FolderOpen aria-hidden="true" className="size-3.5" />
							Browse directory
						</Button>
					</div>
				) : (
					<div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
						<section aria-label="Cart items" className="min-w-0">
							<div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-border/70 border-b px-1 pb-3">
								<p aria-live="polite" className="text-muted-foreground text-sm">
									<span className="font-medium text-foreground">
										{selectedCount}
									</span>{" "}
									selected <span className="text-foreground/30">/</span>{" "}
									{items.length} item
									{items.length === 1 ? "" : "s"}
								</p>
								<Button
									onClick={() => selectAll(!allSelected)}
									size="sm"
									type="button"
									variant="ghost"
								>
									{allSelected ? "Deselect all" : "Select all"}
								</Button>
							</div>

							<div className="flex flex-col gap-3">
								{items.map((item) => (
									<CartItemCard
										instructionsOpen={instructionsOpen.has(item.id)}
										item={item}
										key={item.id}
										onInstructionsChange={(value) =>
											setItemInstructions(item.id, value)
										}
										onInstructionsToggle={() => toggleItemInstructions(item.id)}
										onRemove={() => removeItem(item.id)}
										onSelectedChange={(selected) =>
											setItemSelected(item.id, selected)
										}
									/>
								))}
							</div>
						</section>

						<aside className="lg:sticky lg:top-6">
							<div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
								<div className="flex items-start justify-between gap-3">
									<div>
										<h2 className="font-semibold text-base">
											Ready for your agent
										</h2>
										<p className="mt-1 text-muted-foreground text-xs">
											{selectedCount} selected
										</p>
									</div>
									<Clipboard
										aria-hidden="true"
										className="mt-0.5 size-4 text-muted-foreground"
									/>
								</div>

								<label className="mt-5 flex cursor-pointer items-center gap-2.5 text-muted-foreground text-sm">
									<input
										checked={projectInstructionsEnabled}
										className="size-4 accent-primary"
										onChange={(event) =>
											setProjectInstructionsEnabled(event.target.checked)
										}
										type="checkbox"
									/>
									Add instructions for the whole cart
								</label>
								{projectInstructionsEnabled && (
									<Textarea
										aria-label="Instructions for the whole cart"
										className="mt-3 min-h-24 rounded-xl text-sm"
										maxLength={MAX_CART_INSTRUCTIONS_LENGTH}
										onChange={(event) =>
											setProjectInstructions(event.target.value)
										}
										placeholder="For example, use the existing design system and keep the changes focused."
										value={projectInstructions}
									/>
								)}

								<Button
									className="mt-5 w-full"
									disabled={selectedCount === 0}
									onClick={copyPrompt}
									type="button"
								>
									{copied ? (
										<Check aria-hidden="true" className="size-4" />
									) : (
										<Clipboard aria-hidden="true" className="size-4" />
									)}
									{copied ? "Copied" : "Copy prompt"}
								</Button>
								<Button
									className="mt-2 w-full"
									disabled={selectedCount === 0}
									onClick={() => {
										setCopyError(false);
										setPreviewOpen(true);
									}}
									type="button"
									variant="outline"
								>
									Preview prompt
								</Button>
								{copyError && (
									<p className="mt-2 text-destructive text-xs" role="status">
										Clipboard access failed. Copy the prompt from the preview
										instead.
									</p>
								)}
								{CART_GUIDE_URL && (
									<a
										className="mt-4 flex items-center justify-center gap-1 text-muted-foreground text-xs underline-offset-4 hover:text-foreground hover:underline"
										href={CART_GUIDE_URL}
										rel="noopener noreferrer"
										target="_blank"
									>
										How the cart works
										<ArrowUpRight aria-hidden="true" className="size-3" />
									</a>
								)}
							</div>
						</aside>
					</div>
				)}
			</div>

			<Dialog onOpenChange={setPreviewOpen} open={previewOpen}>
				<DialogContent className="gap-4 sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>Prompt preview</DialogTitle>
						<DialogDescription>
							Only selected cart items appear in this prompt.
						</DialogDescription>
					</DialogHeader>
					<Textarea
						aria-label="Generated cart prompt"
						className="min-h-72 rounded-xl font-mono text-xs leading-relaxed"
						readOnly
						value={prompt}
					/>
					<DialogFooter>
						<Button onClick={copyPrompt} type="button">
							<Clipboard aria-hidden="true" className="size-4" />
							Copy prompt
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}

function CartItemCard({
	item,
	instructionsOpen,
	onInstructionsChange,
	onInstructionsToggle,
	onRemove,
	onSelectedChange,
}: {
	instructionsOpen: boolean;
	item: CatalogCartItem;
	onInstructionsChange: (value: string) => void;
	onInstructionsToggle: () => void;
	onRemove: () => void;
	onSelectedChange: (selected: boolean) => void;
}) {
	const showInstructions = instructionsOpen || Boolean(item.instructions);

	return (
		<article className="rounded-2xl border border-border bg-card/70 p-4 transition-colors hover:border-foreground/15 sm:p-5">
			<div className="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 gap-y-4 sm:grid-cols-[20px_minmax(0,1fr)_auto] sm:items-start">
				<input
					aria-label={`Select ${item.name}`}
					checked={item.selected}
					className="mt-1 size-4 accent-primary"
					onChange={(event) => onSelectedChange(event.target.checked)}
					type="checkbox"
				/>
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<span className="rounded-full border border-border bg-background px-2 py-0.5 font-medium text-[10px] text-muted-foreground uppercase tracking-wide">
							{KIND_LABELS[item.kind]}
						</span>
						<Link
							className="truncate font-semibold text-sm tracking-tight hover:underline"
							href={item.href}
						>
							{item.name}
						</Link>
					</div>
					<p className="mt-1.5 text-muted-foreground text-xs leading-relaxed">
						{item.tagline}
					</p>
					<div className="mt-3 flex flex-wrap items-center gap-2">
						<Button
							className="h-7 px-2 text-muted-foreground text-xs"
							onClick={onInstructionsToggle}
							size="sm"
							type="button"
							variant="ghost"
						>
							<Plus aria-hidden="true" className="size-3" />
							{showInstructions ? "Hide instructions" : "Add instructions"}
						</Button>
					</div>
					{showInstructions && (
						<Textarea
							aria-label={`Instructions for ${item.name}`}
							className="mt-2 min-h-20 rounded-xl text-sm"
							maxLength={MAX_CART_ITEM_INSTRUCTIONS_LENGTH}
							onChange={(event) => onInstructionsChange(event.target.value)}
							placeholder="Add a note for your coding agent about this item."
							value={item.instructions}
						/>
					)}
				</div>
				<Button
					className="col-start-2 w-full sm:col-start-auto sm:w-auto"
					onClick={onRemove}
					size="sm"
					type="button"
					variant="outline"
				>
					<ShoppingCart aria-hidden="true" className="size-3.5" />
					Remove from cart
				</Button>
			</div>
		</article>
	);
}
