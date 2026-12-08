import { ARENA_TICKS_PER_SECOND, MATCH_DURATION_TICKS, RESERVATION_MS, ROOMS_PATH, SESSION_ENDED, SESSION_REPLACED, type CharacterId, type ClientMessage, type LobbyState, type ServerMessage } from "@mordokan/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArenaPlayback } from "../arena/arena-playback";

type Connection =
  | { kind: "idle" | "checking" | "reconnecting" | "replaced" | "expired" }
  | ({ kind: "connected"; clockOffset?: number; opponentArrival?: number } & LobbyState);

const RETRY_DELAY_MS = 1500;
const CONNECT_TIMEOUT_MS = 5000;

function secondsRemaining(tick: number) {
  return Math.ceil((MATCH_DURATION_TICKS - tick) / ARENA_TICKS_PER_SECOND);
}

export function useRoomConnection(roomId: string | null) {
  const [connection, setConnection] = useState<Connection>({ kind: roomId ? "checking" : "idle" });
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const activeSocket = useRef<WebSocket | null>(null);
  const [arenaPlayback] = useState(() => new ArenaPlayback());
  const [arenaHud, setArenaHud] = useState<{
    matchId: string;
    health: readonly [number, number];
    remainingSeconds: number;
  }>();

  const sendCommand = useCallback((message: ClientMessage) => {
    const socket = activeSocket.current;
    if (socket?.readyState !== WebSocket.OPEN) return;

    socket.send(JSON.stringify(message));
  }, []);

  function selectCharacter(characterId: CharacterId) {
    sendCommand({ type: "select-character", characterId });
  }

  function setReady(ready: boolean) {
    sendCommand({ type: "set-ready", ready });
  }

  function reconnect() {
    setConnection({ kind: "checking" });
    setConnectionAttempt((attempt) => attempt + 1);
  }

  useEffect(() => {
    if (!roomId) return;

    const controller = new AbortController();
    const roomUrl = new URL(`${ROOMS_PATH}/${encodeURIComponent(roomId)}`, location.origin);
    const socketUrl = new URL(roomUrl);
    socketUrl.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    socketUrl.searchParams.set("connection", crypto.randomUUID());
    let firstUpgrade = true;
    let previousConnection: string | undefined;
    let socket: WebSocket | undefined;
    let retryTimer: number | undefined;
    let handshakeTimer: number | undefined;
    let retryUntil: number | undefined;
    let wasConnected = false;

    function retry() {
      if (controller.signal.aborted) return;
      retryUntil ??= Date.now() + RESERVATION_MS;
      const deadline = retryUntil;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        setConnection({ kind: "expired" });
        return;
      }
      setConnection({ kind: "reconnecting" });
      retryTimer = window.setTimeout(() => {
        if (Date.now() >= deadline) setConnection({ kind: "expired" });
        else void connect();
      }, Math.min(RETRY_DELAY_MS, remaining));
    }

    async function connect() {
      try {
        const response = await fetch(roomUrl.href + "/session", {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(CONNECT_TIMEOUT_MS)]),
        });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 404) {
          setConnection({ kind: wasConnected ? "expired" : "idle" });
          return;
        }
        if (!response.ok) {
          retry();
          return;
        }

        previousConnection ??= response.headers.get("X-Room-Connection") ?? "none";
        if (firstUpgrade) socketUrl.searchParams.set("previous", previousConnection);
        else socketUrl.searchParams.delete("previous");
        socketUrl.searchParams.set("mode", firstUpgrade ? "takeover" : "resume");
        const current = new WebSocket(socketUrl);
        socket = current;
        handshakeTimer = window.setTimeout(() => current.close(), CONNECT_TIMEOUT_MS);

        let clockSentAt: number | undefined;
        let clockOffset: number | undefined;
        let opponentArrival: number | undefined;
        let matchId: string | undefined;
        let resultMatchId: string | undefined;
        current.onmessage = (event: MessageEvent<string>) => {
          if (controller.signal.aborted || socket !== current) return;
          const message: ServerMessage = JSON.parse(event.data);
          if (message.type === "arena") {
            const previous = arenaPlayback.snapshot;
            if (message.matchId === (matchId ?? resultMatchId) && arenaPlayback.accept(message) && matchId) {
              const [left, right] = message.fighters;
              const remainingSeconds = secondsRemaining(message.tick);
              if (!previous || remainingSeconds !== secondsRemaining(previous.tick) ||
                  left.health !== previous.fighters[0].health || right.health !== previous.fighters[1].health) {
                setArenaHud({ matchId: message.matchId, health: [left.health, right.health], remainingSeconds });
              }
            }
            return;
          }
          if (message.type === "clock") {
            if (clockSentAt === undefined) return;
            // Use the earliest possible local deadline given the round trip.
            clockOffset = clockSentAt - message.serverTime;
            const offset = clockOffset;
            setConnection((state) => state.kind === "connected" ? { ...state, clockOffset: offset } : state);
            return;
          }
          if (message.type !== "lobby") return;
          const { phase } = message;
          matchId = phase.kind === "fighting" ? phase.matchId : undefined;
          resultMatchId = "result" in phase ? phase.result?.matchId : undefined;
          if (arenaPlayback.snapshot?.matchId !== (matchId ?? resultMatchId)) arenaPlayback.reset();
          if (clockSentAt === undefined) {
            clockSentAt = performance.now();
            current.send(JSON.stringify({ type: "sync-clock" }));
          }
          if (!message.players.some(({ seat }) => seat === opponentArrival)) opponentArrival = undefined;
          if (message.joinedSeat !== undefined && message.joinedSeat !== message.seat) {
            opponentArrival = message.joinedSeat;
          }
          firstUpgrade = false;
          window.clearTimeout(handshakeTimer);
          wasConnected = true;
          retryUntil = undefined;
          activeSocket.current = current;
          setConnection({ ...message, kind: "connected", clockOffset, opponentArrival });
        };

        current.onclose = (event) => {
          if (activeSocket.current === current) {
            activeSocket.current = null;
            arenaPlayback.reset();
          }
          window.clearTimeout(handshakeTimer);
          if (controller.signal.aborted) return;
          if (event.code === SESSION_REPLACED) {
            setConnection({ kind: "replaced" });
            return;
          }
          if (event.code === SESSION_ENDED) {
            setConnection({ kind: "expired" });
            return;
          }
          retry();
        };
      } catch {
        retry();
      }
    }

    setConnection({ kind: "checking" });
    void connect();

    return () => {
      controller.abort();
      window.clearTimeout(retryTimer);
      window.clearTimeout(handshakeTimer);
      if (activeSocket.current === socket) {
        activeSocket.current = null;
        arenaPlayback.reset();
      }
      socket?.close();
    };
  }, [roomId, connectionAttempt, arenaPlayback]);

  return {
    connection: roomId ? connection : { kind: "idle" } as const,
    arenaPlayback,
    arenaHud,
    sendArenaInput: sendCommand,
    reconnect,
    selectCharacter,
    setReady,
  };
}
