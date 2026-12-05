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

export const CHARACTERS = ["fighter-a", "fighter-b"] as const;
export type CharacterId = (typeof CHARACTERS)[number];

export interface SelectCharacterMessage {
  type: "select-character";
  characterId: CharacterId;
}

export interface LobbyPlayer {
  seat: number;
  characterId: CharacterId | null;
}

export interface LobbyState {
  type: "lobby";
  playerCount: number;
  seat: number;
  players: LobbyPlayer[];
}
