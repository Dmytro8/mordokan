export const ROOMS_PATH = "/api/rooms";
export const MAX_PLAYERS = 2;
export const RESERVATION_MS = 60_000;
export const SESSION_REPLACED = 4001;

export interface CreateRoomResponse {
  roomId: string;
  invitePath: string;
}

export interface JoinRoomRequest {
  inviteToken: string;
}

export interface LobbyState {
  type: "lobby";
  playerCount: number;
}
