import { useEffect, useState } from "react";
import { WEB_BASE } from "@/lib/config";
import { clearDismissals, DEFAULT_SETTINGS, getSettings, type Settings, setSettings } from "@/lib/settings";
import { useAuth } from "@/lib/use-auth";
import { Icon } from "../popup/Icon";

export const PRIVACY_URL = `${WEB_BASE}/docs/extension/privacy`;

function Toggle({
  id,
  label,
  detail,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  detail: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="opt-row">
      <div className="opt-row-text">
        <label htmlFor={id} className="opt-label">
          {label}
        </label>
        <p className="opt-detail" id={`${id}-detail`}>
          {detail}
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={`${id}-detail`}
        className={`opt-switch ${checked ? "is-on" : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span className="opt-knob" aria-hidden="true" />
      </button>
    </div>
  );
}

function Account() {
  const auth = useAuth();
  const [starting, setStarting] = useState(false);
  if (auth.loading) {
    return (
      <div className="opt-row">
        <div className="spinner" role="status" aria-label="Checking your sign-in" />
      </div>
    );
  }
  if (auth.user) {
    return (
      <div className="opt-row">
        <div className="opt-row-text">
          <p className="opt-label">Signed in</p>
          <p className="opt-detail">{auth.user.email}</p>
        </div>
        <button type="button" className="btn-secondary btn-small" onClick={() => void auth.logout()}>
          Sign out
        </button>
      </div>
    );
  }
  return (
    <div className="opt-row">
      <div className="opt-row-text">
        <p className="opt-label">{auth.waiting ? "Waiting for you to approve" : "Not signed in"}</p>
        <p className="opt-detail">
          {auth.waiting
            ? "Approve the request in the tab that just opened."
            : "Sign in to add pages to Saved, which is private, and to suggest tools."}
        </p>
        {auth.error && (
          <p className="opt-error" role="alert">
            <Icon name="alert" size={14} />
            {auth.error}
          </p>
        )}
      </div>
      {auth.waiting ? (
        <button type="button" className="btn-secondary btn-small" onClick={() => void auth.cancel()}>
          Cancel
        </button>
      ) : (
        <button
          type="button"
          className="btn-primary btn-small"
          disabled={starting}
          onClick={() => {
            setStarting(true);
            auth
              .login()
              .catch(() => undefined)
              .finally(() => setStarting(false));
          }}
        >
          Sign in
        </button>
      )}
    </div>
  );
}

export default function Options() {
  const [settings, setLocal] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [shortcut, setShortcut] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const version = browser.runtime.getManifest().version;

  useEffect(() => {
    void getSettings().then((s) => {
      setLocal(s);
      setReady(true);
    });
    void browser.commands
      ?.getAll()
      .then((commands) => setShortcut(commands.find((c) => c.name === "save-page")?.shortcut || ""))
      .catch(() => setShortcut(""));
  }, []);

  function change(patch: Partial<Settings>) {
    setLocal((s) => ({ ...s, ...patch }));
    void setSettings(patch);
  }

  return (
    <main className="opt">
      <header className="opt-head">
        <img className="brand-logo" src="/logo.svg" alt="" width={20} height={20} />
        <h1 className="opt-title">Update Night</h1>
        <span className="opt-version">Version {version}</span>
      </header>

      <section className="opt-section" aria-labelledby="opt-account">
        <h2 id="opt-account">Account</h2>
        <Account />
      </section>

      <section className="opt-section" aria-labelledby="opt-pages" aria-busy={!ready}>
        <h2 id="opt-pages">On the pages you visit</h2>
        <Toggle
          id="opt-card"
          label='Show "On Update Night"'
          detail="When the site you are on is listed, show a small card and mark the toolbar button. To check, the extension sends the page address, without the part after ? or #."
          checked={settings.pageCard}
          onChange={(pageCard) => change({ pageCard })}
        />
        <Toggle
          id="opt-links"
          label="Mark links to listed tools"
          detail="Show a hint when you point at a link to a listed tool. To check, the extension sends up to 30 link addresses from each page."
          checked={settings.linkHints}
          onChange={(linkHints) => change({ linkHints })}
        />
        <div className="opt-row">
          <div className="opt-row-text">
            <p className="opt-label">Closed cards</p>
            <p className="opt-detail">
              {cleared ? "Done. Cards you closed show again." : "A card you close stays hidden for that site for 30 days."}
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary btn-small"
            disabled={cleared}
            onClick={() => void clearDismissals().then(() => setCleared(true))}
          >
            Show them again
          </button>
        </div>
      </section>

      <section className="opt-section" aria-labelledby="opt-newtabs" aria-busy={!ready}>
        <h2 id="opt-newtabs">New tabs</h2>
        {import.meta.env.FIREFOX ? (
          <div className="opt-row">
            <div className="opt-row-text">
              <p className="opt-label">Update Night on new tabs</p>
              <p className="opt-detail">
                Firefox itself decides what a new tab shows. To change it, open Firefox's settings, search for "New
                tabs" and pick Firefox Home. The rest of the extension keeps working.
              </p>
            </div>
          </div>
        ) : (
          <Toggle
            id="opt-newtab"
            label="Update Night on new tabs"
            detail="A new tab shows a search, recent news and tools, and your saves. When this is off, your browser's own new tab page opens."
            checked={settings.newTab}
            onChange={(newTab) => change({ newTab })}
          />
        )}
      </section>

      <section className="opt-section" aria-labelledby="opt-keys">
        <h2 id="opt-keys">Shortcuts</h2>
        <div className="opt-row">
          <div className="opt-row-text">
            <p className="opt-label">Save this page</p>
            <p className="opt-detail">
              {shortcut === null
                ? "Reading your shortcut"
                : shortcut
                  ? "Change it in your browser's extension shortcut settings."
                  : "No key is set. Pick one in your browser's extension shortcut settings."}
            </p>
          </div>
          {shortcut ? <kbd className="opt-kbd">{shortcut}</kbd> : null}
        </div>
        <div className="opt-row">
          <div className="opt-row-text">
            <p className="opt-label">Search from the address bar</p>
            <p className="opt-detail">Type un, a space, then what you need, and press Enter.</p>
          </div>
          <kbd className="opt-kbd">un</kbd>
        </div>
      </section>

      <section className="opt-section" aria-labelledby="opt-privacy">
        <h2 id="opt-privacy">Privacy</h2>
        <ul className="opt-list">
          <li>Your saves are private. Only you and your agents can read them.</li>
          <li>Page text is sent only when you save or suggest a page.</li>
          <li>Your settings stay in this browser. There are no ads and no tracking.</li>
        </ul>
        <a className="opt-link" href={PRIVACY_URL} target="_blank" rel="noreferrer">
          Read the full privacy note
          <Icon name="arrowUpRight" size={14} />
        </a>
      </section>
    </main>
  );
}
