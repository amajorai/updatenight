import {
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { sampleColour } from "@/lib/colour";
import { type PageMeta, SAVE_TYPES, domainOf, isSavableUrl, saveTypeLabel, suggestTags } from "@/lib/page-meta";
import {
  buildSaveInput,
  type DirectoryMatch,
  draftFromMeta,
  findDirectoryEntry,
  readTabMeta,
  type SaveDraft,
  type TabLike,
} from "@/lib/save-flow";
import {
  deleteLibraryItem,
  describeLibraryError,
  getLastFolder,
  LIBRARY_URL,
  LibraryApiError,
  type LibraryFolder,
  type LibraryItem,
  listFolders,
  lookupLibraryItem,
  saveLibraryItem,
  setLastFolder,
} from "@/lib/self-library";
import { getCatalogEntryUrl } from "@/lib/catalog";
import { Icon } from "../Icon";

type Phase =
  | { name: "loading" }
  | { name: "unsupported" }
  | { name: "ready" }
  | { name: "saving" }
  | { name: "error"; error: unknown }
  | { name: "offline" }
  | { name: "saved"; item: LibraryItem; undoing: boolean; undoError: string | null }
  | { name: "already"; item: LibraryItem };

type FolderState = { status: "loading" } | { status: "ready"; folders: LibraryFolder[] } | { status: "failed" };

const MAX_TAGS = 12;

/** The tab the popup is about. Opened as a tab itself, the last page looked at. */
async function resolveTargetTab(): Promise<TabLike | null> {
  const own = browser.runtime.getURL("/");
  const [active] = await browser.tabs.query({ active: true, currentWindow: true });
  if (active && !active.url?.startsWith(own)) return active;
  // Opened as a tab (not as the popup): the page the person was last on.
  const tabs = await browser.tabs.query({});
  return (
    tabs
      .filter((t) => !t.url?.startsWith(own))
      .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0] ?? null
  );
}

function openTab(url: string) {
  void browser.tabs.create({ url });
}

function savedWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(seconds / 86400), "day");
  return `on ${date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
}

export function SaveView() {
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [draft, setDraft] = useState<SaveDraft | null>(null);
  const [entry, setEntry] = useState<DirectoryMatch | null>(null);
  const [folders, setFolders] = useState<FolderState>({ status: "loading" });
  const [colour, setColour] = useState<string | null>(null);
  const [coverBroken, setCoverBroken] = useState(false);
  const [tagText, setTagText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [offlineTries, setOfflineTries] = useState(0);
  const titleRef = useRef<HTMLInputElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);

  const update = (patch: Partial<SaveDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const load = useCallback(async () => {
    setPhase({ name: "loading" });
    let tab: TabLike | null = null;
    try {
      tab = await resolveTargetTab();
    } catch {}
    if (!tab || !isSavableUrl(tab.url)) {
      setPhase({ name: "unsupported" });
      return;
    }
    const pageMeta = await readTabMeta(tab);
    setMeta(pageMeta);

    const [match, saved, lastFolder] = await Promise.all([
      findDirectoryEntry(pageMeta),
      lookupLibraryItem(pageMeta.url).catch(() => null),
      getLastFolder().catch(() => null),
    ]);
    setEntry(match);
    const next = draftFromMeta(pageMeta, match);
    next.folderId = lastFolder;
    setDraft(next);

    if (saved) {
      setPhase({ name: "already", item: saved });
    } else if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setPhase({ name: "offline" });
    } else {
      setPhase({ name: "ready" });
    }

    listFolders()
      .then((list) => {
        setFolders({ status: "ready", folders: list });
        // A remembered folder that is gone falls back to no folder.
        if (lastFolder && !list.some((f) => f._id === lastFolder)) update({ folderId: null });
      })
      .catch(() => setFolders({ status: "failed" }));

    sampleColour(pageMeta.cover ?? pageMeta.favicon).then((c) => {
      if (c) setColour(c);
      else if (pageMeta.cover && pageMeta.favicon) sampleColour(pageMeta.favicon).then(setColour);
    });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Focus follows the state: the title to start, the main action after.
  useEffect(() => {
    if (phase.name === "ready") {
      if (notice) saveRef.current?.focus();
      else titleRef.current?.focus({ preventScroll: true });
    }
    if (phase.name === "saved" || phase.name === "already") primaryRef.current?.focus();
    if (phase.name === "error" || phase.name === "offline") retryRef.current?.focus();
  }, [phase.name, notice]);

  useEffect(() => {
    const online = () => setPhase((p) => (p.name === "offline" ? { name: "ready" } : p));
    const offline = () => setPhase((p) => (p.name === "ready" ? { name: "offline" } : p));
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, []);

  // Esc closes the popup (a field with typed tag text clears that first).
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.tagName === "SELECT") return;
      event.preventDefault();
      window.close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  async function save() {
    if (!meta || !draft) return;
    if (phase.name === "saving") return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setPhase({ name: "offline" });
      return;
    }
    setNotice(null);
    setPhase({ name: "saving" });
    try {
      const pendingTag = tagText.trim().toLowerCase();
      const tags = pendingTag && !draft.tags.includes(pendingTag) ? [...draft.tags, pendingTag] : draft.tags;
      if (pendingTag) {
        setTagText("");
        update({ tags });
      }
      const { item, created } = await saveLibraryItem(
        buildSaveInput(meta, { ...draft, tags }, "popup", { entryId: entry?._id ?? null })
      );
      void setLastFolder(draft.folderId);
      setPhase(created ? { name: "saved", item, undoing: false, undoError: null } : { name: "already", item });
    } catch (error) {
      setPhase(
        error instanceof LibraryApiError && error.reason === "offline"
          ? { name: "offline" }
          : { name: "error", error }
      );
    }
  }

  async function undo() {
    if (phase.name !== "saved") return;
    const item = phase.item;
    setPhase({ ...phase, undoing: true, undoError: null });
    try {
      await deleteLibraryItem(item._id);
      setNotice("Removed from your library. Nothing was kept.");
      setPhase({ name: "ready" });
    } catch (error) {
      setPhase({
        name: "saved",
        item,
        undoing: false,
        undoError:
          error instanceof LibraryApiError && error.reason === "not-found"
            ? "Undo did not go through (404). The save is still in your library."
            : "Undo did not go through. The save is still in your library.",
      });
    }
  }

  function retry() {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      // Still offline: say so, and keep the edits.
      setOfflineTries((n) => n + 1);
      setPhase({ name: "offline" });
      return;
    }
    setOfflineTries(0);
    void save();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void save();
  }

  function onFormKey(event: KeyboardEvent<HTMLFormElement>) {
    // Ctrl or Cmd + Enter saves from any field, the note included.
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void save();
    }
  }

  function addTag(raw: string) {
    if (!draft) return;
    const tag = raw.trim().replace(/^#/, "").toLowerCase().slice(0, 32);
    if (!tag || draft.tags.includes(tag) || draft.tags.length >= MAX_TAGS) return;
    update({ tags: [...draft.tags, tag] });
  }

  function onTagKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if ((event.key === "Enter" || event.key === ",") && tagText.trim()) {
      event.preventDefault();
      addTag(tagText);
      setTagText("");
    } else if (event.key === "Backspace" && !tagText && draft?.tags.length) {
      update({ tags: draft.tags.slice(0, -1) });
    } else if (event.key === "Escape" && tagText) {
      event.preventDefault();
      setTagText("");
    }
  }

  if (phase.name === "loading" || (!meta && phase.name !== "unsupported")) {
    return (
      <div className="save-view" aria-busy="true">
        <div className="save-scroll">
          <div className="sv-cover sv-skeleton" />
          <div className="sv-skel-line" style={{ width: "80%" }} />
          <div className="sv-skel-line" style={{ width: "60%" }} />
          <p className="sr-only" role="status">Reading this page</p>
        </div>
      </div>
    );
  }

  if (phase.name === "unsupported" || !meta || !draft) {
    return (
      <div className="save-view">
        <div className="sv-empty">
          <p className="sv-empty-title">Nothing to save on this page</p>
          <p className="sv-muted">
            Browser pages and extension stores can't be saved. Open a web page, then press Save.
          </p>
        </div>
      </div>
    );
  }

  const domain = domainOf(meta.url);
  const coverStyle = colour ? ({ "--page-colour": colour } as CSSProperties) : undefined;
  const entryUrl = entry ? getCatalogEntryUrl(entry.kind, entry.slug) : null;

  if (phase.name === "saved" || phase.name === "already") {
    const item = phase.item;
    const folderName =
      item.folder?.name ??
      (folders.status === "ready" ? folders.folders.find((f) => f._id === item.folderId)?.name : undefined) ??
      null;
    const already = phase.name === "already";
    return (
      <div className="save-view" style={coverStyle}>
        <div className="save-scroll">
          <div className="sv-done" role="status" aria-live="polite">
            <div className="sv-done-mark" aria-hidden="true">
              <Icon name="check" size={18} />
            </div>
            <div className="sv-done-text">
              <p className="sv-done-title">{already ? "Already in your library" : "Saved to your library"}</p>
              <p className="sv-muted">
                {already ? `Saved ${savedWhen(item.createdAt)}` : "Private. Only you and your agents can read it."}
              </p>
            </div>
          </div>

          <div className="sv-summary">
            <Thumb cover={item.cover ?? draft.cover} favicon={item.favicon ?? meta.favicon} />
            <div className="sv-summary-text">
              <p className="sv-summary-title">{item.title || draft.title}</p>
              <p className="sv-muted sv-one-line">{domain}</p>
            </div>
          </div>

          <dl className="sv-facts">
            <div>
              <dt>Folder</dt>
              <dd>
                <Icon name="folder" size={14} />
                {folderName ?? "No folder"}
              </dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>{saveTypeLabel(item.type ?? draft.type)}</dd>
            </div>
            {item.tags?.length ? (
              <div>
                <dt>Tags</dt>
                <dd className="sv-fact-tags">
                  {item.tags.map((t) => (
                    <span key={t} className="sv-tag sv-tag-static">
                      {t}
                    </span>
                  ))}
                </dd>
              </div>
            ) : null}
            {item.note ? (
              <div>
                <dt>Note</dt>
                <dd className="sv-fact-note">{item.note}</dd>
              </div>
            ) : null}
            {item.entry || (entry && item.entryId === entry._id) ? (
              <div>
                <dt>Linked</dt>
                <dd>{item.entry?.name ?? entry?.name} in the directory</dd>
              </div>
            ) : null}
          </dl>

          {phase.name === "saved" && phase.undoError && (
            <p className="sv-inline-error" role="alert">
              <Icon name="alert" size={14} />
              {phase.undoError}
            </p>
          )}
        </div>
        <div className="sv-footer">
          {phase.name === "saved" && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void undo()}
              disabled={phase.undoing}
              aria-busy={phase.undoing}
            >
              {phase.undoing ? <span className="btn-spinner" aria-hidden="true" /> : <Icon name="undo" size={15} />}
              {phase.undoing ? "Undoing" : "Undo"}
            </button>
          )}
          {already && (
            <span className="sv-private">
              <Icon name="lock" size={14} />
              Private
            </span>
          )}
          <button ref={primaryRef} type="button" className="btn-primary" onClick={() => openTab(LIBRARY_URL)}>
            Open in library
            <Icon name="arrowUpRight" size={15} />
          </button>
        </div>
      </div>
    );
  }

  const saving = phase.name === "saving";
  const failure = phase.name === "error" ? describeLibraryError(phase.error) : null;
  const signedOut =
    phase.name === "error" && phase.error instanceof LibraryApiError && phase.error.reason === "unauthorized";
  const suggestions = suggestTags(meta, draft.tags);

  return (
    <form
      className="save-view"
      style={coverStyle}
      onSubmit={onSubmit}
      onKeyDown={onFormKey}
      aria-busy={saving}
      aria-label="Save this page"
    >
      <div className="save-scroll">
        <Cover
          cover={coverBroken ? null : draft.cover}
          favicon={meta.favicon}
          domain={domain}
          onBroken={() => setCoverBroken(true)}
        />

        {notice && (
          <p className="sv-notice" role="status">
            {notice}
          </p>
        )}

        {entry && (
          <div className="sv-entry">
            <EntryLogo key={entry.logo ?? meta.favicon ?? entry._id} src={entry.logo ?? meta.favicon} name={entry.name} />
            <div className="sv-entry-text">
              <p className="sv-entry-name">
                In the directory:{" "}
                {entryUrl ? (
                  <a href={entryUrl} target="_blank" rel="noreferrer">
                    {entry.name}
                  </a>
                ) : (
                  entry.name
                )}
              </p>
              <p className="sv-muted">Your save links to its directory page.</p>
            </div>
            <Icon name="link" size={15} />
          </div>
        )}

        <fieldset className="sv-fields" disabled={saving}>
          <label className="sv-field">
            <span className="sr-only">Title</span>
            <input
              ref={titleRef}
              className="sv-title-input"
              value={draft.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="Title"
              maxLength={300}
            />
          </label>
          <label className="sv-field">
            <span className="sr-only">Description</span>
            <textarea
              className="sv-desc-input"
              value={draft.description}
              onChange={(e) => update({ description: e.target.value })}
              placeholder="Add a description"
              rows={2}
              maxLength={600}
            />
          </label>

          <div className="sv-row">
            <label className="sv-chip sv-type">
              <span aria-hidden="true">{saveTypeLabel(draft.type)}</span>
              <select
                aria-label={`Type, detected as ${saveTypeLabel(draft.type)}`}
                value={draft.type}
                onChange={(e) => update({ type: e.target.value as SaveDraft["type"] })}
              >
                {SAVE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <Icon name="chevronDown" size={13} />
            </label>
            <span className="sv-domain sv-one-line">{domain}</span>
          </div>

          <div className="sv-tags" role="group" aria-label="Tags">
            {draft.tags.map((tag) => (
              <span key={tag} className="sv-tag">
                {tag}
                <button
                  type="button"
                  aria-label={`Remove tag ${tag}`}
                  onClick={() => update({ tags: draft.tags.filter((t) => t !== tag) })}
                >
                  <Icon name="x" size={12} />
                </button>
              </span>
            ))}
            <input
              className="sv-tag-input"
              value={tagText}
              onChange={(e) => setTagText(e.target.value.replace(",", ""))}
              onKeyDown={onTagKey}
              onBlur={() => {
                if (tagText.trim()) {
                  addTag(tagText);
                  setTagText("");
                }
              }}
              placeholder={draft.tags.length ? "Add tag" : "Add tags"}
              aria-label="Add a tag, then press Enter"
              maxLength={32}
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

          <label className="sv-field">
            <span className="sr-only">Note</span>
            <textarea
              className="sv-note-input"
              value={draft.note}
              onChange={(e) => update({ note: e.target.value })}
              placeholder="Add a note, only you see it"
              rows={2}
              maxLength={4000}
            />
          </label>

          <label className="sv-folder">
            <Icon name="folder" size={15} />
            <span className="sv-folder-label">Folder</span>
            <select
              value={draft.folderId ?? ""}
              onChange={(e) => update({ folderId: e.target.value || null })}
              disabled={folders.status === "loading"}
            >
              <option value="">{folders.status === "loading" ? "Loading folders" : "No folder"}</option>
              {folders.status === "ready" &&
                folders.folders.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.name}
                  </option>
                ))}
            </select>
            <Icon name="chevronDown" size={13} />
          </label>
          {folders.status === "failed" && <p className="sv-hint">Your folders could not load. The save goes in no folder.</p>}
        </fieldset>
      </div>

      {(failure || phase.name === "offline") && (
        <div className={`sv-alert ${failure && !signedOut ? "is-error" : ""}`} role="alert">
          <Icon name={phase.name === "offline" ? "wifiOff" : "alert"} size={16} />
          <div className="sv-alert-text">
            <p className="sv-alert-title">
              {failure ? failure.title : offlineTries > 0 ? "Still offline" : "You are offline"}
            </p>
            <p>
              {failure
                ? failure.detail
                : "Nothing is saved until you are back online. Your edits stay here."}
            </p>
          </div>
          <button ref={retryRef} type="button" className="btn-secondary btn-small" onClick={retry}>
            <Icon name="retry" size={13} />
            Retry
          </button>
        </div>
      )}

      <div className="sv-footer">
        <span className="sv-private" title="Only you and your agents can read your library">
          <Icon name="lock" size={14} />
          Private
        </span>
        <button
          ref={saveRef}
          type="submit"
          className="btn-primary sv-save"
          disabled={saving || phase.name === "offline"}
          aria-busy={saving}
        >
          {saving && <span className="btn-spinner" aria-hidden="true" />}
          {saving ? "Saving" : "Save"}
        </button>
      </div>
    </form>
  );
}

function Cover({
  cover,
  favicon,
  domain,
  onBroken,
}: {
  cover: string | null;
  favicon: string | null;
  domain: string;
  onBroken: () => void;
}) {
  const [faviconOk, setFaviconOk] = useState(true);
  if (cover) {
    return (
      <div className="sv-cover">
        <img src={cover} alt="" onError={onBroken} />
      </div>
    );
  }
  return (
    <div className="sv-cover sv-cover-plain">
      {favicon && faviconOk ? (
        <span className="sv-cover-logo">
          <img src={favicon} alt="" onError={() => setFaviconOk(false)} />
        </span>
      ) : null}
      <span className="sv-cover-domain">{domain}</span>
    </div>
  );
}

function Thumb({ cover, favicon }: { cover: string | null; favicon: string | null }) {
  const [src, setSrc] = useState(cover ?? favicon);
  if (!src) return <span className="sv-thumb" aria-hidden="true" />;
  return (
    <span className={`sv-thumb ${src === cover ? "" : "is-logo"}`} aria-hidden="true">
      <img src={src} alt="" onError={() => setSrc(src === cover && favicon ? favicon : null)} />
    </span>
  );
}

function EntryLogo({ src, name }: { src: string | null | undefined; name: string }) {
  const [ok, setOk] = useState(Boolean(src));
  if (!ok || !src) {
    return (
      <span className="sv-entry-logo is-initial" aria-hidden="true">
        {name.trim().charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <span className="sv-entry-logo" aria-hidden="true">
      <img src={src} alt="" onError={() => setOk(false)} />
    </span>
  );
}
