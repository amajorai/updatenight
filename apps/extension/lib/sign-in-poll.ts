// Waits for the person to approve the sign-in code on the website, in the
// background, so closing the popup does not stop it. The browser stops a
// background that looks idle, so the code is kept for the session: the next
// start of the background, or the popup, goes on with it.

import { AUTH_TIMEOUT_MS, pollForToken } from "./auth";
import { runDeviceAuthorizationPoll } from "./device-poll";
import { dropPendingSignIn, getPendingSignIn, keepPendingSignIn } from "./pending-sign-in";
import { setToken } from "./storage";

export const activePolls = new Map<string, AbortController>();

function waitWithAbort(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    const finish = () => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timeout = setTimeout(finish, milliseconds);
    signal.addEventListener("abort", finish, { once: true });
  });
}

export async function pollToken(deviceCode: string, interval: number, expiresIn: number) {
  activePolls.get(deviceCode)?.abort();
  const controller = new AbortController();
  activePolls.set(deviceCode, controller);
  const pending = { deviceCode, interval, expiresAt: Date.now() + expiresIn * 1000 };

  const forget = () => dropPendingSignIn(deviceCode).catch(() => undefined);

  try {
    await keepPendingSignIn(pending).catch(() => undefined);
    await runDeviceAuthorizationPoll({
      expiresInSeconds: expiresIn,
      intervalSeconds: interval,
      signal: controller.signal,
      wait: waitWithAbort,
      poll: async (signal) => {
        await keepPendingSignIn(pending).catch(() => undefined);
        return pollForToken(deviceCode, AbortSignal.any([signal, AbortSignal.timeout(AUTH_TIMEOUT_MS)]));
      },
      onAuthorized: async (token) => {
        await setToken(token);
        await forget();
        await browser.runtime
          .sendMessage({ type: "AUTH_COMPLETE", token })
          .catch(() => undefined);
      },
      onFailure: async (reason) => {
        await forget();
        const message =
          reason === "denied"
            ? "Sign-in was denied. Start again to retry."
            : reason === "expired"
              ? "The sign-in code expired. Start again to retry."
              : "Sign-in could not finish. Check your connection and try again.";
        await browser.runtime
          .sendMessage({ type: "AUTH_FAILED", deviceCode, message })
          .catch(() => undefined);
      },
    });
  } finally {
    if (activePolls.get(deviceCode) === controller) {
      activePolls.delete(deviceCode);
    }
  }
}

/** Goes on with the sign-in that waits, if any. Safe to call twice. True when one waits. */
export async function resumePoll(): Promise<boolean> {
  const pending = await getPendingSignIn().catch(() => null);
  if (!pending) return false;
  if (!activePolls.has(pending.deviceCode)) {
    void pollToken(pending.deviceCode, pending.interval, (pending.expiresAt - Date.now()) / 1000).catch(() => undefined);
  }
  return true;
}

/** Stops waiting, because the person pressed Cancel. */
export async function cancelPoll(deviceCode: string): Promise<void> {
  activePolls.get(deviceCode)?.abort();
  await dropPendingSignIn(deviceCode).catch(() => undefined);
}
