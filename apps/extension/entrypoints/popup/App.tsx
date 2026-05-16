import { useEffect, useState } from "react";
import "./style.css";
import { clearAuth, getToken, setToken, setUser } from "@/lib/storage";
import { getSession } from "@/lib/api";
import { startDeviceFlow } from "@/lib/auth";
import type { User, ViewTab } from "@/lib/types";
import { AuthView } from "./views/AuthView";
import { SearchView } from "./views/SearchView";
import { NewsView } from "./views/NewsView";
import { ChatView } from "./views/ChatView";
import { LibraryView } from "./views/LibraryView";

export default function App() {
  const [loading, setLoading] = useState(true);
  const [user, setUserState] = useState<User | null>(null);
  const [tab, setTab] = useState<ViewTab>("search");

  useEffect(() => {
    checkAuth();

    const onMessage = (msg: { type: string; token?: string }) => {
      if (msg.type === "AUTH_COMPLETE" && msg.token) {
        setToken(msg.token).then(() => checkAuth());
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
    } catch {
      await clearAuth();
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin() {
    const flow = await startDeviceFlow();
    browser.tabs.create({ url: flow.verificationUriComplete });
    browser.runtime.sendMessage({
      type: "START_POLL",
      deviceCode: flow.deviceCode,
      interval: flow.interval,
    });
  }

  async function handleLogout() {
    await clearAuth();
    setUserState(null);
  }

  if (loading) {
    return (
      <div className="popup centered">
        <div className="spinner" />
      </div>
    );
  }

  if (!user) {
    return <AuthView onLogin={handleLogin} />;
  }

  const tabs: ViewTab[] = ["search", "news", "chat", "library"];

  return (
    <div className="popup">
      <header className="popup-header">
        <span className="logo-mark">UN</span>
        <nav className="tab-bar">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              className={`tab-btn ${tab === t ? "active" : ""}`}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </nav>
        <button type="button" className="user-btn" onClick={handleLogout} title="Sign out">
          {user.name?.split(" ")[0] ?? user.email.split("@")[0]} ↩
        </button>
      </header>
      <div className="popup-body">
        {tab === "search" && <SearchView />}
        {tab === "news" && <NewsView />}
        {tab === "chat" && <ChatView />}
        {tab === "library" && <LibraryView />}
      </div>
    </div>
  );
}
