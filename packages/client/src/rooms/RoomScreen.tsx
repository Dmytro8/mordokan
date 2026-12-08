import { MAX_PLAYERS } from "@mordokan/shared";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ArenaProps } from "../arena/Arena";
import { CharacterSelection } from "./CharacterSelection";
import { LobbyReady } from "./LobbyReady";
import { InviteLink } from "./InviteLink";
import { requestJoin, requestLeave, requestRoom } from "./room-api";
import { useRoomConnection } from "./use-room-connection";

type RoomAttempt = { roomId: string; inviteUrl: string };

const initialUrl = new URL(location.href);
const initialRoomId = initialUrl.searchParams.get("room");

export function RoomScreen({ children }: { children: (props: ArenaProps) => ReactNode }) {
  const [attempt, setAttempt] = useState<RoomAttempt | null>(
    initialRoomId ? { roomId: initialRoomId, inviteUrl: initialUrl.href } : null,
  );
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const autoJoinStarted = useRef<string | null>(null);
  const { connection, arenaPlayback, arenaHud, sendArenaInput, reconnect, selectCharacter, setReady } =
    useRoomConnection(attempt?.roomId ?? null);
  const phase = connection.kind === "connected" ? connection.phase : undefined;
  const matchId = phase?.kind === "fighting" ? phase.matchId : undefined;
  const resultMatchId = phase && "result" in phase ? phase.result?.matchId : undefined;
  const hud = arenaHud?.matchId === matchId ? arenaHud : undefined;
  const inviteUrl = attempt?.inviteUrl ?? "";
  const inviteToken = inviteUrl
    ? new URLSearchParams(new URL(inviteUrl).hash.slice(1)).get("invite")
    : null;
  const connecting = connection.kind === "checking" || connection.kind === "reconnecting";

  useEffect(() => {
    if (!attempt || !inviteToken || connection.kind !== "idle" || autoJoinStarted.current === attempt.roomId) return;
    autoJoinStarted.current = attempt.roomId;
    void joinRoom();
  }, [attempt, connection.kind, inviteToken]);

  function openRoom(roomId: string, invitation: string) {
    history.replaceState(null, "", invitation);
    setAttempt({ roomId, inviteUrl: invitation });
    reconnect();
  }

  async function createRoom() {
    setCreating(true);
    setError("");

    try {
      const room = await requestRoom();
      openRoom(room.roomId, new URL(room.invitePath, location.origin).href);
    } catch (cause) {
      console.error(cause);
      setError("Nie udało się utworzyć pokoju. Spróbuj ponownie.");
    } finally {
      setCreating(false);
    }
  }

  async function joinRoom() {
    if (!attempt || !inviteToken || joining) return;

    setJoining(true);
    setError("");

    try {
      const result = await requestJoin(attempt.roomId, inviteToken);
      if (result === "invalid") {
        setError("Pokój nie istnieje lub wygasł.");
        return;
      }
      if (result === "full") {
        setError("Pokój jest pełny.");
        return;
      }

      reconnect();
    } catch (cause) {
      console.error(cause);
      setError("Nie udało się dołączyć do pokoju. Spróbuj ponownie.");
    } finally {
      setJoining(false);
    }
  }
  async function leaveRoom() {
    if (!attempt) return;

    setLeaving(true);
    setError("");

    try {
      await requestLeave(attempt.roomId);
      history.replaceState(null, "", "/");
      setAttempt(null);
      autoJoinStarted.current = null;
    } catch (cause) {
      console.error(cause);
      setError("Nie udało się opuścić pokoju. Spróbuj ponownie.");
    } finally {
      setLeaving(false);
    }
  }

  return (
    <main>
      <header>
        <h1>Mordokan</h1>
        {connection.kind === "connected" && <span role="status">Gracze: {connection.playerCount}/{MAX_PLAYERS}</span>}
      </header>

      {children({
        players: connection.kind === "connected" ? connection.players : [],
        seat: connection.kind === "connected" ? connection.seat : undefined,
        matchId,
        resultMatchId,
        playback: arenaPlayback,
        health: hud?.health,
        remainingSeconds: hud?.remainingSeconds,
        sendArenaInput,
      })}

      <section aria-label="Pokój" className={connection.kind === "connected" && !matchId && !resultMatchId ? "room-selection" : undefined}>
        {leaving ? (
          <p role="status">Opuszczanie pokoju…</p>
        ) : connection.kind === "connected" ? (
          <>
            <p role="status">Jesteś w pokoju jako gracz {connection.seat}.</p>
            {connection.opponentArrival !== undefined && (
              <p role="status">Gracz {connection.opponentArrival} dołączył do pokoju.</p>
            )}
            <CharacterSelection
              seat={connection.seat}
              players={connection.players}
              locked={connection.phase.kind === "fighting"}
              onSelect={selectCharacter}
            />
            <LobbyReady lobby={connection} onSetReady={setReady} />
            <InviteLink key={inviteUrl} url={inviteUrl} />
            <button type="button" onClick={() => void leaveRoom()}>Opuść pokój</button>
          </>
        ) : (
          <>
            {connecting ? (
              <>
                <p role="status">
                  {connection.kind === "reconnecting" ? "Wznawianie połączenia…" : "Sprawdzanie sesji…"}
                </p>
                {connection.kind === "reconnecting" && (
                  <button type="button" onClick={() => void leaveRoom()}>Opuść pokój</button>
                )}
              </>
            ) : (
              <>
                {connection.kind === "replaced" && attempt ? (
                  <>
                    <p role="status">Pokój jest otwarty w innej karcie.</p>
                    <button type="button" onClick={reconnect}>
                      Przejmij połączenie
                    </button>
                  </>
                ) : (
                  <>
                    {connection.kind === "expired" && <p role="status">Sesja wygasła.</p>}
                    {attempt ? (
                      <>
                        {inviteToken ? (
                          joining ? <p role="status">Dołączanie do pokoju…</p> :
                            (autoJoinStarted.current === attempt.roomId || connection.kind === "expired") ? (
                              <button type="button" onClick={() => void joinRoom()}>Spróbuj dołączyć ponownie</button>
                            ) : <p role="status">Łączenie z pokojem…</p>
                        ) : (
                          <p role="alert">Link jest niepełny. Poproś o ponowne skopiowanie zaproszenia.</p>
                        )}
                        <a href="/">Wróć do strony startowej</a>
                      </>
                    ) : (
                      <button type="button" disabled={creating} onClick={() => void createRoom()}>
                        {creating ? "Tworzenie…" : "Utwórz pokój"}
                      </button>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
}
