import type { RefObject } from "react";
import { describeLibraryError, LibraryApiError } from "@/lib/self-library";
import { Icon } from "../Icon";

interface SaveAlertProps {
  /** Why the save failed, or null when there is no connection. */
  error: unknown;
  /** Retry was pressed and the connection is still away. */
  stillOffline: boolean;
  retryRef: RefObject<HTMLButtonElement | null>;
  onRetry: () => void;
  onSignIn: () => void;
}

/** Says why a save did not go through, with the one thing that helps: Sign in, Retry, or nothing. */
export function SaveAlert({ error, stillOffline, retryRef, onRetry, onSignIn }: SaveAlertProps) {
  const failure = error === null ? null : describeLibraryError(error);
  const reason = error instanceof LibraryApiError ? error.reason : null;
  const signedOut = reason === "unauthorized";
  return (
    <div className={`sv-alert ${failure && !signedOut ? "is-error" : ""}`} role="alert">
      <Icon name={failure ? "alert" : "wifiOff"} size={16} />
      <div className="sv-alert-text">
        <p className="sv-alert-title">{failure ? failure.title : stillOffline ? "Still offline" : "You are offline"}</p>
        <p>{failure ? failure.detail : "Nothing is saved until you are back online. Your edits stay here."}</p>
      </div>
      {/* The address of the page cannot be made shorter here, so trying again never helps. */}
      {reason !== "too-long" && (
        <button ref={retryRef} type="button" className="btn-secondary btn-small" onClick={signedOut ? onSignIn : onRetry}>
          {!signedOut && <Icon name="retry" size={13} />}
          {signedOut ? "Sign in" : "Retry"}
        </button>
      )}
    </div>
  );
}
