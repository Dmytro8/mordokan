import { RESERVATION_MS, ROOMS_PATH, SESSION_ENDED, SESSION_REPLACED, type LobbyState } from "@mordokan/shared";
import { useEffect, useState } from "react";

type Connection =
  | { kind: "idle" | "checking" | "reconnecting" | "replaced" | "expired" }
  | { kind: "connected"; playerCount: number; seat: number };

const RETRY_DELAY_MS = 1500;
const CONNECT_TIMEOUT_MS = 5000;

export function useRoomConnection(roomId: string | null) {
  const [connection, setConnection] = useState<Connection>({ kind: roomId ? "checking" : "idle" });
  const [connectionAttempt, setConnectionAttempt] = useState(0);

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

        current.onmessage = (event: MessageEvent<string>) => {
          const message: LobbyState = JSON.parse(event.data);
          if (controller.signal.aborted || message.type !== "lobby") return;
          firstUpgrade = false;
          window.clearTimeout(handshakeTimer);
          wasConnected = true;
          retryUntil = undefined;
          setConnection({ kind: "connected", playerCount: message.playerCount, seat: message.seat });
        };

        current.onclose = (event) => {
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
      socket?.close();
    };
  }, [roomId, connectionAttempt]);

  return { connection: roomId ? connection : { kind: "idle" } as const, reconnect };
}
