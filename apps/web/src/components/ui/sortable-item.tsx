"use client";

import type {
	DraggableAttributes,
	DraggableSyntheticListeners,
	UniqueIdentifier,
} from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useComposedRefs } from "@updatenight/ui/lib/compose-refs";
import { cn } from "@updatenight/ui/lib/utils";
import { Slot as SlotPrimitive } from "radix-ui";
import {
	type ComponentProps,
	type CSSProperties,
	createContext,
	useContext,
	useId,
	useMemo,
} from "react";
import {
	CONTENT_NAME,
	ITEM_HANDLE_NAME,
	ITEM_NAME,
	OVERLAY_NAME,
	SortableContentContext,
	SortableOverlayContext,
	useSortableContext,
} from "./sortable-context";

interface SortableItemContextValue {
	attributes: DraggableAttributes;
	disabled?: boolean;
	id: string;
	isDragging?: boolean;
	listeners: DraggableSyntheticListeners | undefined;
	setActivatorNodeRef: (node: HTMLElement | null) => void;
}

const SortableItemContext = createContext<SortableItemContextValue | null>(
	null
);

function useSortableItemContext(consumerName: string) {
	const context = useContext(SortableItemContext);
	if (!context) {
		throw new Error(`\`${consumerName}\` must be used within \`${ITEM_NAME}\``);
	}
	return context;
}

interface SortableItemProps extends ComponentProps<"div"> {
	asChild?: boolean;
	asHandle?: boolean;
	disabled?: boolean;
	value: UniqueIdentifier;
}

function SortableItem(props: SortableItemProps) {
	const {
		value,
		style,
		asHandle,
		asChild,
		disabled,
		className,
		ref,
		...itemProps
	} = props;

	const inSortableContent = useContext(SortableContentContext);
	const inSortableOverlay = useContext(SortableOverlayContext);

	if (!(inSortableContent || inSortableOverlay)) {
		throw new Error(
			`\`${ITEM_NAME}\` must be used within \`${CONTENT_NAME}\` or \`${OVERLAY_NAME}\``
		);
	}

	if (value === "") {
		throw new Error(`\`${ITEM_NAME}\` value cannot be an empty string`);
	}

	const context = useSortableContext(ITEM_NAME);
	const id = useId();
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: value, disabled });

	const composedRef = useComposedRefs(ref, (node) => {
		if (disabled) {
			return;
		}
		setNodeRef(node);
		if (asHandle) {
			setActivatorNodeRef(node);
		}
	});

	const composedStyle = useMemo<CSSProperties>(
		() => ({
			transform: CSS.Translate.toString(transform),
			transition,
			...style,
		}),
		[transform, transition, style]
	);

	const itemContext = useMemo<SortableItemContextValue>(
		() => ({
			id,
			attributes,
			listeners,
			setActivatorNodeRef,
			isDragging,
			disabled,
		}),
		[id, attributes, listeners, setActivatorNodeRef, isDragging, disabled]
	);

	const ItemPrimitive = asChild ? SlotPrimitive.Slot : "div";

	return (
		<SortableItemContext.Provider value={itemContext}>
			<ItemPrimitive
				data-disabled={disabled}
				data-dragging={isDragging ? "" : undefined}
				data-slot="sortable-item"
				id={id}
				{...itemProps}
				{...(asHandle && !disabled ? attributes : {})}
				{...(asHandle && !disabled ? listeners : {})}
				className={cn(
					"focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-1",
					{
						"touch-none select-none": asHandle,
						"cursor-default": context.flatCursor,
						"data-dragging:cursor-grabbing": !context.flatCursor,
						"cursor-grab": !isDragging && asHandle && !context.flatCursor,
						"opacity-50": isDragging,
						"pointer-events-none opacity-50": disabled,
					},
					className
				)}
				ref={composedRef}
				style={composedStyle}
			/>
		</SortableItemContext.Provider>
	);
}

interface SortableItemHandleProps extends ComponentProps<"button"> {
	asChild?: boolean;
}

function SortableItemHandle(props: SortableItemHandleProps) {
	const { asChild, disabled, className, ref, ...itemHandleProps } = props;

	const context = useSortableContext(ITEM_HANDLE_NAME);
	const itemContext = useSortableItemContext(ITEM_HANDLE_NAME);

	const isDisabled = disabled ?? itemContext.disabled;

	const composedRef = useComposedRefs(ref, (node) => {
		if (!isDisabled) {
			return;
		}
		itemContext.setActivatorNodeRef(node);
	});

	const HandlePrimitive = asChild ? SlotPrimitive.Slot : "button";

	return (
		<HandlePrimitive
			aria-controls={itemContext.id}
			data-disabled={isDisabled}
			data-dragging={itemContext.isDragging ? "" : undefined}
			data-slot="sortable-item-handle"
			type="button"
			{...itemHandleProps}
			{...(isDisabled ? {} : itemContext.attributes)}
			{...(isDisabled ? {} : itemContext.listeners)}
			className={cn(
				"select-none disabled:pointer-events-none disabled:opacity-50",
				context.flatCursor
					? "cursor-default"
					: "cursor-grab data-dragging:cursor-grabbing",
				className
			)}
			disabled={isDisabled}
			ref={composedRef}
		/>
	);
}

export { SortableItem, SortableItemHandle };
