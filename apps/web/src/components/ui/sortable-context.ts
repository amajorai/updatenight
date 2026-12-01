"use client";

import type { DndContextProps, UniqueIdentifier } from "@dnd-kit/core";
import type { SortableContextProps } from "@dnd-kit/sortable";
import { createContext, useContext } from "react";

const ROOT_NAME = "Sortable";
export const CONTENT_NAME = "SortableContent";
export const ITEM_NAME = "SortableItem";
export const ITEM_HANDLE_NAME = "SortableItemHandle";
export const OVERLAY_NAME = "SortableOverlay";

export interface SortableRootContextValue<T> {
	activeId: UniqueIdentifier | null;
	flatCursor: boolean;
	getItemValue: (item: T) => UniqueIdentifier;
	id: string;
	items: UniqueIdentifier[];
	modifiers: DndContextProps["modifiers"];
	setActiveId: (id: UniqueIdentifier | null) => void;
	strategy: SortableContextProps["strategy"];
}

export const SortableRootContext =
	createContext<SortableRootContextValue<unknown> | null>(null);

export function useSortableContext(consumerName: string) {
	const context = useContext(SortableRootContext);
	if (!context) {
		throw new Error(`\`${consumerName}\` must be used within \`${ROOT_NAME}\``);
	}
	return context;
}

export const SortableContentContext = createContext<boolean>(false);

export const SortableOverlayContext = createContext(false);
