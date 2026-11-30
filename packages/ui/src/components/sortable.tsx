"use client";

import {
	type Announcements,
	closestCenter,
	closestCorners,
	DndContext,
	type DndContextProps,
	type DragEndEvent,
	DragOverlay,
	type DragStartEvent,
	type DropAnimation,
	defaultDropAnimationSideEffects,
	KeyboardSensor,
	MouseSensor,
	type ScreenReaderInstructions,
	TouchSensor,
	type UniqueIdentifier,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	restrictToHorizontalAxis,
	restrictToParentElement,
	restrictToVerticalAxis,
} from "@dnd-kit/modifiers";
import {
	arrayMove,
	horizontalListSortingStrategy,
	SortableContext,
	type SortableContextProps,
	sortableKeyboardCoordinates,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { cn } from "@updatenight/ui/lib/utils";
import { Slot as SlotPrimitive } from "radix-ui";
import {
	type ComponentProps,
	type ReactNode,
	useCallback,
	useId,
	useLayoutEffect,
	useMemo,
	useState,
} from "react";
import { createPortal } from "react-dom";
import {
	CONTENT_NAME,
	OVERLAY_NAME,
	SortableContentContext,
	SortableOverlayContext,
	SortableRootContext,
	type SortableRootContextValue,
	useSortableContext,
} from "./sortable-context";
import { SortableItem, SortableItemHandle } from "./sortable-item";

const orientationConfig = {
	vertical: {
		modifiers: [restrictToVerticalAxis, restrictToParentElement],
		strategy: verticalListSortingStrategy,
		collisionDetection: closestCenter,
	},
	horizontal: {
		modifiers: [restrictToHorizontalAxis, restrictToParentElement],
		strategy: horizontalListSortingStrategy,
		collisionDetection: closestCenter,
	},
	mixed: {
		modifiers: [restrictToParentElement],
		strategy: undefined,
		collisionDetection: closestCorners,
	},
};

interface GetItemValue<T> {
	/**
	 * Callback that returns a unique identifier for each sortable item. Required for array of objects.
	 * @example getItemValue={(item) => item.id}
	 */
	getItemValue: (item: T) => UniqueIdentifier;
}

type SortableProps<T> = DndContextProps &
	(T extends object ? GetItemValue<T> : Partial<GetItemValue<T>>) & {
		value: T[];
		onValueChange?: (items: T[]) => void;
		onMove?: (
			event: DragEndEvent & { activeIndex: number; overIndex: number }
		) => void;
		strategy?: SortableContextProps["strategy"];
		orientation?: "vertical" | "horizontal" | "mixed";
		flatCursor?: boolean;
	};

function Sortable<T>(props: SortableProps<T>) {
	const {
		value,
		onValueChange,
		collisionDetection,
		modifiers,
		strategy,
		onMove,
		orientation = "vertical",
		flatCursor = false,
		getItemValue: getItemValueProp,
		accessibility,
		...sortableProps
	} = props;

	const id = useId();
	const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);

	const sensors = useSensors(
		useSensor(MouseSensor),
		useSensor(TouchSensor),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		})
	);
	const config = useMemo(() => orientationConfig[orientation], [orientation]);

	const getItemValue = useCallback(
		(item: T): UniqueIdentifier => {
			if (typeof item === "object" && !getItemValueProp) {
				throw new Error(
					"`getItemValue` is required when using array of objects"
				);
			}
			return getItemValueProp
				? getItemValueProp(item)
				: (item as UniqueIdentifier);
		},
		[getItemValueProp]
	);

	const items = useMemo(
		() => value.map((item) => getItemValue(item)),
		[value, getItemValue]
	);

	const onDragStart = useCallback(
		(event: DragStartEvent) => {
			sortableProps.onDragStart?.(event);

			if (event.activatorEvent.defaultPrevented) {
				return;
			}

			setActiveId(event.active.id);
		},
		[sortableProps.onDragStart]
	);

	const onDragEnd = useCallback(
		(event: DragEndEvent) => {
			sortableProps.onDragEnd?.(event);

			if (event.activatorEvent.defaultPrevented) {
				return;
			}

			const { active, over } = event;
			if (over && active.id !== over?.id) {
				const activeIndex = value.findIndex(
					(item) => getItemValue(item) === active.id
				);
				const overIndex = value.findIndex(
					(item) => getItemValue(item) === over.id
				);

				if (onMove) {
					onMove({ ...event, activeIndex, overIndex });
				} else {
					onValueChange?.(arrayMove(value, activeIndex, overIndex));
				}
			}
			setActiveId(null);
		},
		[value, onValueChange, onMove, getItemValue, sortableProps.onDragEnd]
	);

	const onDragCancel = useCallback(
		(event: DragEndEvent) => {
			sortableProps.onDragCancel?.(event);

			if (event.activatorEvent.defaultPrevented) {
				return;
			}

			setActiveId(null);
		},
		[sortableProps.onDragCancel]
	);

	const announcements: Announcements = useMemo(
		() => ({
			onDragStart({ active }) {
				const activeValue = active.id.toString();
				return `Grabbed sortable item "${activeValue}". Current position is ${active.data.current?.sortable.index + 1} of ${value.length}. Use arrow keys to move, space to drop.`;
			},
			onDragOver({ active, over }) {
				if (over) {
					const overIndex = over.data.current?.sortable.index ?? 0;
					const activeIndex = active.data.current?.sortable.index ?? 0;
					const moveDirection = overIndex > activeIndex ? "down" : "up";
					const activeValue = active.id.toString();
					return `Sortable item "${activeValue}" moved ${moveDirection} to position ${overIndex + 1} of ${value.length}.`;
				}
				return "Sortable item is no longer over a droppable area. Press escape to cancel.";
			},
			onDragEnd({ active, over }) {
				const activeValue = active.id.toString();
				if (over) {
					const overIndex = over.data.current?.sortable.index ?? 0;
					return `Sortable item "${activeValue}" dropped at position ${overIndex + 1} of ${value.length}.`;
				}
				return `Sortable item "${activeValue}" dropped. No changes were made.`;
			},
			onDragCancel({ active }) {
				const activeIndex = active.data.current?.sortable.index ?? 0;
				const activeValue = active.id.toString();
				return `Sorting cancelled. Sortable item "${activeValue}" returned to position ${activeIndex + 1} of ${value.length}.`;
			},
			onDragMove({ active, over }) {
				if (over) {
					const overIndex = over.data.current?.sortable.index ?? 0;
					const activeIndex = active.data.current?.sortable.index ?? 0;
					const moveDirection = overIndex > activeIndex ? "down" : "up";
					const activeValue = active.id.toString();
					return `Sortable item "${activeValue}" is moving ${moveDirection} to position ${overIndex + 1} of ${value.length}.`;
				}
				return "Sortable item is no longer over a droppable area. Press escape to cancel.";
			},
		}),
		[value]
	);

	let directionKeys: string;
	if (orientation === "vertical") {
		directionKeys = "up and down";
	} else if (orientation === "horizontal") {
		directionKeys = "left and right";
	} else {
		directionKeys = "arrow";
	}

	const screenReaderInstructions: ScreenReaderInstructions = useMemo(
		() => ({
			draggable: `
        To pick up a sortable item, press space or enter.
        While dragging, use the ${directionKeys} keys to move the item.
        Press space or enter again to drop the item in its new position, or press escape to cancel.
      `,
		}),
		[directionKeys]
	);

	const contextValue = useMemo(
		() => ({
			id,
			items,
			modifiers: modifiers ?? config.modifiers,
			strategy: strategy ?? config.strategy,
			activeId,
			setActiveId,
			getItemValue,
			flatCursor,
		}),
		[
			id,
			items,
			modifiers,
			strategy,
			config.modifiers,
			config.strategy,
			activeId,
			getItemValue,
			flatCursor,
		]
	);

	return (
		<SortableRootContext.Provider
			value={contextValue as SortableRootContextValue<unknown>}
		>
			<DndContext
				collisionDetection={collisionDetection ?? config.collisionDetection}
				modifiers={modifiers ?? config.modifiers}
				sensors={sensors}
				{...sortableProps}
				accessibility={{
					announcements,
					screenReaderInstructions,
					...accessibility,
				}}
				id={id}
				onDragCancel={onDragCancel}
				onDragEnd={onDragEnd}
				onDragStart={onDragStart}
			/>
		</SortableRootContext.Provider>
	);
}

