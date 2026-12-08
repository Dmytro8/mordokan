import type { AttackCommand, FighterSnapshot } from "./combat.js";

export { MAX_HEALTH, type AttackCommand, type AttackPhase, type Facing, type FighterSnapshot } from "./combat.js";

export const ROOMS_PATH = "/api/rooms";
export const MAX_PLAYERS = 2;
export const RESERVATION_MS = 60_000;
export const EMPTY_ROOM_MS = 15 * 60_000;
export const SESSION_REPLACED = 4001;
export const SESSION_ENDED = 4002;
export const COUNTDOWN_MS = 3000;
export const ARENA_WIDTH = 960;
export const FIGHTER_WIDTH = 46;
export const START_POSITIONS = [250, 710] as const;
export const ARENA_TICKS_PER_SECOND = 30;
export const ARENA_STEP_MS = 1000 / ARENA_TICKS_PER_SECOND;
export const ARENA_SNAPSHOT_STEPS = 2;
export const MOVEMENT_REFRESH_MS = 100;
export const MATCH_DURATION_SECONDS = 60;
export const MATCH_DURATION_TICKS = MATCH_DURATION_SECONDS * ARENA_TICKS_PER_SECOND;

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

export type LobbyCommand = SelectCharacterMessage | SetReadyMessage | { type: "sync-clock" };

export type MovementDirection = -1 | 0 | 1;
export type ArenaSeat = 1 | 2;

export interface MoveCommand {
  type: "move";
  matchId: string;
  sequence: number;
  direction: MovementDirection;
}

export type ArenaCommand = MoveCommand | AttackCommand;
export type ClientMessage = LobbyCommand | ArenaCommand;

export interface ArenaSnapshot {
  type: "arena";
  matchId: string;
  tick: number;
  positions: readonly [number, number];
  fighters: readonly [FighterSnapshot, FighterSnapshot];
}

export interface MatchResult {
  matchId: string;
  reason: "knockout" | "double-knockout" | "timeout";
  winnerSeat: ArenaSeat | null;
  health: Record<ArenaSeat, number>;
}

export type LobbyPhase =
  | { kind: "waiting"; interrupted?: true }
  | { kind: "countdown"; startsAt: number; rematch: boolean; result?: MatchResult }
  | { kind: "fighting"; matchId: string }
  | { kind: "finished"; result?: MatchResult };

export interface LobbyPlayer {
  seat: number;
  characterId: CharacterId | null;
  ready: boolean;
}

export type ServerMessage = LobbyState | ArenaSnapshot | { type: "clock"; serverTime: number };

export interface LobbyState {
  type: "lobby";
  playerCount: number;
  seat: number;
  players: LobbyPlayer[];
  phase: LobbyPhase;
  serverTime: number;
  joinedSeat?: number;
}
