import { ROOMS_PATH } from "@mordokan/shared";

const SESSION_COOKIE = "mordokan_session";
export const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function newToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function tokenHash(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return hex(new Uint8Array(digest));
}

export function readSession(request: Request) {
  const cookies = request.headers.get("Cookie") ?? "";
  const token = cookies.split(";").map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(SESSION_COOKIE + "="))?.slice(SESSION_COOKIE.length + 1);
  return token && TOKEN_PATTERN.test(token) ? token : undefined;
}

export function sessionHeaders(url: URL, roomId: string, token: string) {
  const secure = url.protocol === "https:" ? "; Secure" : "";
  const expired = token ? "" : "; Max-Age=0";
  return {
    "Cache-Control": "no-store",
    "Set-Cookie": `${SESSION_COOKIE}=${token}; Path=${ROOMS_PATH}/${roomId}; HttpOnly; SameSite=Lax${secure}${expired}`,
  };
}
