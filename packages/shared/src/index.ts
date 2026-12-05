export const ROOMS_PATH = "/api/rooms";
export const MAX_PLAYERS = 2;
export const RESERVATION_MS = 60_000;
export const EMPTY_ROOM_MS = 15 * 60_000;
export const SESSION_REPLACED = 4001;
export const SESSION_ENDED = 4002;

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
  seat: number;
}
