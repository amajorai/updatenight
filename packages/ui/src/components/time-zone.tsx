"use client";

import {
	browserTimeZone,
	currentTimeZoneSetting,
	FALLBACK_TIME_ZONE,
	type FormatTimeOptions,
	formatTime,
	isPlainDay,
	parseTimeZoneSetting,
	readTimeZoneCookie,
	type TimeFormat,
	type TimeValue,
	type TimeZoneSetting,
	timeZoneCookie,
	timeZoneSettingValue,
	toValidDate,
	zoneLongLabel,
} from "@updatenight/ui/lib/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useSyncExternalStore,
} from "react";

/** The cookie value the server saw; the first client render must match it. */
const InitialSetting = createContext("");

const listeners = new Set<() => void>();
let snapshot: string | null = null;

function savedSetting(): string | null {
	return readTimeZoneCookie(document.cookie);
}

/** The setting of this browser now, as the text the cookie holds. */
function readSnapshot(): string {
	snapshot ??= timeZoneSettingValue(
		currentTimeZoneSetting(savedSetting(), browserTimeZone())
	);
	return snapshot;
}

function save(setting: TimeZoneSetting): void {
	const value = timeZoneSettingValue(setting);
	if (savedSetting() !== value) {
		// biome-ignore lint/suspicious/noDocumentCookie: one small cookie; the Cookie Store API is missing in older Safari
		document.cookie = timeZoneCookie(
			setting,
			window.location.protocol === "https:"
		);
	}
	if (snapshot !== value) {
		snapshot = value;
		for (const listener of listeners) {
			listener();
		}
	}
}

/** Looks again: another tab changed the setting, or the person travelled. */
function refresh(): void {
	save(currentTimeZoneSetting(savedSetting(), browserTimeZone()));
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/**
 * Gives the page the zone of its viewer. `initial` is the cookie value the
 * server read, so the server and the first client render agree. Times work
 * without this provider too; they then wait for the browser to start.
 */
export function TimeZoneProvider({
	children,
	initial = "",
}: {
	children: ReactNode;
	initial?: string;
}) {
	useEffect(() => {
		refresh();
		window.addEventListener("focus", refresh);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			window.removeEventListener("focus", refresh);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, []);
	return <InitialSetting value={initial}>{children}</InitialSetting>;
}

export interface ViewerTimeZone {
	/** Saves a zone picked by hand, or goes back to Auto with null. */
	choose: (zone: string | null) => void;
	/** False only on a first visit, until the browser has said its zone. */
	known: boolean;
	mode: TimeZoneSetting["mode"];
	zone: string;
}

function choose(zone: string | null): void {
	save(
		zone === null
			? { mode: "auto", zone: browserTimeZone() }
			: { mode: "fixed", zone }
	);
}

/** The viewer's zone: the browser's, or the one picked in account settings. */
export function useTimeZone(): ViewerTimeZone {
	const initial = useContext(InitialSetting);
	const value = useSyncExternalStore(subscribe, readSnapshot, () => initial);
	return useMemo(() => {
		const setting = parseTimeZoneSetting(value);
		return {
			choose,
			known: setting !== null,
			mode: setting?.mode ?? "auto",
			zone: setting?.zone ?? FALLBACK_TIME_ZONE,
		};
	}, [value]);
}

/** Formats instants as text in the viewer's zone, for labels and titles. */
export function useFormatTime(): (
	value: TimeValue,
	format: TimeFormat,
	options?: FormatTimeOptions
) => string {
	const { zone } = useTimeZone();
	return useCallback(
		(value, format, options) => formatTime(value, format, zone, options),
		[zone]
	);
}

/**
 * One instant in the viewer's zone. On a first visit the text keeps its
 * place but stays unseen until the zone is known, so it never changes in
 * front of the reader. Shows `fallback` when there is no valid time. With
 * `plainDays`, a value that is a day without a time keeps its day everywhere.
 */
export function LocalTime({
	className,
	fallback = null,
	format,
	plainDays = false,
	value,
	zoneName,
}: {
	className?: string;
	fallback?: ReactNode;
	format: TimeFormat;
	plainDays?: boolean;
	value: TimeValue;
	zoneName?: FormatTimeOptions["zoneName"];
}) {
	const { known, zone } = useTimeZone();
	const date = toValidDate(value);
	if (!date) {
		return fallback;
	}
	const plain = plainDays && isPlainDay(date);
	return (
		<time
			className={cn(!(known || plain) && "invisible", className) || undefined}
			dateTime={date.toISOString()}
			suppressHydrationWarning
		>
			{formatTime(date, format, plain ? "UTC" : zone, { zoneName })}
		</time>
	);
}

/** "Singapore time (GMT+8)": says which zone a date input or a page uses. */
export function ViewerZoneName({
	at,
	className,
}: {
	at?: TimeValue;
	className?: string;
}) {
	const { known, zone } = useTimeZone();
	return (
		<span
			className={cn(!known && "invisible", className) || undefined}
			suppressHydrationWarning
		>
			{zoneLongLabel(at ?? null, zone)}
		</span>
	);
}
