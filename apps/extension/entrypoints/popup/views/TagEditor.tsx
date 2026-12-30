import type { ClipboardEvent, KeyboardEvent } from "react";
import { addTags, hasSeveralTags, TAG_LENGTH } from "@/lib/tags";
import { Icon } from "../Icon";

interface TagEditorProps {
  tags: string[];
  text: string;
  suggestions: string[];
  onText: (text: string) => void;
  onTags: (tags: string[]) => void;
}

/** Tag chips with a typing field and suggested tags. Enter or comma adds, Backspace removes the last. */
export function TagEditor({ tags, text, suggestions, onText, onTags }: TagEditorProps) {
  function addTag(raw: string) {
    const next = addTags(tags, raw);
    if (next.length > tags.length) onTags(next);
  }

  // "ai, agents, coding" pasted at once is three tags, not one long word.
  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text");
    if (!hasSeveralTags(pasted)) return;
    event.preventDefault();
    addTag(`${text},${pasted}`);
    onText("");
  }

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if ((event.key === "Enter" || event.key === ",") && text.trim()) {
      event.preventDefault();
      addTag(text);
      onText("");
    } else if (event.key === "Backspace" && !text && tags.length) {
      onTags(tags.slice(0, -1));
    } else if (event.key === "Escape" && text) {
      event.preventDefault();
      onText("");
    }
  }

  return (
    <>
      <div className="sv-tags" role="group" aria-label="Tags">
        {tags.map((tag) => (
          <span key={tag} className="sv-tag">
            {tag}
            <button type="button" aria-label={`Remove tag ${tag}`} onClick={() => onTags(tags.filter((t) => t !== tag))}>
              <Icon name="x" size={12} />
            </button>
          </span>
        ))}
        <input
          className="sv-tag-input"
          value={text}
          onChange={(e) => onText(e.target.value.replace(",", ""))}
          onKeyDown={onKey}
          onPaste={onPaste}
          onBlur={() => {
            if (text.trim()) {
              addTag(text);
              onText("");
            }
          }}
          placeholder={tags.length ? "Add tag" : "Add tags"}
          aria-label="Add a tag, then press Enter"
          maxLength={TAG_LENGTH}
        />
      </div>
      {suggestions.length > 0 && (
        <div className="sv-suggest" role="group" aria-label="Suggested tags">
          {suggestions.map((s) => (
            <button key={s} type="button" className="sv-suggest-btn" onClick={() => addTag(s)}>
              <Icon name="plus" size={12} />
              {s}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
