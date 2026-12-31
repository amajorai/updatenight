"use client";

import type { SharedStackSummary } from "@updatenight/types/stack";
import { Checkbox } from "@updatenight/ui/components/checkbox";
import {
	Credenza,
	CredenzaBody,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { EmptyState } from "@updatenight/ui/components/empty";
import { Textarea } from "@updatenight/ui/components/textarea";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, Copy, Layers, Minus, Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useCatalogCart } from "@/src/components/catalog-cart-provider";
import {
	PRIMARY_ACTION,
	QUIET_LINK,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { NetworkLayout } from "@/src/components/network-layout";
import { ShareStackAction } from "@/src/components/stacks/share-stack-action";
import { SharedStacksSection } from "@/src/components/stacks/shared-stacks-section";
import { LogoTile } from "@/src/components/stacks/stack-card";
import { StacksHeader } from "@/src/components/stacks/stacks-header";
import { StacksRail } from "@/src/components/stacks/stacks-rail";
import { useSharedStacks } from "@/src/components/stacks/use-shared-stacks";
import { YourStackSkeleton } from "@/src/components/stacks/your-stack-skeleton";
import {
	buildCatalogCartPrompt,
	type CatalogCartItem,
	MAX_CART_INSTRUCTIONS_LENGTH,
	MAX_CART_ITEM_INSTRUCTIONS_LENGTH,
} from "@/src/lib/catalog-cart";
import {
	isNoteOpen,
	isPromptCopied,
	sharedStackItemsFromCart,
} from "@/src/lib/shared-stacks";
import { SITE_URL } from "@/src/lib/site";
import { STACKS_GUIDE_PATH, STACKS_PATH } from "@/src/lib/stack-redirects";

const KIND_LABELS: Record<CatalogCartItem["kind"], string> = {
	component: "Component",
	"component-library": "Component library",
	mcp: "MCP server",
	skill: "Skill",
	tool: "Tool",
};

const PANEL_HEADING = "font-medium text-[15px] tracking-[-0.01em]";

/** Your stack: the tools you picked, the prompt they make, and sharing. */
export function YourStack() {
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
	// The notes opened or closed by hand; the others show when they have text.
	const [notesOpen, setNotesOpen] = useState<ReadonlyMap<string, boolean>>(
		() => new Map()
	);
	const [previewOpen, setPreviewOpen] = useState(false);
	// The prompt on the clipboard, so a changed one is not called copied.
	const [copiedPrompt, setCopiedPrompt] = useState<string | null>(null);
	const [copyError, setCopyError] = useState(false);
	const [siteUrl, setSiteUrl] = useState(SITE_URL);
	const shared = useSharedStacks();
	// What sharing passes on: the selected items, without any notes.
	const shareItems = useMemo(() => sharedStackItemsFromCart(items), [items]);
	const selectedCount = items.filter((item) => item.selected).length;
	const allSelected = items.length > 0 && selectedCount === items.length;
	const nothingSelected = selectedCount === 0;
	const prompt = buildCatalogCartPrompt({
		items,
		projectInstructions: projectInstructionsEnabled ? projectInstructions : "",
		siteUrl,
	});

	useEffect(() => setSiteUrl(window.location.origin), []);

	async function copyPrompt() {
		setCopiedPrompt(null);
		setCopyError(false);
		try {
			await navigator.clipboard.writeText(prompt);
			setCopiedPrompt(prompt);
		} catch {
			setCopyError(true);
			setPreviewOpen(true);
		}
	}

	function openPreview() {
		setCopyError(false);
		setPreviewOpen(true);
	}

	function setNoteOpen(id: string, open: boolean) {
		setNotesOpen((current) =>
			current.get(id) === open ? current : new Map(current).set(id, open)
		);
	}

	const shareProps = {
		items: shareItems,
		onCreated: (stack: SharedStackSummary) =>
			shared.setStacks((current) => [
				stack,
				...current.filter(({ id }) => id !== stack.id),
			]),
		ownerName: shared.ownerName,
		ready: shared.ready,
		signedIn: shared.signedIn,
	};
	const copied = isPromptCopied(copiedPrompt, prompt);
	const copyLabel = copied ? "Copied" : "Copy prompt";
	const copyIcon = copied ? (
		<Check aria-hidden="true" className="size-4" />
	) : (
		<Copy aria-hidden="true" className="size-4" />
	);

	return (
		<NetworkLayout active="stacks" rightRail={<StacksRail />}>
			<StacksHeader
				current="yours"
				subtitle="The tools you picked, ready to hand to your coding agent or share."
			/>

			<div className="mt-8">
				{hydrated ? null : <YourStackSkeleton />}
				<div hidden={!hydrated}>
					{items.length === 0 ? (
						<EmptyState
							action={
								<div className="flex flex-wrap justify-center gap-2">
									<Link className={PRIMARY_ACTION} href="/directory">
										Browse the directory
									</Link>
									<Link className={SECONDARY_ACTION} href={STACKS_PATH}>
										See all stacks
									</Link>
								</div>
							}
							description="Add tools, skills, MCP servers and components from the directory, or start from someone's stack."
							icon={<Layers aria-hidden="true" className="size-5" />}
							title="Your stack is empty"
						/>
					) : (
						<div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
							<section aria-label="Your stack items" className="min-w-0">
								<div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
									<p
										aria-live="polite"
										className="text-[13.5px] text-foreground/60"
									>
										<span className="font-medium text-foreground">
											{selectedCount}
										</span>{" "}
										of {items.length} selected
									</p>
									<div className="flex items-center gap-4">
										<button
											className={cn(
												QUIET_LINK,
												"disabled:opacity-50 lg:hidden"
											)}
											disabled={nothingSelected}
											onClick={openPreview}
											type="button"
										>
											Preview prompt
										</button>
										<button
											className={QUIET_LINK}
											onClick={() => selectAll(!allSelected)}
											type="button"
										>
											{allSelected ? "Deselect all" : "Select all"}
										</button>
									</div>
								</div>

								<ul className="flex flex-col gap-3">
									{items.map((item) => {
										const noteOpen = isNoteOpen(
											notesOpen.get(item.id),
											item.instructions
										);
										return (
											<li key={item.id}>
												<StackItemRow
													item={item}
													noteOpen={noteOpen}
													onNoteChange={(value) => {
														// The box stays while its text is replaced.
														setNoteOpen(item.id, true);
														setItemInstructions(item.id, value);
													}}
													onNoteToggle={() => setNoteOpen(item.id, !noteOpen)}
													onRemove={() => removeItem(item.id)}
													onSelectedChange={(selected) =>
														setItemSelected(item.id, selected)
													}
												/>
											</li>
										);
									})}
								</ul>

								<div className="mt-4 px-1">
									<button
										className={QUIET_LINK}
										onClick={clearCart}
										type="button"
									>
										Clear stack
									</button>
								</div>
							</section>

							<aside
								aria-label="Use your stack"
								className="hidden rounded-2xl bg-frame p-5 lg:sticky lg:top-6 lg:block"
							>
								<h2 className={PANEL_HEADING}>Use it</h2>
								<div className="mt-3 flex flex-col gap-2">
									<button
										className={cn(PRIMARY_ACTION, "w-full")}
										disabled={nothingSelected}
										onClick={copyPrompt}
										type="button"
									>
										{copyIcon}
										{copyLabel}
									</button>
									<button
										className={cn(SECONDARY_ACTION, "w-full bg-background")}
										disabled={nothingSelected}
										onClick={openPreview}
										type="button"
									>
										Preview prompt
									</button>
								</div>
								{copyError && <CopyError />}
								<StackNote
									enabled={projectInstructionsEnabled}
									onEnabledChange={setProjectInstructionsEnabled}
									onValueChange={setProjectInstructions}
									value={projectInstructions}
								/>

								<div className="mt-5 border-foreground/10 border-t pt-5">
									<h2 className={PANEL_HEADING}>Share</h2>
									<div className="mt-3">
										<ShareStackAction
											className="bg-background"
											{...shareProps}
										/>
									</div>
								</div>
								<Link
									className={cn(QUIET_LINK, "mt-5 flex justify-center")}
									href={STACKS_GUIDE_PATH}
								>
									How it works
								</Link>
							</aside>
						</div>
					)}

					<SharedStacksSection
						className="mt-12"
						failed={shared.failed}
						onChange={shared.setStacks}
						onRetry={shared.retry}
						selected={shareItems}
						stacks={shared.stacks}
					/>

					{items.length > 0 && (
						<div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-20 mt-6 lg:hidden">
							<div className="grid grid-cols-2 gap-2 rounded-full bg-background/80 p-1.5 shadow-sm ring-1 ring-foreground/10 backdrop-blur">
								<button
									className={cn(PRIMARY_ACTION, "w-full px-3")}
									disabled={nothingSelected}
									onClick={copyPrompt}
									type="button"
								>
									{copyIcon}
									{copyLabel}
								</button>
								<div>
									<ShareStackAction
										className="px-3"
										hint={false}
										label="Share"
										{...shareProps}
									/>
								</div>
							</div>
							{copyError && <CopyError />}
						</div>
					)}
				</div>
			</div>

			<Credenza onOpenChange={setPreviewOpen} open={previewOpen}>
				<CredenzaContent className="gap-4 sm:max-w-2xl">
					<CredenzaHeader>
						<CredenzaTitle>Prompt preview</CredenzaTitle>
						<CredenzaDescription>
							Only the selected items are in the prompt.
						</CredenzaDescription>
					</CredenzaHeader>
					<CredenzaBody>
						<div className="lg:hidden">
							<StackNote
								className="mt-0"
								enabled={projectInstructionsEnabled}
								onEnabledChange={setProjectInstructionsEnabled}
								onValueChange={setProjectInstructions}
								value={projectInstructions}
							/>
						</div>
						<Textarea
							aria-label="Prompt for your coding agent"
							className="min-h-40 rounded-xl text-[13px] leading-relaxed sm:min-h-72"
							readOnly
							value={prompt}
						/>
					</CredenzaBody>
					<CredenzaFooter>
						<button
							className={PRIMARY_ACTION}
							disabled={nothingSelected}
							onClick={copyPrompt}
							type="button"
						>
							{copyIcon}
							{copyLabel}
						</button>
					</CredenzaFooter>
				</CredenzaContent>
			</Credenza>
		</NetworkLayout>
	);
}

function CopyError() {
	return (
		<p className="mt-2 text-center text-destructive text-xs" role="status">
			Could not copy. Copy the prompt from the preview instead.
		</p>
	);
}

/** The note for the whole stack: a switch and, when on, its text. */
function StackNote({
	className,
	enabled,
	onEnabledChange,
	onValueChange,
	value,
}: {
	className?: string;
	enabled: boolean;
	onEnabledChange: (enabled: boolean) => void;
	onValueChange: (value: string) => void;
	value: string;
}) {
	return (
		<div className={cn("mt-4", className)}>
			{/* biome-ignore lint/a11y/noLabelWithoutControl: the Checkbox inside is the control. */}
			<label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-foreground/70">
				<Checkbox
					checked={enabled}
					onCheckedChange={(checked) => onEnabledChange(checked === true)}
				/>
				Note for the stack
			</label>
			{enabled && (
				<Textarea
					aria-label="Your note for the stack"
					className="mt-3 min-h-24 rounded-xl bg-background text-sm"
					maxLength={MAX_CART_INSTRUCTIONS_LENGTH}
					onChange={(event) => onValueChange(event.target.value)}
					placeholder="For example, use the existing design system and keep the changes focused."
					value={value}
				/>
			)}
		</div>
	);
}

/** One item of your stack, in the look of the stack cards. */
function StackItemRow({
	item,
	noteOpen,
	onNoteChange,
	onNoteToggle,
	onRemove,
	onSelectedChange,
}: {
	item: CatalogCartItem;
	noteOpen: boolean;
	onNoteChange: (value: string) => void;
	onNoteToggle: () => void;
	onRemove: () => void;
	onSelectedChange: (selected: boolean) => void;
}) {
	return (
		<article className="relative rounded-2xl bg-frame p-4 transition-colors hover:bg-frame-hover">
			<div className="flex items-start gap-3 pr-8">
				<Checkbox
					aria-label={`Select ${item.name}`}
					checked={item.selected}
					className="mt-2.5"
					onCheckedChange={(checked) => onSelectedChange(checked === true)}
				/>
				<LogoTile logo={{ logo: item.logo, name: item.name }} />
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
						<Link
							className="min-w-0 break-words font-medium text-[15px] tracking-[-0.01em] hover:underline"
							href={item.href}
						>
							{item.name}
						</Link>
						<span className="inline-flex h-6 items-center rounded-full bg-background px-2.5 font-medium text-[11.5px] text-foreground/70">
							{KIND_LABELS[item.kind]}
						</span>
					</div>
					{item.tagline && (
						<p className="mt-1 break-words text-[13px] text-foreground/60 leading-relaxed">
							{item.tagline}
						</p>
					)}
					<button
						aria-expanded={noteOpen}
						className={cn(QUIET_LINK, "mt-2 text-[12.5px]")}
						onClick={onNoteToggle}
						type="button"
					>
						{noteOpen ? (
							<Minus aria-hidden="true" className="size-3" />
						) : (
							<Plus aria-hidden="true" className="size-3" />
						)}
						Note for your agent
					</button>
					{noteOpen && (
						<Textarea
							aria-label={`Note for your agent about ${item.name}`}
							className="mt-2 min-h-20 rounded-xl bg-background text-sm"
							maxLength={MAX_CART_ITEM_INSTRUCTIONS_LENGTH}
							onChange={(event) => onNoteChange(event.target.value)}
							placeholder="Tell your coding agent how to use it."
							value={item.instructions}
						/>
					)}
				</div>
			</div>
			<button
				aria-label={`Remove ${item.name}`}
				className="absolute top-3 right-3 grid size-8 place-items-center rounded-full text-foreground/60 outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				onClick={onRemove}
				title="Remove"
				type="button"
			>
				<X aria-hidden="true" className="size-4" />
			</button>
		</article>
	);
}