interface SortableContentProps extends ComponentProps<"div"> {
	asChild?: boolean;
	children: ReactNode;
	strategy?: SortableContextProps["strategy"];
	withoutSlot?: boolean;
}

function SortableContent(props: SortableContentProps) {
	const {
		strategy: strategyProp,
		asChild,
		withoutSlot,
		children,
		ref,
		...contentProps
	} = props;

	const context = useSortableContext(CONTENT_NAME);

	const ContentPrimitive = asChild ? SlotPrimitive.Slot : "div";

	return (
		<SortableContentContext.Provider value={true}>
			<SortableContext
				items={context.items}
				strategy={strategyProp ?? context.strategy}
			>
				{withoutSlot ? (
					children
				) : (
					<ContentPrimitive
						data-slot="sortable-content"
						{...contentProps}
						ref={ref}
					>
						{children}
					</ContentPrimitive>
				)}
			</SortableContext>
		</SortableContentContext.Provider>
	);
}

const dropAnimation: DropAnimation = {
	sideEffects: defaultDropAnimationSideEffects({
		styles: {
			active: {
				opacity: "0.4",
			},
		},
	}),
};

interface SortableOverlayProps
	extends Omit<ComponentProps<typeof DragOverlay>, "children"> {
	children?: ((params: { value: UniqueIdentifier }) => ReactNode) | ReactNode;
	container?: Element | DocumentFragment | null;
}

function SortableOverlay(props: SortableOverlayProps) {
	const { container: containerProp, children, ...overlayProps } = props;

	const context = useSortableContext(OVERLAY_NAME);

	const [mounted, setMounted] = useState(false);

	useLayoutEffect(() => setMounted(true), []);

	const container =
		containerProp ?? (mounted ? globalThis.document?.body : null);

	if (!container) {
		return null;
	}

	return createPortal(
		<DragOverlay
			className={cn(!context.flatCursor && "cursor-grabbing")}
			dropAnimation={dropAnimation}
			modifiers={context.modifiers}
			{...overlayProps}
		>
			<SortableOverlayContext.Provider value={true}>
				{(() => {
					if (!context.activeId) {
						return null;
					}
					if (typeof children === "function") {
						return children({ value: context.activeId });
					}
					return children;
				})()}
			</SortableOverlayContext.Provider>
		</DragOverlay>,
		container
	);
}

export {
	Sortable,
	SortableContent,
	SortableItem,
	SortableItemHandle,
	SortableOverlay,
	type SortableProps,
};
