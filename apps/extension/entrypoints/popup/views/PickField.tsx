import { type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { findPicks, movePick, type PickOption, pickByLetter, placeMenu, SEARCH_FROM } from "@/lib/pick-list";
import { Icon } from "../Icon";

const OPEN_KEYS = new Set(["ArrowDown", "ArrowUp"]);

interface PickFieldProps<T extends string> {
  /** What the button shows. The chevron comes after it. */
  children: ReactNode;
  className: string;
  disabled?: boolean;
  label: string;
  onChange: (value: T) => void;
  options: readonly PickOption<T>[];
  value: T;
}

/**
 * The popup's own select: a button that opens a list in the browser's top
 * layer, so the small popup never cuts it off. A long list has a search field.
 */
export function PickField<T extends string>({
  children,
  className,
  disabled,
  label,
  onChange,
  options,
  value,
}: PickFieldProps<T>) {
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [words, setWords] = useState("");
  const search = options.length >= SEARCH_FROM;
  const shown = findPicks(options, words);
  const activeId = shown[at] ? `${listId}-${at}` : undefined;

  function show() {
    setWords("");
    setAt(Math.max(options.findIndex((option) => option.value === value), 0));
    setOpen(true);
  }

  function close() {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  }

  function pick(option: PickOption<T> | undefined) {
    if (!option) return;
    close();
    if (option.value !== value) onChange(option.value);
  }

  useLayoutEffect(() => {
    const button = buttonRef.current;
    const menu = menuRef.current;
    if (!(open && button && menu)) return;
    const place = button.getBoundingClientRect();
    menu.style.minWidth = `${Math.max(place.width, 150)}px`;
    menu.showPopover();
    Object.assign(
      menu.style,
      placeMenu(place, menu.getBoundingClientRect(), { height: window.innerHeight, width: window.innerWidth })
    );
    (searchRef.current ?? listRef.current)?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [open, at, words]);

  // A press outside the menu, or a page that moves under it, closes it.
  useEffect(() => {
    const button = buttonRef.current;
    if (!(open && button)) return;
    const { left, top } = button.getBoundingClientRect();
    const onPress = (event: Event) => {
      const inside = [menuRef.current, button].some(
        (part) => event.target instanceof Node && part?.contains(event.target)
      );
      if (!inside) setOpen(false);
    };
    // The scroll that brought the button into view is told only after the
    // press: it moved nothing since.
    const onMove = () => {
      const now = button.getBoundingClientRect();
      if (Math.abs(now.left - left) + Math.abs(now.top - top) > 1) setOpen(false);
    };
    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open]);

  function onButtonKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    if (OPEN_KEYS.has(event.key)) {
      event.preventDefault();
      show();
    } else if (event.key.length === 1 && event.key !== " ") {
      const found = options[pickByLetter(options, options.findIndex((o) => o.value === value), event.key)];
      if (found && found.value !== value) onChange(found.value);
    }
  }

  function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    const { altKey, ctrlKey, key, metaKey } = event;
    if (ctrlKey || metaKey || altKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (key === "Escape") {
      // Not for the popup itself: this Escape closes the menu only.
      event.preventDefault();
      close();
      return;
    }
    if (key === "Tab") {
      close();
      return;
    }
    if (key === "Enter" || (key === " " && !search)) {
      event.preventDefault();
      pick(shown[at]);
      return;
    }
    // In the search field these two belong to the text.
    const next = search && (key === "Home" || key === "End") ? null : movePick(at, shown.length - 1, key);
    if (next !== null) {
      event.preventDefault();
      setAt(next);
    } else if (!search && key.length === 1) {
      const found = pickByLetter(shown, at, key);
      if (found !== -1) setAt(found);
    }
  }

  return (
    <>
      <button
        aria-controls={open ? listId : undefined}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={label}
        className={`pick ${className}`}
        data-value={value}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={onButtonKey}
        ref={buttonRef}
        role="combobox"
        type="button"
      >
        {children}
        <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <div className="pick-menu" onKeyDown={onMenuKey} popover="manual" ref={menuRef}>
          {search && (
            <div className="pick-search">
              <Icon name="search" size={14} />
              <input
                aria-activedescendant={activeId}
                aria-autocomplete="list"
                aria-controls={listId}
                aria-expanded="true"
                aria-label={`Search ${label.toLowerCase()}`}
                autoComplete="off"
                onChange={(event) => {
                  setWords(event.target.value);
                  setAt(0);
                }}
                placeholder="Search"
                ref={searchRef}
                role="combobox"
                spellCheck={false}
                value={words}
              />
            </div>
          )}
          <div
            aria-activedescendant={search ? undefined : activeId}
            aria-label={label}
            className="pick-list"
            id={listId}
            ref={listRef}
            role="listbox"
            tabIndex={-1}
          >
            {shown.map((option, index) => (
              <div
                aria-selected={option.value === value}
                className={`pick-option ${index === at ? "is-active" : ""}`}
                data-value={option.value}
                id={`${listId}-${index}`}
                key={option.value}
                onClick={() => pick(option)}
                onMouseDown={(event) => event.preventDefault()}
                onPointerMove={() => setAt(index)}
                role="option"
              >
                <span>{option.label}</span>
                {option.value === value && <Icon name="check" size={14} />}
              </div>
            ))}
          </div>
          {shown.length === 0 && (
            <p className="pick-none" role="status">
              Nothing found
            </p>
          )}
        </div>
      )}
    </>
  );
}
