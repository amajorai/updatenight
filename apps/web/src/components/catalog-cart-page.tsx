"use client";

import { Button, buttonVariants } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { EmptyState } from "@updatenight/ui/components/empty";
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
import { useEffect, useMemo, useState } from "react";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import { PageHeader } from "@/src/components/page-header";
import { PageShell } from "@/src/components/page-shell";
import { ShareStackAction } from "@/src/components/stacks/share-stack-action";
import { SharedStacksSection } from "@/src/components/stacks/shared-stacks-section";
import { useSharedStacks } from "@/src/components/stacks/use-shared-stacks";
import {
	buildCatalogCartPrompt,
	type CatalogCartItem,
	MAX_CART_INSTRUCTIONS_LENGTH,
	MAX_CART_ITEM_INSTRUCTIONS_LENGTH,
} from "@/src/lib/catalog-cart";
import { sharedStackItemsFromCart } from "@/src/lib/shared-stacks";
import { DOCS_URL, SITE_URL } from "@/src/lib/site";

const KIND_LABELS: Record<CatalogCartItem["kind"], string> = {
	component: "Component",
	"component-library": "Component library",
	mcp: "MCP server",
	skill: "Skill",
	tool: "Tool",
};
const CART_GUIDE_URL = `${DOCS_URL}/docs/user-guide/cart`;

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
	const [siteUrl, setSiteUrl] = useState(SITE_URL);
	const shared = useSharedStacks();
	// What sharing passes on: the selected items, without any instructions.
	const shareItems = useMemo(() => sharedStackItemsFromCart(items), [items]);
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
		<PageShell>
			<PageHeader
				actions={
					items.length > 0 ? (
						<Button
							className="text-muted-foreground"
							onClick={clearCart}
							size="sm"
							type="button"
							variant="ghost"
						>
							<Trash2 aria-hidden="true" className="size-3.5" />
							Clear stack
						</Button>
					) : undefined
				}
				className="mb-7"
				subtitle="Collect tools and components, then make a prompt for your coding agent."
				title="Stack"
			/>

			{!hydrated && (
				<div
					aria-live="polite"
					className="rounded-2xl bg-frame px-6 py-12 text-center text-[14px] text-foreground/55"
				>
					Loading your stack...
				</div>
			)}
			<div hidden={!hydrated}>
				{items.length === 0 ? (
					<EmptyState
						action={
							<Link
								className={buttonVariants({ size: "sm" })}
								href="/directory"
							>
								<FolderOpen aria-hidden="true" className="size-3.5" />
								Browse directory
							</Link>
						}
						description="Add tools, skills, MCP servers, component libraries, or individual components from the directory."
						icon={<ShoppingCart aria-hidden="true" className="size-5" />}
						title="Your stack is empty"
					/>
				) : (
					<div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
						<section aria-label="Stack items" className="min-w-0">
							<div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-1">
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
							<div className="rounded-2xl bg-frame p-5">
								<div className="flex items-start justify-between gap-3">
									<div>
										<h2 className="font-medium text-[15px] tracking-[-0.01em]">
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
									Add instructions for the whole stack
								</label>
								{projectInstructionsEnabled && (
									<Textarea
										aria-label="Instructions for the whole stack"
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
								<div className="mt-5">
									<ShareStackAction
										items={shareItems}
										onCreated={(stack) =>
											shared.setStacks((current) => [stack, ...current])
										}
										ownerName={shared.ownerName}
										ready={shared.ready}
										signedIn={shared.signedIn}
									/>
								</div>
								<a
									className="mt-4 flex items-center justify-center gap-1 text-muted-foreground text-xs underline-offset-4 hover:text-foreground hover:underline"
									href={CART_GUIDE_URL}
									rel="noopener noreferrer"
									target="_blank"
								>
									How the stack works
									<ArrowUpRight aria-hidden="true" className="size-3" />
								</a>
							</div>
						</aside>
					</div>
				)}
				<SharedStacksSection
					className="mt-12"
					onChange={shared.setStacks}
					selected={shareItems}
					stacks={shared.stacks}
				/>
			</div>

			<Credenza onOpenChange={setPreviewOpen} open={previewOpen}>
				<CredenzaContent className="gap-4 sm:max-w-2xl">
					<CredenzaHeader>
						<CredenzaTitle>Prompt preview</CredenzaTitle>
						<CredenzaDescription>
							Only selected stack items appear in this prompt.
						</CredenzaDescription>
					</CredenzaHeader>
					<Textarea
						aria-label="Generated stack prompt"
						className="min-h-72 rounded-xl text-[13px] leading-relaxed"
						readOnly
						value={prompt}
					/>
					<CredenzaFooter>
						<Button onClick={copyPrompt} type="button">
							<Clipboard aria-hidden="true" className="size-4" />
							Copy prompt
						</Button>
					</CredenzaFooter>
				</CredenzaContent>
			</Credenza>
		</PageShell>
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
		<article className="rounded-2xl bg-frame p-4 transition-colors hover:bg-frame-hover sm:p-5">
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
						<span className="inline-flex h-6 items-center rounded-full bg-background px-2.5 font-medium text-[11.5px] text-foreground">
							{KIND_LABELS[item.kind]}
						</span>
						<Link
							className="truncate font-medium text-[15px] tracking-[-0.01em] hover:underline"
							href={item.href}
						>
							{item.name}
						</Link>
					</div>
					<p className="mt-1.5 text-[13px] text-foreground/55 leading-relaxed">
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
					Remove from stack
				</Button>
			</div>
		</article>
	);
}
