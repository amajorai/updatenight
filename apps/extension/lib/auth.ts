import { API_BASE } from "./config";
import type { DevicePollResult } from "./device-poll";

/** How long to wait for an answer before it counts as failed. */
export const AUTH_TIMEOUT_MS = 15_000;

export const CLIENT_ID = "updatenight-extension";
export { API_BASE };

export interface DeviceFlowState {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  interval: number;
  expiresIn: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Device authorization response is missing ${field}.`);
  }
  return value;
}

export async function startDeviceFlow(): Promise<DeviceFlowState> {
  const res = await fetch(`${API_BASE}/api/auth/device/code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: CLIENT_ID }),
    signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error("Failed to start device authorization");
  const response = await res.json() as unknown;
  if (!isRecord(response)) {
    throw new Error("Device authorization returned an invalid response.");
  }
  const expiresIn = response.expires_in;
  if (typeof expiresIn !== "number" || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new Error("Device authorization response has an invalid expiry.");
  }
  const interval = response.interval;
  return {
    deviceCode: requireString(response.device_code, "device code"),
    userCode: requireString(response.user_code, "user code"),
    verificationUri: requireString(response.verification_uri, "verification URL"),
    verificationUriComplete:
      typeof response.verification_uri_complete === "string"
        ? response.verification_uri_complete
        : requireString(response.verification_uri, "verification URL"),
    interval:
      typeof interval === "number" && Number.isFinite(interval) && interval > 0
        ? interval
        : 5,
    expiresIn,
  };
}

/**
 * Tells Update Night that this sign-in is over. Never throws: without a
 * connection the sign-out in this browser still counts.
 */
export async function sendSignOut(token: string): Promise<void> {
  await fetch(`${API_BASE}/api/auth/sign-out`, {
    method: "POST",
    credentials: "omit",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: "{}",
    keepalive: true,
    signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
  }).catch(() => undefined);
}

export async function pollForToken(
  deviceCode: string,
  signal?: AbortSignal
): Promise<DevicePollResult> {
  const res = await fetch(`${API_BASE}/api/auth/device/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: deviceCode,
      client_id: CLIENT_ID,
    }),
    signal,
  });
  const response = await res.json() as unknown;
  if (!isRecord(response)) {
    throw new Error("Device authorization returned an invalid token response.");
  }
  if (typeof response.access_token === "string" && response.access_token.length > 0) {
    return { status: "authorized", token: response.access_token };
  }
  switch (response.error) {
    case "authorization_pending":
      return { status: "pending" };
    case "slow_down":
      return { status: "slow_down" };
    case "expired_token":
    // A code the server no longer knows: it ran out, or it was used already.
    case "invalid_grant":
      return { status: "expired" };
    case "access_denied":
      return { status: "denied" };
    default:
      throw new Error("Device authorization returned an unknown status.");
  }
}
