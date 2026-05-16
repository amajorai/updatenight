import { useState } from "react";

interface Props {
  onLogin: () => Promise<void>;
}

export function AuthView({ onLogin }: Props) {
  const [loading, setLoading] = useState(false);
  const [waiting, setWaiting] = useState(false);

  async function handle() {
    setLoading(true);
    try {
      await onLogin();
      setWaiting(true);
    } catch {
      setLoading(false);
    }
  }

  if (waiting) {
    return (
      <div className="auth-view">
        <div className="auth-logo">Update Night</div>
        <div className="auth-status">
          <div className="spinner" />
          <span>Waiting for authorization in browser…</span>
          <span style={{ fontSize: "10px", color: "var(--text3)" }}>
            Approve the request in the browser tab that opened
          </span>
        </div>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => setWaiting(false)}
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div className="auth-view">
      <div className="auth-logo">Update Night</div>
      <p className="auth-tagline">
        Discover AI tools, skills, and MCPs. Sign in to search, save, and chat
        with the catalog.
      </p>
      <button
        type="button"
        className="auth-btn"
        onClick={handle}
        disabled={loading}
      >
        {loading ? "Opening browser…" : "Sign in to Update Night"}
      </button>
    </div>
  );
}
