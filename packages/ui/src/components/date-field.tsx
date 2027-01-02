"use client";

import { Button } from "@updatenight/ui/components/button";
import { Calendar } from "@updatenight/ui/components/calendar";
import { FormValue, useFormValue } from "@updatenight/ui/components/form-value";
import { Input } from "@updatenight/ui/components/input";
import { OptionList } from "@updatenight/ui/components/option-list";
import {
	PopoverDrawer,
	PopoverDrawerClose,
	PopoverDrawerContent,
	PopoverDrawerTitle,
	PopoverDrawerTrigger,
} from "@updatenight/ui/components/popover-drawer";
import { useIsPhone } from "@updatenight/ui/hooks/use-media-query";
import {
	dayDate,
	dayKey,
	readDate,
	readTime,
	showDate,
	splitDate,
	timeChoices,
	writesMonthFirst,
} from "@updatenight/ui/lib/date-input";
import { cn } from "@updatenight/ui/lib/utils";
import { CalendarIcon } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

/** How far the calendar's year menu goes when a field has no limits. */
const YEARS_BACK = 20;
const YEARS_AHEAD = 10;

export interface DateFieldProps {
	"aria-describedby"?: string;
	"aria-invalid"?: boolean | "false" | "true";
	"aria-label"?: string;
	"aria-labelledby"?: string;
	/** Classes of the box around the field: its width and place. */
	className?: string;
	/** The time of a day that is picked or typed without one. */
	defaultTime?: string;
	/** For a field that keeps its own value, such as in a plain form. */
	defaultValue?: string;
	disabled?: boolean;
	form?: string;
	id?: string;
	/** The last value that counts, written like the value. */
	max?: string;
	/** The first value that counts, written like the value. */
	min?: string;
	/** The name its value is sent under in a form. */
	name?: string;
	onBlur?: () => void;
	onValueChange?: (value: string) => void;
	placeholder?: string;
	required?: boolean;
	/** "2026-12-12", or "2026-12-12T19:30" with a time; "" for none. */
	value?: string;
	/** Asks for a time too. */
	withTime?: boolean;
}

/** What is wrong with the text in the field, for the person who typed it. */
function problemWith(
	text: string,
	value: string,
	{ max, min, withTime }: Pick<DateFieldProps, "max" | "min" | "withTime">
): string {
	if (!text.trim()) {
		return "";
	}
	if (!value) {
		return withTime
			? "Write a date and time, such as 12 Dec 2026, 19:30."
			: "Write a date, such as 12 Dec 2026.";
	}
	if (min && value < min) {
		return `Pick ${showDate(min)} or later.`;
	}
	return max && value > max ? `Pick ${showDate(max)} or earlier.` : "";
}

/**
 * Runs it once the press that is going on is over, or now without one. A
 * note that appears during a press moves the pressed button away from under
 * the pointer, and then the press does nothing.
 */
function afterPress(run: () => void) {
	if (!document.querySelector(":active")) {
		run();
		return;
	}
	const ends = new AbortController();
	const end = () => {
		ends.abort();
		// The click comes right after the press ends.
		setTimeout(run);
	};
	for (const name of ["mouseup", "dragend"]) {
		document.addEventListener(name, end, {
			capture: true,
			signal: ends.signal,
		});
	}
}

/**
 * The app's own date field: type a date, or pick it in the calendar that
 * opens next to it (in the bottom drawer on phones). Its value is written as
 * the browser's own date and datetime-local fields write theirs.
 */
export function DateField({
	"aria-describedby": describedBy,
	"aria-invalid": invalid,
	"aria-label": ariaLabel,
	"aria-labelledby": labelledBy,
	className,
	defaultTime = "09:00",
	defaultValue = "",
	disabled,
	form,
	id,
	max,
	min,
	name,
	onBlur,
	onValueChange,
	placeholder,
	required,
	value: given,
	withTime = false,
}: DateFieldProps) {
	const phone = useIsPhone();
	const noteId = useId();
	const input = useRef<HTMLInputElement>(null);
	const box = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const [left, setLeft] = useState(false);
	// What is being typed, and the value it gave. A value from elsewhere (the
	// calendar, the parent) is not that one, so it takes over the text.
	const [draft, setDraft] = useState<{ text: string; value: string } | null>(
		null
	);
	const field = useFormValue({ defaultValue, onValueChange, value: given });
	const typing = draft !== null && draft.value === field.value;
	const text = typing ? draft.text : showDate(field.value);
	const problem = problemWith(text, field.value, { max, min, withTime });
	// What the form itself says about the field stands alone.
	const told = invalid === true || invalid === "true";
	const shownProblem = left && !told && problem;

	useEffect(() => {
		input.current?.setCustomValidity(problem);
	}, [problem]);

	const type = (next: string) => {
		const value = readDate(next, {
			defaultTime,
			monthFirst: writesMonthFirst(),
			withTime,
		});
		setDraft({ text: next, value });
		setLeft(false);
		field.set(value);
	};
	const pick = (next: string) => {
		setDraft(null);
		setLeft(true);
		field.set(next);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "ArrowDown") {
			event.preventDefault();
			setOpen(true);
		}
	};

	return (
		<div
			className={cn("flex w-full min-w-0 flex-col gap-1", className)}
			data-slot="date-field"
		>
			<PopoverDrawer onOpenChange={setOpen} open={open}>
				<div className="relative" ref={box}>
					<Input
						aria-describedby={
							[describedBy, shownProblem && noteId].filter(Boolean).join(" ") ||
							undefined
						}
						aria-invalid={shownProblem ? true : invalid}
						aria-label={ariaLabel}
						aria-labelledby={labelledBy}
						autoComplete="off"
						className="pr-10"
						disabled={disabled}
						form={form}
						id={id}
						// On phones the drawer has the fields; no keyboard over it.
						inputMode={phone ? "none" : undefined}
						onBlur={() => {
							afterPress(() => setLeft(true));
							if (field.value) {
								setDraft(null);
							}
							onBlur?.();
						}}
						onChange={(event) => type(event.target.value)}
						onClick={phone ? () => setOpen(true) : undefined}
						onKeyDown={onKeyDown}
						placeholder={
							placeholder ?? (withTime ? "12 Dec 2026, 19:30" : "12 Dec 2026")
						}
						ref={input}
						required={required}
						spellCheck={false}
						type="text"
						value={text}
					/>
					<PopoverDrawerTrigger
						aria-label="Open the calendar"
						className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground active:not-aria-[haspopup]:-translate-y-1/2"
						disabled={disabled}
						render={<Button size="icon-sm" type="button" variant="ghost" />}
					>
						<CalendarIcon />
					</PopoverDrawerTrigger>
					<FormValue
						disabled={disabled}
						field={field}
						focusRef={input}
						form={form}
						name={name}
					/>
				</div>
				<PopoverDrawerContent
					align="start"
					anchor={box}
					aria-label={withTime ? "Pick a date and time" : "Pick a date"}
					className="w-auto gap-3 p-3"
				>
					<DatePicker
						clearable={!required}
						defaultTime={defaultTime}
						max={max}
						min={min}
						onDone={() => setOpen(false)}
						onPick={pick}
						phone={phone}
						value={field.value}
						withTime={withTime}
					/>
				</PopoverDrawerContent>
			</PopoverDrawer>
			{shownProblem ? (
				<p className="text-destructive text-xs" id={noteId} role="alert">
					{problem}
				</p>
			) : null}
		</div>
	);
}

