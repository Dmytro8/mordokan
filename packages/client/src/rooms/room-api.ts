import { ROOMS_PATH, type CreateRoomResponse, type JoinRoomRequest } from "@mordokan/shared";

export async function requestRoom(): Promise<CreateRoomResponse> {
  const response = await fetch(ROOMS_PATH, { method: "POST" });
  if (!response.ok) throw new Error("Could not create room");

  return response.json();
}

export async function requestJoin(roomId: string, inviteToken: string): Promise<"joined" | "invalid" | "full"> {
  const body: JoinRoomRequest = { inviteToken };
  const response = await fetch(`${ROOMS_PATH}/${encodeURIComponent(roomId)}/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });

  if (response.status === 404) return "invalid";
  if (response.status === 409) return "full";
  if (!response.ok) throw new Error("Could not join room");

  return "joined";
}

export async function requestLeave(roomId: string): Promise<void> {
  const response = await fetch(`${ROOMS_PATH}/${encodeURIComponent(roomId)}/leave`, {
    method: "POST",
  });
  if (!response.ok) throw new Error("Could not leave room");
}
