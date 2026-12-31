// Sign-in state for the popup and the options page. Sign-in is the device
// flow: the website shows the code, the background waits for the approval.

import { useCallback, useEffect, useRef, useState } from "react";
import { endsSignIn, getSession } from "./api";
import { sendSignOut, startDeviceFlow } from "./auth";
import { getPendingSignIn, RESUME_POLL } from "./pending-sign-in";
import { clearAuth, getToken, getUser, setToken, setUser, TOKEN_KEY } from "./storage";
import type { User } from "./types";

export interface AuthState {
  loading: boolean;
  user: User | null;
  waiting: boolean;
  error: string | null;
  login: () => Promise<void>;
  cancel: () => Promise<void>;
  logout: () => Promise<void>;
  /** The server refused the sign-in: ask for a new one, and keep what was typed. */
  signInAgain: () => Promise<void>;
}

/** Plain words for a sign-in that did not start. */
function startError(): string {
  return navigator.onLine === false
    ? "You are offline. Sign in when you are back online."
    : "Sign-in could not start. Try again.";
}

/** The code of a sign-in that still waits for an approval, or null. */
async function findWaiting(): Promise<string | null> {
  try {
    const pending = await getPendingSignIn();
    if (!pending) return null;
    // The background may have been stopped: this wakes it, and it goes on asking.
    const answer = await browser.runtime.sendMessage({ type: RESUME_POLL });
    return answer?.waiting ? pending.deviceCode : null;
  } catch {
    return null;
  }
}

export function useAuth(): AuthState {
  const [loading, setLoading] = useState(true);
  const [user, setUserState] = useState<User | null>(null);
  const [deviceCode, setCodeState] = useState<string | null>(null);
  const codeRef = useRef<string | null>(null);
  const setDeviceCode = useCallback((code: string | null) => {
    codeRef.current = code;
    setCodeState(code);
  }, []);
  const [error, setError] = useState<string | null>(null);

  const checkAuth = useCallback(async () => {
    const token = await getToken();
    if (!token) {
      setUserState(null);
      const waiting = await findWaiting();
      if (waiting) setDeviceCode(waiting);
      setLoading(false);
      return;
    }
    try {
      const data = await getSession();
      if (data?.user) {
        await setUser(data.user);
        setUserState(data.user);
      } else {
        await clearAuth();
        setUserState(null);
      }
    } catch (err) {
      // Offline, or the server could not answer: keep the person signed in
      // with what was stored last time, so each view can say what is wrong.
      if (endsSignIn(err)) {
        await clearAuth();
        setUserState(null);
      } else {
        setUserState(await getUser());
      }
    } finally {
      setLoading(false);
    }
  }, [setDeviceCode]);

  useEffect(() => {
    void checkAuth();
    const onMessage = (msg: { type: string; deviceCode?: string; token?: string; message?: string }) => {
      if (msg.type === "AUTH_COMPLETE" && msg.token) {
        setDeviceCode(null);
        setError(null);
        void setToken(msg.token).then(() => checkAuth());
      } else if (msg.type === "AUTH_FAILED") {
        // An older code that ran out says nothing about the one that waits now.
        if (msg.deviceCode && codeRef.current && msg.deviceCode !== codeRef.current) return;
        setDeviceCode(null);
        setError(msg.message ?? "Sign-in could not finish. Try again.");
      }
    };
    // Signed out in another place, such as the popup above an open new tab.
    const onStored = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      const token = area === "local" ? changes[TOKEN_KEY] : undefined;
      if (token && !token.newValue) setUserState(null);
    };
    browser.runtime.onMessage.addListener(onMessage);
    browser.storage.onChanged.addListener(onStored);
    return () => {
      browser.runtime.onMessage.removeListener(onMessage);
      browser.storage.onChanged.removeListener(onStored);
    };
  }, [checkAuth, setDeviceCode]);

  const login = useCallback(async () => {
    setError(null);
    try {
      const flow = await startDeviceFlow();
      setDeviceCode(flow.deviceCode);
      // The background waits first: opening the tab closes the popup, and a
      // closed popup can no longer ask for it.
      const response = await browser.runtime.sendMessage({
        type: "START_POLL",
        deviceCode: flow.deviceCode,
        interval: flow.interval,
        expiresIn: flow.expiresIn,
      });
      if (!response?.ok) {
        throw new Error("Could not start the sign-in check.");
      }
      await browser.tabs.create({ url: flow.verificationUriComplete });
    } catch (err) {
      setDeviceCode(null);
      setError(startError());
      throw err;
    }
  }, [setDeviceCode]);

  const cancel = useCallback(async () => {
    if (deviceCode) {
      await browser.runtime.sendMessage({ type: "STOP_POLL", deviceCode }).catch(() => undefined);
    }
    setDeviceCode(null);
    setError(null);
  }, [deviceCode, setDeviceCode]);

  const endSignIn = useCallback(async (reason: string | null) => {
    await clearAuth();
    setUserState(null);
    setError(reason);
  }, []);

  const signInAgain = useCallback(async () => {
    // Nothing stored: the person signed out in another place, so the sign-in did not run out.
    if (await getToken().catch(() => null)) await endSignIn("Your sign-in has ended. Sign in again.");
    else setUserState(null);
  }, [endSignIn]);

  const logout = useCallback(async () => {
    // What was typed belongs to the person who signs out.
    await browser.storage.session.clear().catch(() => undefined);
    const token = await getToken().catch(() => null);
    await endSignIn(null);
    if (token) void sendSignOut(token);
  }, [endSignIn]);

  return { loading, user, waiting: deviceCode !== null, error, login, cancel, logout, signInAgain };
}
