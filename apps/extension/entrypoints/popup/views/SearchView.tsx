import { useCallback, useRef, useState } from "react";
import { activates } from "@/lib/activate-key";
import { endsSignIn, getSavedEntryIds, saveEntry, searchEntries, unsaveByEntryId } from "@/lib/api";
import { getEntryPageUrl } from "@/lib/catalog";
import { saveTypeLabel, typeFromEntryKind } from "@/lib/page-meta";
import type { Entry } from "@/lib/types";
import { Icon } from "../Icon";
import { PickField } from "./PickField";

type Kind = "" | "tool" | "skill" | "mcp";

const KINDS: { label: string; value: Kind }[] = [
  { label: "All", value: "" },
  { label: "Tools", value: "tool" },
  { label: "Skills", value: "skill" },
  { label: "MCPs", value: "mcp" },
];

export function SearchView({ onSignedOut }: { onSignedOut: () => void }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("");
  const [results, setResults] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // The words of the last search, and its number: a slow older answer must not replace a newer one.
  const askedRef = useRef("");
  const searchRef = useRef(0);

  const doSearch = useCallback(async (query: string, k: Kind) => {
    if (!query.trim()) return;
    askedRef.current = query;
    searchRef.current += 1;
    const mine = searchRef.current;
    setLoading(true);
    setSearched(true);
    setError(false);
    setResults([]);
    try {
      const res = await searchEntries(query, k || undefined);
      if (mine !== searchRef.current) return;
      const found = res.items ?? [];
      setResults(found);
      // Without this answer the bookmarks still work; they only start empty.
      getSavedEntryIds(found.map((entry) => entry._id))
        .then((ids) => {
          if (mine === searchRef.current) setSaved((s) => new Set([...s, ...ids]));
        })
        .catch(() => undefined);
    } catch {
      if (mine === searchRef.current) setError(true);
    } finally {
      if (mine === searchRef.current) setLoading(false);
    }
  }, []);

  function changeKind(next: Kind) {
    setKind(next);
    void doSearch(askedRef.current, next);
  }

  function handleKey(e: React.KeyboardEvent<HTMLInputElement>) {
    // Enter that confirms an IME candidate must not search.
    if (e.key === "Enter" && !(e.nativeEvent.isComposing || e.keyCode === 229)) doSearch(q, kind);
  }

  async function toggleSave(entry: Entry) {
    const id = entry._id;
    setSaveError(null);
    try {
      if (saved.has(id)) {
        await unsaveByEntryId(id);
        setSaved((s) => { const n = new Set(s); n.delete(id); return n; });
      } else {
        await saveEntry(id);
        setSaved((s) => new Set(s).add(id));
      }
    } catch (err) {
      if (endsSignIn(err)) {
        onSignedOut();
        return;
      }
      setSaveError(`${entry.name} could not be ${saved.has(id) ? "removed" : "saved"}. Try again.`);
    }
  }

  function openEntry(entry: Entry) {
    const url = getEntryPageUrl(entry);
    if (url) {
      browser.tabs.create({ url });
    }
  }

  return (
    <>
      <div className="search-bar">
        <input
          className="search-input"
          type="text"
          placeholder="Search tools, skills and MCPs"
          aria-label="Search Update Night"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={handleKey}
          autoFocus
        />
        <PickField className="kind-select" label="Kind" onChange={changeKind} options={KINDS} value={kind}>
          <span>{KINDS.find((option) => option.value === kind)?.label}</span>
        </PickField>
      </div>
      <div className="popup-body" style={{ flex: 1 }}>
        {loading && (
          <div className="loading-row">
            <div className="spinner" />
          </div>
        )}
        {saveError && (
          <p className="sv-inline-error" role="alert">
            <Icon name="alert" size={14} />
            {saveError}
          </p>
        )}
        {!loading && error && (
          <div className="empty-state" role="alert">
            <div>Search failed. Try again.</div>
            <button className="btn-ghost" onClick={() => void doSearch(askedRef.current, kind)} type="button">
              Try again
            </button>
          </div>
        )}
        {!loading && !error && searched && results.length === 0 && (
          <div className="empty-state">
            <div>Nothing found</div>
            <div className="empty-text">Try other words, or another kind.</div>
          </div>
        )}
        {!loading && !searched && (
          <div className="empty-state">
            <Icon name="search" size={22} />
            <div>Search the directory</div>
            <div className="empty-text">Type what you need, then press Enter.</div>
          </div>
        )}
        {!loading && results.length > 0 && (
          <div className="entry-list">
            {results.map((entry) => (
              <EntryCard
                key={entry._id}
                entry={entry}
                isSaved={saved.has(entry._id)}
                onSave={() => toggleSave(entry)}
                onClick={() => openEntry(entry)}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function EntryCard({
  entry,
  isSaved,
  onSave,
  onClick,
}: {
  entry: Entry;
  isSaved: boolean;
  onSave: () => void;
  onClick: () => void;
}) {
  return (
    <div className="entry-card" onClick={onClick} role="button" tabIndex={0} onKeyDown={(e) => activates(e) && onClick()}>
      {entry.ogImage ? (
        <img className="entry-img" src={entry.ogImage} alt="" />
      ) : (
        <div className="entry-img-placeholder" aria-hidden="true">
          {entry.name.trim().charAt(0).toUpperCase()}
        </div>
      )}
      <div className="entry-info">
        <div className="entry-name">{entry.name}</div>
        <div className="entry-tagline">{entry.tagline}</div>
        <div className="entry-meta">
          <span className="kind-badge">{saveTypeLabel(typeFromEntryKind(entry.kind) ?? "tool")}</span>
        </div>
      </div>
      <button
        type="button"
        className={`save-btn ${isSaved ? "saved" : ""}`}
        onClick={(e) => { e.stopPropagation(); onSave(); }}
        title={isSaved ? "Remove from Saved" : "Add to Saved"}
        aria-label={isSaved ? `Remove ${entry.name} from Saved` : `Add ${entry.name} to Saved`}
        aria-pressed={isSaved}
      >
        <Icon name={isSaved ? "bookmarkCheck" : "bookmark"} size={16} />
      </button>
    </div>
  );
}
