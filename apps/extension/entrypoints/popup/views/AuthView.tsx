import { useEffect, useState } from "react";
import { Icon } from "../Icon";

interface Props {
  onLogin: () => Promise<void>;
  onCancel: () => Promise<void>;
  error?: string | null;
}

export function AuthView({ onLogin, onCancel, error }: Props) {
  const [loading, setLoading] = useState(false);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (error) {
      setWaiting(false);
      setLoading(false);
    }
  }, [error]);

  async function handle() {
    setLoading(true);
    try {
      await onLogin();
      setWaiting(true);
    } catch {
      setLoading(false);
    }
  }

  return (
    <div className="auth-view">
      <div className="auth-brand">
        <img className="brand-logo" src="/logo.svg" alt="" width={20} height={20} />
        <span className="brand-name">Update Night</span>
      </div>

      <div className="auth-body">
        <h1 className="auth-title">Save what you find</h1>
        <p className="auth-tagline">
          Keep tools, repos, MCP servers and reads in your own library. It is private: only you and
          your agents can read it.
        </p>

        {waiting ? (
          <div className="auth-status" role="status">
            <div className="spinner" aria-hidden="true" />
            <div>
              <p className="auth-status-title">Waiting for you to approve</p>
              <p className="auth-status-text">Approve the request in the tab that just opened.</p>
            </div>
          </div>
        ) : null}

        {error && (
          <p role="alert" className="auth-error">
            <Icon name="alert" size={14} />
            {error}
          </p>
        )}
      </div>

      <div className="auth-actions">
        {waiting ? (
          <button
            type="button"
            className="btn-secondary auth-btn"
            onClick={async () => {
              await onCancel();
              setWaiting(false);
              setLoading(false);
            }}
          >
            Cancel
          </button>
        ) : (
          <button type="button" className="btn-primary auth-btn" onClick={handle} disabled={loading} aria-busy={loading}>
            {loading && <span className="btn-spinner" aria-hidden="true" />}
            Sign in
          </button>
        )}
        <p className="auth-fine">
          <Icon name="lock" size={12} />
          Your library is private
        </p>
      </div>
    </div>
  );
}
