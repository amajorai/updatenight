// Waits for the person to approve the sign-in code on the website, in the
// background, so closing the popup does not stop it.

import { pollForToken } from "./auth";
import { runDeviceAuthorizationPoll } from "./device-poll";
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

  try {
    await runDeviceAuthorizationPoll({
      expiresInSeconds: expiresIn,
      intervalSeconds: interval,
      signal: controller.signal,
      wait: waitWithAbort,
      poll: (signal) => pollForToken(deviceCode, signal),
      onAuthorized: async (token) => {
        await setToken(token);
        await browser.runtime
          .sendMessage({ type: "AUTH_COMPLETE", token })
          .catch(() => undefined);
      },
      onFailure: async (reason) => {
        const message =
          reason === "denied"
            ? "Sign-in was denied. Start again to retry."
            : reason === "expired"
              ? "The sign-in code expired. Start again to retry."
              : "Sign-in could not finish. Check your connection and try again.";
        await browser.runtime
          .sendMessage({ type: "AUTH_FAILED", message })
          .catch(() => undefined);
      },
    });
  } finally {
    if (activePolls.get(deviceCode) === controller) {
      activePolls.delete(deviceCode);
    }
  }
}
