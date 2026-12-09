import { useEffect, useState } from "react";
import "./style.css";
import { clearAuth, getToken, getUser, setToken, setUser } from "@/lib/storage";
import { getSession } from "@/lib/api";
import { startDeviceFlow } from "@/lib/auth";
import type { User, ViewTab } from "@/lib/types";
import { AuthView } from "./views/AuthView";
import { SearchView } from "./views/SearchView";
import { NewsView } from "./views/NewsView";
import { ChatView } from "./views/ChatView";
import { LibraryView } from "./views/LibraryView";
import { SaveView } from "./views/SaveView";

export default function App() {
  const [loading, setLoading] = useState(true);
  const [user, setUserState] = useState<User | null>(null);
  const [tab, setTab] = useState<ViewTab>("save");
  const [deviceCode, setDeviceCode] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    checkAuth();

    const onMessage = (msg: { type: string; token?: string; message?: string }) => {
      if (msg.type === "AUTH_COMPLETE" && msg.token) {
        setDeviceCode(null);
        setAuthError(null);
        setToken(msg.token).then(() => checkAuth());
      } else if (msg.type === "AUTH_FAILED") {
        setDeviceCode(null);
        setAuthError(msg.message ?? "Sign-in could not finish. Try again.");
      }
    };
    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, []);

  async function checkAuth() {
    const token = await getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const data = await getSession();
      if (data.user) {
        await setUser(data.user);
        setUserState(data.user);
      } else {
        await clearAuth();
      }
    } catch (error) {
      // No network (offline, server unreachable): keep the person signed in
      // with what was stored last time, so the Save view can say so. Any
      // answer from the server that is not a session still signs out.
      const cached = await getUser();
      if (error instanceof TypeError && cached) {
        setUserState(cached);
      } else {
        await clearAuth();
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin() {
    setAuthError(null);
    try {
      const flow = await startDeviceFlow();
      setDeviceCode(flow.deviceCode);
      await browser.tabs.create({ url: flow.verificationUriComplete });
      const response = await browser.runtime.sendMessage({
        type: "START_POLL",
        deviceCode: flow.deviceCode,
        interval: flow.interval,
        expiresIn: flow.expiresIn,
      });
      if (!response?.ok) {
        throw new Error("Could not start the sign-in check.");
      }
    } catch (error) {
      setDeviceCode(null);
      setAuthError(error instanceof Error ? error.message : "Sign-in could not start.");
      throw error;
    }
  }

  async function handleCancelLogin() {
    if (deviceCode) {
      await browser.runtime
        .sendMessage({ type: "STOP_POLL", deviceCode })
        .catch(() => undefined);
    }
    setDeviceCode(null);
    setAuthError(null);
  }

  async function handleLogout() {
    await clearAuth();
    setUserState(null);
    setAuthError(null);
  }

  if (loading) {
    return (
      <div className="popup centered">
        <div className="spinner" role="status" aria-label="Loading" />
      </div>
    );
  }

  if (!user) {
    return <AuthView error={authError} onCancel={handleCancelLogin} onLogin={handleLogin} />;
  }

  const tabs: { id: ViewTab; label: string }[] = [
    { id: "save", label: "Save" },
    { id: "search", label: "Search" },
    { id: "news", label: "News" },
    { id: "chat", label: "Chat" },
    { id: "library", label: "Library" },
  ];
  const displayName = user.name?.split(" ")[0] ?? user.email.split("@")[0];

  return (
    <div className="popup">
      <header className="popup-header">
        <div className="popup-brand">
          <img className="brand-logo" src="/logo.svg" alt="" width={16} height={16} />
          <span className="brand-name">Update Night</span>
          <button
            type="button"
            className="user-btn"
            onClick={handleLogout}
            title={`Signed in as ${user.email}`}
          >
            Sign out {displayName}
          </button>
        </div>
        <nav className="tab-bar" aria-label="Sections">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tab-btn ${tab === t.id ? "active" : ""}`}
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>
      <div className={`popup-body ${tab === "save" ? "is-save" : ""}`}>
        {tab === "save" && <SaveView />}
        {tab === "search" && <SearchView />}
        {tab === "news" && <NewsView />}
        {tab === "chat" && <ChatView />}
        {tab === "library" && <LibraryView />}
      </div>
    </div>
  );
}