/** What opens: the calendar, the time when the field has one, and Done. */
function DatePicker({
	clearable,
	defaultTime,
	max,
	min,
	onDone,
	onPick,
	phone,
	value,
	withTime,
}: {
	clearable: boolean;
	defaultTime: string;
	max?: string;
	min?: string;
	onDone: () => void;
	onPick: (value: string) => void;
	phone: boolean;
	value: string;
	withTime: boolean;
}) {
	const { day, time } = splitDate(value);
	const today = new Date();
	const first = dayDate(min);
	const last = dayDate(max);
	const pickDay = (date: Date) => {
		const next = dayKey(date);
		onPick(withTime ? `${next}T${time || defaultTime}` : next);
		if (!withTime) {
			onDone();
		}
	};
	const pickTime = (next: string) =>
		onPick(`${day || dayKey(first ?? today)}T${next}`);

	return (
		<>
			{phone ? (
				<PopoverDrawerTitle>
					{withTime ? "Pick a date and time" : "Pick a date"}
				</PopoverDrawerTitle>
			) : null}
			<div className="flex min-w-0 flex-col gap-3 sm:flex-row">
				<Calendar
					captionLayout="dropdown"
					className="bg-transparent p-0 max-sm:[--cell-size:--spacing(9)]"
					classNames={{ root: "w-full sm:w-fit" }}
					defaultMonth={dayDate(value) ?? first ?? today}
					disabled={[
						...(first ? [{ before: first }] : []),
						...(last ? [{ after: last }] : []),
					]}
					endMonth={last ?? new Date(today.getFullYear() + YEARS_AHEAD, 11)}
					mode="single"
					onSelect={pickDay}
					required
					selected={dayDate(value)}
					startMonth={first ?? new Date(today.getFullYear() - YEARS_BACK, 0)}
				/>
				{withTime ? (
					<TimePicker onPick={pickTime} phone={phone} time={time} />
				) : null}
			</div>
			{clearable || withTime ? (
				<PickerFoot
					done={withTime}
					empty={!value}
					onClear={
						clearable
							? () => {
									onPick("");
									onDone();
								}
							: undefined
					}
					size={phone ? "default" : "sm"}
				/>
			) : null}
		</>
	);
}

/** Clear at the start, Done at the end, each only where it has a use. */
function PickerFoot({
	done,
	empty,
	onClear,
	size,
}: {
	done: boolean;
	empty: boolean;
	onClear?: () => void;
	size: "default" | "sm";
}) {
	return (
		<div className="flex items-center justify-between gap-2">
			{onClear ? (
				<Button
					disabled={empty}
					onClick={onClear}
					size={size}
					type="button"
					variant="ghost"
				>
					Clear
				</Button>
			) : (
				<span />
			)}
			{done ? (
				<PopoverDrawerClose render={<Button size={size} type="button" />}>
					Done
				</PopoverDrawerClose>
			) : null}
		</div>
	);
}

/** A typed time, and the half hours to pick from: a column, or a strip. */
function TimePicker({
	onPick,
	phone,
	time,
}: {
	onPick: (time: string) => void;
	phone: boolean;
	time: string;
}) {
	const [text, setText] = useState<string | null>(null);
	return (
		<div className="flex min-w-0 flex-col gap-2 sm:w-24">
			<Input
				aria-label="Time"
				autoComplete="off"
				className="tabular-nums"
				onBlur={() => setText(null)}
				onChange={(event) => {
					event.stopPropagation();
					setText(event.target.value);
					const next = readTime(event.target.value);
					if (next) {
						onPick(next);
					}
				}}
				placeholder="19:30"
				type="text"
				value={text ?? time}
			/>
			<OptionList
				className="sm:-mx-1.5"
				horizontal={phone}
				label="Times"
				onPick={(next) => {
					setText(null);
					onPick(next);
				}}
				options={timeChoices(time).map((choice) => ({
					label: choice,
					value: choice,
				}))}
				value={time}
			/>
		</div>
	);
}
