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
        <h1><a href="/" aria-label="Mordokan home">Mordokan</a></h1>
        {connection.kind === "connected" && <span role="status">Players: {connection.playerCount}/{MAX_PLAYERS}</span>}
      </header>

      {(attempt || connection.kind !== "idle") && children({
        players: connection.kind === "connected" ? connection.players : [],
        seat: connection.kind === "connected" ? connection.seat : undefined,
        matchId,
        resultMatchId,
        playback: arenaPlayback,
        health: hud?.health,
        sendArenaInput,
      })}

      <nav className="lobby-navigation" aria-label="Lobby">
        <span>ONLINE DUEL</span>
      </nav>

      {!attempt && connection.kind === "idle" ? (
        <section className="home-lobby" aria-labelledby="lobby-title">
          <div className="lobby-copy">
            <p className="eyebrow">ONE ON ONE · REAL TIME</p>
            <h2 id="lobby-title">Enter the<br /><em>arena.</em></h2>
            <p>Create a private room and invite someone to fight.</p>
            <button type="button" className="primary-action" disabled={creating} onClick={() => void createRoom()}>
              {creating ? "Creating room…" : "Create a room"}
            </button>
            {error && <p role="alert">{error}</p>}
          </div>
          <form className="join-room" onSubmit={(event) => {
            event.preventDefault();
            if (creating) return;
            let enteredUrl: URL | undefined;
            try {
              enteredUrl = new URL(String(new FormData(event.currentTarget).get("invite")).trim());
            } catch {
              setError("Enter a valid room invite link.");
              return;
            }
            const roomId = enteredUrl.searchParams.get("room");
            const token = new URLSearchParams(enteredUrl.hash.slice(1)).get("invite");
            if (!token || !roomId) {
              setError("Enter a valid room invite link.");
              return;
            }
            const inviteUrl = new URL(location.href);
            inviteUrl.searchParams.set("room", roomId);
            inviteUrl.hash = new URLSearchParams({ invite: token }).toString();
            autoJoinStarted.current = null;
            openRoom(roomId, inviteUrl.href);
          }}>
            <label htmlFor="room-invite">Have an invite?</label>
            <input id="room-invite" name="invite" type="url" required placeholder="Paste a room link" />
            <button type="submit" disabled={creating}>Join room</button>
          </form>
        </section>
      ) : (
        <section aria-label="Pokój" className={connection.kind === "connected" && !matchId && !resultMatchId ? "room-selection" : undefined}>
          {leaving ? (
            <p role="status">Leaving room…</p>
          ) : connection.kind === "connected" ? (
            <>
              <p role="status">You are player {connection.seat}.</p>
              {connection.opponentArrival !== undefined && (
                <p role="status">Player {connection.opponentArrival} joined the room.</p>
              )}
              <CharacterSelection
                seat={connection.seat}
                players={connection.players}
                locked={connection.phase.kind === "fighting"}
                onSelect={selectCharacter}
              />
              <LobbyReady lobby={connection} onSetReady={setReady} />
              <InviteLink key={inviteUrl} url={inviteUrl} />
              <button type="button" onClick={() => void leaveRoom()}>Leave room</button>
            </>
          ) : (
            <>
              {connecting ? (
                <>
                  <p role="status">
                    {connection.kind === "reconnecting" ? "Reconnecting to your room…" : "Checking room…"}
                  </p>
                  {connection.kind === "reconnecting" && (
                    <button type="button" onClick={() => void leaveRoom()}>Leave room</button>
                  )}
                </>
              ) : (
                <>
                  {connection.kind === "replaced" && attempt ? (
                    <>
                      <p role="status">This room is open in another tab.</p>
                      <button type="button" onClick={reconnect}>Take over connection</button>
                    </>
                  ) : (
                    <>
                      {connection.kind === "expired" && <p role="status">This session expired.</p>}
                      {attempt ? (
                        <>
                          {inviteToken ? (
                            joining ? <p role="status">Joining room…</p> :
                              (autoJoinStarted.current === attempt.roomId || connection.kind === "expired") ? (
                                <button type="button" onClick={() => void joinRoom()}>Try joining again</button>
                              ) : <p role="status">Connecting to room…</p>
                          ) : (
                            <p role="alert">This invite link is incomplete. Ask for a new one.</p>
                          )}
                          <a href="/">Back to lobby</a>
                        </>
                      ) : null}
                    </>
                  )}
                </>
              )}
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
    </main>
  );
}
