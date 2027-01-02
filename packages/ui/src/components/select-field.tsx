"use client";

import { FormValue, useFormValue } from "@updatenight/ui/components/form-value";
import { OptionList } from "@updatenight/ui/components/option-list";
import {
	PopoverDrawer,
	PopoverDrawerContent,
	PopoverDrawerTitle,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { SELECT_TRIGGER } from "@updatenight/ui/components/select";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import {
	optionByLetters,
	SEARCH_FROM,
	type SelectOption,
} from "@updatenight/ui/lib/option-search";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronsUpDownIcon } from "lucide-react";
import {
	type FocusEventHandler,
	type KeyboardEvent,
	useId,
	useRef,
	useState,
} from "react";

export type { SelectOption } from "@updatenight/ui/lib/option-search";

const STAR_RE = /\s*\*$/;
const OPEN_KEYS = new Set(["ArrowDown", "ArrowUp"]);

/** The words on a field's label, without the field itself. */
function labelText(trigger: HTMLButtonElement): string {
	const named = trigger.getAttribute("aria-label");
	if (named) {
		return named;
	}
	const ids = trigger.getAttribute("aria-labelledby");
	const source = ids
		? document.getElementById(ids.split(" ")[0] ?? "")
		: trigger.labels[0];
	const copy = source?.cloneNode(true) as HTMLElement | undefined;
	for (const field of copy?.querySelectorAll("[data-slot=select-field]") ??
		[]) {
		field.remove();
	}
	return copy?.textContent?.trim().replace(STAR_RE, "") || "Choices";
}

export interface SelectFieldProps<T extends string> {
	"aria-describedby"?: string;
	"aria-invalid"?: boolean | "false" | "true";
	"aria-label"?: string;
	"aria-labelledby"?: string;
	autoFocus?: boolean;
	/** Classes of the box around the field: its width and place. */
	className?: string;
	/** For a field that keeps its own value, such as in a plain form. */
	defaultValue?: T | "";
	disabled?: boolean;
	form?: string;
	id?: string;
	/** The name its value is sent under in a form. */
	name?: string;
	onBlur?: FocusEventHandler<HTMLButtonElement>;
	onOpenChange?: (open: boolean) => void;
	onValueChange?: (value: T) => void;
	open?: boolean;
	options: readonly SelectOption<T>[];
	/** Shown while nothing is picked. */
	placeholder?: string;
	required?: boolean;
	/** A search field above the list. By default only for a long list. */
	search?: boolean;
	size?: "default" | "sm";
	/** Classes of the button itself: its colors and padding. */
	triggerClassName?: string;
	value?: T | "";
}

/**
 * The app's own select: a button that shows what is picked and opens the
 * list next to it, or in the bottom drawer on phones. A long list gets a
 * search field. In a form it acts like the browser's own: it has a name and
 * a value, can be required, and goes back to its first value on a reset.
 */
export function SelectField<T extends string>({
	"aria-describedby": describedBy,
	"aria-invalid": invalid,
	"aria-label": ariaLabel,
	"aria-labelledby": labelledBy,
	autoFocus,
	className,
	defaultValue,
	disabled,
	form,
	id,
	name,
	onBlur,
	onOpenChange,
	onValueChange,
	open: openProp,
	options,
	placeholder,
	required,
	search = options.length >= SEARCH_FROM,
	size = "default",
	triggerClassName,
	value: given,
}: SelectFieldProps<T>) {
	const phone = useIsPhone();
	const listId = useId();
	const trigger = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const searchField = useRef<HTMLInputElement>(null);
	const [ownOpen, setOwnOpen] = useState(false);
	const [label, setLabel] = useState(ariaLabel ?? "Choices");
	const open = openProp ?? ownOpen;

	// Like the browser's own, it starts on its first choice unless it has
	// something else to say first.
	const first =
		placeholder === undefined
			? options.find((option) => !option.disabled)?.value
			: undefined;
	const field = useFormValue({
		defaultValue: defaultValue ?? first ?? "",
		onValueChange: (next) => onValueChange?.(next as T),
		value: given,
	});
	const picked = options.find((option) => option.value === field.value);

	const change = (next: boolean) => {
		if (next && trigger.current) {
			setLabel(labelText(trigger.current));
		}
		setOwnOpen(next);
		onOpenChange?.(next);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
		if (event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) {
			return;
		}
		if (OPEN_KEYS.has(event.key)) {
			event.preventDefault();
			change(true);
		} else if (event.key.length === 1 && event.key !== " " && !event.altKey) {
			// A letter picks without opening the list.
			const at = optionByLetters(
				options,
				options.findIndex((option) => option.value === field.value),
				event.key
			);
			const option = at === null ? undefined : options[at];
			if (option) {
				field.set(option.value);
			}
		}
	};

	return (
		<div
			className={cn("relative w-fit min-w-0", className)}
			data-slot="select-field"
		>
			<PopoverDrawer onOpenChange={change} open={open}>
				<PopoverDrawerTrigger
					aria-controls={open ? listId : undefined}
					aria-describedby={describedBy}
					aria-expanded={open}
					aria-haspopup="listbox"
					aria-invalid={invalid}
					aria-label={ariaLabel}
					aria-labelledby={labelledBy}
					aria-required={required || undefined}
					autoFocus={autoFocus}
					className={cn(SELECT_TRIGGER, "w-full", triggerClassName)}
					data-placeholder={picked ? undefined : ""}
					data-size={size}
					data-slot="select-trigger"
					data-value={field.value}
					disabled={disabled}
					id={id}
					onBlur={onBlur}
					onKeyDown={onKeyDown}
					ref={trigger}
					role="combobox"
					type="button"
				>
					<span className="min-w-0 flex-1 truncate text-left">
						{picked?.label ?? (placeholder || field.value || "\u00a0")}
					</span>
					<ChevronsUpDownIcon
						aria-hidden="true"
						className="text-muted-foreground"
					/>
				</PopoverDrawerTrigger>
				<PopoverDrawerContent
					align="start"
					aria-label={label}
					className="max-h-(--available-height) w-max min-w-[max(var(--anchor-width),9rem)] max-w-[min(var(--available-width),24rem)] gap-0 overflow-hidden p-0"
					drawerBare={search}
					drawerClassName="gap-0 px-0"
					initialFocus={search && !phone ? searchField : list}
				>
					{phone ? (
						<PopoverDrawerTitle className="px-6 pt-4 pb-2">
							{label}
						</PopoverDrawerTitle>
					) : null}
					<OptionList
						id={listId}
						label={label}
						listRef={list}
						onPick={(next) => {
							field.set(next);
							change(false);
						}}
						options={options}
						search={search}
						searchRef={searchField}
						value={field.value}
					/>
				</PopoverDrawerContent>
			</PopoverDrawer>
			<FormValue
				disabled={disabled}
				field={field}
				focusRef={trigger}
				form={form}
				name={name}
				required={required}
			/>
		</div>
	);
}
