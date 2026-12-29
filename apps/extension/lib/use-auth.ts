// Sign-in state for the popup and the options page. Sign-in is the device
// flow: the website shows the code, the background waits for the approval.

import { useCallback, useEffect, useState } from "react";
import { endsSignIn, getSession } from "./api";
import { startDeviceFlow } from "./auth";
import { clearAuth, getToken, getUser, setToken, setUser } from "./storage";
import type { User } from "./types";

export interface AuthState {
  loading: boolean;
  user: User | null;
  waiting: boolean;
  error: string | null;
  login: () => Promise<void>;
  cancel: () => Promise<void>;
  logout: () => Promise<void>;
}

export function useAuth(): AuthState {
  const [loading, setLoading] = useState(true);
  const [user, setUserState] = useState<User | null>(null);
  const [deviceCode, setDeviceCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const checkAuth = useCallback(async () => {
    const token = await getToken();
    if (!token) {
      setUserState(null);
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
  }, []);

  useEffect(() => {
    void checkAuth();
    const onMessage = (msg: { type: string; token?: string; message?: string }) => {
      if (msg.type === "AUTH_COMPLETE" && msg.token) {
        setDeviceCode(null);
        setError(null);
        void setToken(msg.token).then(() => checkAuth());
      } else if (msg.type === "AUTH_FAILED") {
        setDeviceCode(null);
        setError(msg.message ?? "Sign-in could not finish. Try again.");
      }
    };
    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, [checkAuth]);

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
      setError(err instanceof Error ? err.message : "Sign-in could not start.");
      throw err;
    }
  }, []);

  const cancel = useCallback(async () => {
    if (deviceCode) {
      await browser.runtime.sendMessage({ type: "STOP_POLL", deviceCode }).catch(() => undefined);
    }
    setDeviceCode(null);
    setError(null);
  }, [deviceCode]);

  const logout = useCallback(async () => {
    await clearAuth();
    setUserState(null);
    setError(null);
  }, []);

  return { loading, user, waiting: deviceCode !== null, error, login, cancel, logout };
}
