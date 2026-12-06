export const ROOMS_PATH = "/api/rooms";
export const MAX_PLAYERS = 2;
export const RESERVATION_MS = 60_000;
export const EMPTY_ROOM_MS = 15 * 60_000;
export const SESSION_REPLACED = 4001;
export const SESSION_ENDED = 4002;
export const COUNTDOWN_MS = 3000;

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

export interface SetReadyMessage {
  type: "set-ready";
  ready: boolean;
}

export interface EndMatchMessage {
  type: "end-match";
}

export type LobbyCommand = SelectCharacterMessage | SetReadyMessage | EndMatchMessage | { type: "sync-clock" };

export type LobbyPhase =
  | { kind: "waiting" }
  | { kind: "countdown"; startsAt: number; rematch: boolean }
  | { kind: "fighting" }
  | { kind: "finished" };

export interface LobbyPlayer {
  seat: number;
  characterId: CharacterId | null;
  ready: boolean;
}

export type ServerMessage = LobbyState | { type: "clock"; serverTime: number };

export interface LobbyState {
  type: "lobby";
  playerCount: number;
  seat: number;
  players: LobbyPlayer[];
  phase: LobbyPhase;
  serverTime: number;
  joinedSeat?: number;
}
