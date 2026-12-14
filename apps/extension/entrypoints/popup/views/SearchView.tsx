import { useState, useCallback } from "react";
import { searchEntries, saveEntry, unsaveByEntryId } from "@/lib/api";
import { getCatalogEntryUrl } from "@/lib/catalog";
import type { Entry } from "@/lib/types";
import { Icon } from "../Icon";

type Kind = "" | "tool" | "skill" | "mcp";

export function SearchView() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("");
  const [results, setResults] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const doSearch = useCallback(async (query: string, k: Kind) => {
    if (!query.trim()) return;
    setLoading(true);
    setSearched(true);
    setError(false);
    setResults([]);
    try {
      const res = await searchEntries(query, k || undefined);
      setResults((res.items ?? []) as Entry[]);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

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
    } catch {
      setSaveError(`${entry.name} could not be ${saved.has(id) ? "removed" : "saved"}. Try again.`);
    }
  }

  function openEntry(entry: Entry) {
    const url = getCatalogEntryUrl(entry.kind, entry.slug);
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
        <select
          className="kind-select"
          aria-label="Kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as Kind)}
        >
          <option value="">All</option>
          <option value="tool">Tools</option>
          <option value="skill">Skills</option>
          <option value="mcp">MCPs</option>
        </select>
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
            <button className="btn-ghost" onClick={() => doSearch(q, kind)} type="button">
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
    <div className="entry-card" onClick={onClick} role="button" tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onClick()}>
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
          <span className="kind-badge">{entry.kind}</span>
        </div>
      </div>
      <button
        type="button"
        className={`save-btn ${isSaved ? "saved" : ""}`}
        onClick={(e) => { e.stopPropagation(); onSave(); }}
        title={isSaved ? "Remove from library" : "Save to library"}
        aria-label={isSaved ? `Remove ${entry.name} from your library` : `Save ${entry.name} to your library`}
        aria-pressed={isSaved}
      >
        <Icon name={isSaved ? "bookmarkCheck" : "bookmark"} size={16} />
      </button>
    </div>
  );
}
