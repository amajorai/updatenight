"use client";

import {
	type ItemProps,
	LevelContext,
	PHONE_ROW,
	PhoneRow,
	pickAria,
	pickData,
	plainClass,
	SubContext,
	useAfterMenuClose,
	useDrawerMenu,
	useOnPage,
} from "@updatenight/ui/components/drop-drawer-shared";
import {
	DropdownMenuCheckboxItem,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { cn } from "@updatenight/ui/lib/utils";
import { ChevronRightIcon } from "lucide-react";
import {
	type ComponentProps,
	createContext,
	type MouseEvent,
	type ReactNode,
	useContext,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";

/** The rows of a DropDrawer: menu items from 640px up, drawer rows on phones. */

function DropDrawerItem({
	afterClose,
	closeOnClick = true,
	label: _label,
	nativeButton: _nativeButton,
	onClick,
	...props
}: ItemProps) {
	const menu = useDrawerMenu();
	const afterMenuClose = useAfterMenuClose();
	const activate = (event: MouseEvent<HTMLElement>) => {
		(onClick as ((event: MouseEvent<HTMLElement>) => void) | undefined)?.(
			event
		);
		if (afterClose) {
			afterMenuClose(afterClose);
		}
	};
	if (!menu) {
		return (
			<DropdownMenuItem
				closeOnClick={closeOnClick}
				label={_label}
				nativeButton={_nativeButton}
				onClick={onClick || afterClose ? activate : undefined}
				{...props}
			/>
		);
	}
	return (
		<PhoneRow
			closeOnClick={closeOnClick}
			data-slot="drop-drawer-item"
			onActivate={activate}
			{...props}
		/>
	);
}

type CheckboxItemProps = ComponentProps<typeof DropdownMenuCheckboxItem>;

function DropDrawerCheckboxItem({
	checked: checkedProp,
	closeOnClick = false,
	defaultChecked = false,
	label: _label,
	nativeButton: _nativeButton,
	onCheckedChange,
	onClick,
	...props
}: CheckboxItemProps) {
	const menu = useDrawerMenu();
	const [ownChecked, setOwnChecked] = useState(defaultChecked);
	if (!menu) {
		return (
			<DropdownMenuCheckboxItem
				checked={checkedProp}
				closeOnClick={closeOnClick}
				defaultChecked={defaultChecked}
				label={_label}
				nativeButton={_nativeButton}
				onCheckedChange={onCheckedChange}
				onClick={onClick}
				{...props}
			/>
		);
	}
	const checked = checkedProp ?? ownChecked;
	return (
		<PhoneRow
			checked={checked}
			closeOnClick={closeOnClick}
			data-slot="drop-drawer-checkbox-item"
			indicator
			onActivate={(event) => {
				(onClick as ((event: MouseEvent<HTMLElement>) => void) | undefined)?.(
					event
				);
				setOwnChecked(!checked);
				(onCheckedChange as ((checked: boolean) => void) | undefined)?.(
					!checked
				);
			}}
			role="menuitemcheckbox"
			{...props}
		/>
	);
}

interface PhoneRadio {
	choose: (value: unknown) => void;
	value: unknown;
}

const RadioContext = createContext<PhoneRadio | null>(null);

type RadioGroupProps = ComponentProps<typeof DropdownMenuRadioGroup>;

function DropDrawerRadioGroup({
	className,
	defaultValue,
	onValueChange,
	value: valueProp,
	...props
}: RadioGroupProps) {
	const menu = useDrawerMenu();
	const [ownValue, setOwnValue] = useState<unknown>(defaultValue);
	const value = valueProp === undefined ? ownValue : valueProp;
	const radio = useMemo<PhoneRadio>(
		() => ({
			choose: (next) => {
				setOwnValue(next);
				(onValueChange as ((value: unknown) => void) | undefined)?.(next);
			},
			value,
		}),
		[onValueChange, value]
	);
	if (!menu) {
		return (
			<DropdownMenuRadioGroup
				className={className}
				defaultValue={defaultValue}
				onValueChange={onValueChange}
				value={valueProp}
				{...props}
			/>
		);
	}
	const { children, ...rest } = props;
	return (
		<RadioContext.Provider value={radio}>
			<div
				className={plainClass(className)}
				data-slot="drop-drawer-radio-group"
				role="radiogroup"
				{...pickAria(rest)}
			>
				{children as ReactNode}
			</div>
		</RadioContext.Provider>
	);
}

type RadioItemProps = ComponentProps<typeof DropdownMenuRadioItem> & {
	/** Draw a check at the end of the chosen row on phones (on by default). */
	indicator?: boolean;
};

function DropDrawerRadioItem({
	closeOnClick = false,
	indicator = true,
	label: _label,
	nativeButton: _nativeButton,
	onClick,
	value,
	...props
}: RadioItemProps) {
	const menu = useDrawerMenu();
	const radio = useContext(RadioContext);
	if (!menu) {
		return (
			<DropdownMenuRadioItem
				closeOnClick={closeOnClick}
				label={_label}
				nativeButton={_nativeButton}
				onClick={onClick}
				value={value}
				{...props}
			/>
		);
	}
	return (
		<PhoneRow
			checked={radio?.value === value}
			closeOnClick={closeOnClick}
			data-slot="drop-drawer-radio-item"
			indicator={indicator}
			onActivate={(event) => {
				(onClick as ((event: MouseEvent<HTMLElement>) => void) | undefined)?.(
					event
				);
				radio?.choose(value);
			}}
			role="menuitemradio"
			{...props}
		/>
	);
}

function DropDrawerGroup({
	className,
	children,
	...props
}: ComponentProps<typeof DropdownMenuGroup>) {
	const menu = useDrawerMenu();
	if (!menu) {
		return (
			<DropdownMenuGroup className={className} {...props}>
				{children}
			</DropdownMenuGroup>
		);
	}
	return (
		// biome-ignore lint/a11y/useSemanticElements: a group of drawer rows, like the menu's group
		<div
			className={cn("grid gap-0.5", plainClass(className))}
			data-slot="drop-drawer-group"
			role="group"
			{...pickAria(props)}
		>
			{children as ReactNode}
		</div>
	);
}

function DropDrawerLabel({
	className,
	inset,
	children,
	...props
}: ComponentProps<typeof DropdownMenuLabel>) {
	const menu = useDrawerMenu();
	const onPage = useOnPage();
	if (!menu) {
		return (
			<DropdownMenuLabel className={className} inset={inset} {...props}>
				{children}
			</DropdownMenuLabel>
		);
	}
	if (!onPage) {
		return null;
	}
	return (
		<div
			className={cn(
				"px-3 pt-3 pb-1 font-medium text-muted-foreground text-xs",
				inset && "pl-11",
				plainClass(className)
			)}
			data-slot="drop-drawer-label"
		>
			{children as ReactNode}
		</div>
	);
}

function DropDrawerSeparator({
	className,
	...props
}: ComponentProps<typeof DropdownMenuSeparator>) {
	const menu = useDrawerMenu();
	const onPage = useOnPage();
	if (!menu) {
		return <DropdownMenuSeparator className={className} {...props} />;
	}
	if (!onPage) {
		return null;
	}
	return (
		<div
			aria-hidden="true"
			className="mx-3 my-1.5 h-px shrink-0 bg-border/60"
			data-slot="drop-drawer-separator"
		/>
	);
}

/** Keyboard shortcuts mean nothing on a phone, so the drawer leaves them out. */
function DropDrawerShortcut(
	props: ComponentProps<typeof DropdownMenuShortcut>
) {
	const menu = useDrawerMenu();
	return menu ? null : <DropdownMenuShortcut {...props} />;
}

function DropDrawerSub({
	children,
	...props
}: ComponentProps<typeof DropdownMenuSub>) {
	const menu = useDrawerMenu();
	const id = useId();
	if (!menu) {
		return <DropdownMenuSub {...props}>{children}</DropdownMenuSub>;
	}
	return (
		<SubContext.Provider value={id}>
			{children as ReactNode}
		</SubContext.Provider>
	);
}

/** On phones: a row that opens the submenu as the drawer's next page. */
function DropDrawerSubTrigger({
	children,
	className,
	inset,
	...props
}: ComponentProps<typeof DropdownMenuSubTrigger>) {
	const menu = useDrawerMenu();
	const id = useContext(SubContext);
	const onPage = useOnPage();
	const ref = useRef<HTMLButtonElement>(null);
	if (!menu) {
		return (
			<DropdownMenuSubTrigger className={className} inset={inset} {...props}>
				{children}
			</DropdownMenuSubTrigger>
		);
	}
	if (!onPage) {
		return null;
	}
	return (
		<button
			{...pickData(props)}
			{...pickAria(props)}
			className={cn(PHONE_ROW, inset && "pl-11", plainClass(className))}
			data-slot="drop-drawer-sub-trigger"
			onClick={() =>
				menu.push({ id, label: ref.current?.textContent?.trim() ?? "" })
			}
			ref={ref}
			type="button"
		>
			{children as ReactNode}
			<ChevronRightIcon aria-hidden="true" className="ml-auto" />
		</button>
	);
}

/** On phones: the rows of the submenu's page, shown while it is open. */
function DropDrawerSubContent({
	children,
	...props
}: ComponentProps<typeof DropdownMenuSubContent>) {
	const menu = useDrawerMenu();
	const id = useContext(SubContext);
	if (!menu) {
		return (
			<DropdownMenuSubContent {...props}>{children}</DropdownMenuSubContent>
		);
	}
	return (
		<LevelContext.Provider value={id}>
			{children as ReactNode}
		</LevelContext.Provider>
	);
}

export {
	DropDrawerCheckboxItem,
	DropDrawerGroup,
	DropDrawerItem,
	DropDrawerLabel,
	DropDrawerRadioGroup,
	DropDrawerRadioItem,
	DropDrawerSeparator,
	DropDrawerShortcut,
	DropDrawerSub,
	DropDrawerSubContent,
	DropDrawerSubTrigger,
};
