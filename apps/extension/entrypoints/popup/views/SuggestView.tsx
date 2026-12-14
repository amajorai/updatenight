import { type FormEvent, useEffect, useRef, useState } from "react";
import { getCatalogEntryUrl } from "@/lib/catalog";
import { cleanTitle, domainOf, type PageMeta } from "@/lib/page-meta";
import { REQUEST_KINDS, type RequestKind, sendToolRequest, type ToolRequestResult } from "@/lib/tool-request";
import { Icon } from "../Icon";
import { openTab } from "./save-parts";

/** A first guess at the kind, from the address. The person can change it. */
export function guessKind(url: string): RequestKind {
  const lower = url.toLowerCase();
  if (/(^|[^a-z])mcp([^a-z]|$)|model-context-protocol|mcp-server/.test(lower)) return "mcp";
  if (/(^|[^a-z])skills?([^a-z]|$)/.test(lower)) return "skill";
  return "tool";
}

function firstName(meta: PageMeta): string {
  const base = meta.siteName || cleanTitle(meta) || domainOf(meta.url);
  return base.split(/\s[|:\-–]\s/)[0].trim().slice(0, 80);
}

export function SuggestView({ meta, onBack }: { meta: PageMeta; onBack: () => void }) {
  const [name, setName] = useState(() => firstName(meta));
  const [kind, setKind] = useState<RequestKind>(() => guessKind(meta.url));
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ToolRequestResult | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (result?.status === "sent" || result?.status === "listed" || result?.status === "requested") doneRef.current?.focus();
    else nameRef.current?.focus({ preventScroll: true });
  }, [result]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending || !name.trim()) return;
    setSending(true);
    setResult(null);
    const answer = await sendToolRequest({
      url: meta.canonicalUrl || meta.url,
      name,
      kind,
      note,
      ogTitle: meta.title || null,
      ogDescription: meta.description || null,
      ogImage: meta.cover,
    });
    setResult(answer);
    setSending(false);
  }

  if (result?.status === "sent" || result?.status === "listed" || result?.status === "requested") {
    const entryUrl =
      result.status === "listed" && result.entry ? getCatalogEntryUrl(result.entry.kind, result.entry.slug) : null;
    const title =
      result.status === "sent" ? "Thanks. Your suggestion is in." : result.status === "listed" ? "Already on Update Night" : "Already suggested";
    const detail =
      result.status === "sent"
        ? `A person reviews ${name.trim()} before it is listed.`
        : result.status === "listed"
          ? `${result.entry?.name || name.trim()} is in the directory.`
          : result.message;
    return (
      <div className="save-view">
        <div className="save-scroll">
          <div className="sv-done" role="status" aria-live="polite">
            <div className="sv-done-mark" aria-hidden="true">
              <Icon name="check" size={18} />
            </div>
            <div className="sv-done-text">
              <p className="sv-done-title">{title}</p>
              <p className="sv-muted">{detail}</p>
            </div>
          </div>
        </div>
        <div className="sv-footer">
          <button type="button" className="btn-secondary" onClick={onBack}>
            Back to save
          </button>
          {entryUrl ? (
            <button ref={doneRef} type="button" className="btn-primary" onClick={() => openTab(entryUrl)}>
              Open on Update Night
              <Icon name="arrowUpRight" size={15} />
            </button>
          ) : (
            <button ref={doneRef} type="button" className="btn-primary" onClick={() => window.close()}>
              Done
            </button>
          )}
        </div>
      </div>
    );
  }

  const problem =
    result === null
      ? null
      : result.status === "signed-out"
        ? "Your sign-in has ended. Sign in again from the popup, then send it."
        : result.status === "offline"
          ? "Update Night did not answer. Check your connection and send it again."
          : "message" in result
            ? result.message
            : null;

  return (
    <form className="save-view" onSubmit={submit} aria-busy={sending} aria-label="Suggest this page">
      <div className="save-scroll">
        <button type="button" className="sv-back" onClick={onBack}>
          <Icon name="chevronDown" size={14} />
          Back
        </button>
        <div className="sv-done-text">
          <p className="sv-done-title">Suggest for Update Night</p>
          <p className="sv-muted">
            Ask us to list this {kind === "mcp" ? "MCP server" : kind}. A person checks every suggestion before it goes
            live.
          </p>
        </div>
        <p className="sv-suggest-url sv-one-line" title={meta.url}>
          {domainOf(meta.url)}
        </p>
        <fieldset className="sv-fields" disabled={sending}>
          <label className="sv-field sv-labelled">
            <span>Name</span>
            <input
              ref={nameRef}
              className="sv-title-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              required
            />
          </label>
          <div className="sv-kinds" role="radiogroup" aria-label="Kind">
            {REQUEST_KINDS.map((k) => (
              <label key={k.value} className={`sv-kind ${kind === k.value ? "is-on" : ""}`}>
                <input
                  type="radio"
                  name="kind"
                  value={k.value}
                  checked={kind === k.value}
                  onChange={() => setKind(k.value)}
                />
                {k.label}
              </label>
            ))}
          </div>
          <label className="sv-field sv-labelled">
            <span>Why is it useful? (optional)</span>
            <textarea
              className="sv-note-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={1000}
            />
          </label>
        </fieldset>
      </div>
      {problem && (
        <div className="sv-alert is-error" role="alert">
          <Icon name="alert" size={16} />
          <div className="sv-alert-text">
            <p className="sv-alert-title">Not sent</p>
            <p>{problem}</p>
          </div>
        </div>
      )}
      <div className="sv-footer">
        <span className="sv-private">Sent with your account</span>
        <button type="submit" className="btn-primary sv-save" disabled={sending || !name.trim()}>
          {sending && <span className="btn-spinner" aria-hidden="true" />}
          {sending ? "Sending" : "Send suggestion"}
        </button>
      </div>
    </form>
  );
}
