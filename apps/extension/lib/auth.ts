export const CLIENT_ID = "updatenight-extension";
export const API_BASE = "https://server.updatenight.com";

export interface DeviceFlowState {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  interval: number;
}

export async function startDeviceFlow(): Promise<DeviceFlowState> {
  const res = await fetch(`${API_BASE}/api/auth/device/code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: CLIENT_ID }),
  });
  if (!res.ok) throw new Error("Failed to start device authorization");
  const data = await res.json();
  return {
    deviceCode: data.device_code,
    userCode: data.user_code,
    verificationUri: data.verification_uri,
    verificationUriComplete:
      data.verification_uri_complete ?? data.verification_uri,
    interval: data.interval ?? 5,
  };
}

export async function pollForToken(
  deviceCode: string
): Promise<string | "pending" | "slow_down" | "error"> {
  const res = await fetch(`${API_BASE}/api/auth/device/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: deviceCode,
      client_id: CLIENT_ID,
    }),
  });
  const data = await res.json();
  if (data.access_token) return data.access_token as string;
  if (data.error === "authorization_pending") return "pending";
  if (data.error === "slow_down") return "slow_down";
  return "error";
}
