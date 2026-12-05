import { MAX_PLAYERS } from "@mordokan/shared";
import { useState, type ReactNode } from "react";
import { InviteLink } from "./InviteLink";
import { requestJoin, requestRoom } from "./room-api";
import { useRoomConnection, type RoomAttempt } from "./use-room-connection";

const initialUrl = new URL(location.href);
const initialRoomId = initialUrl.searchParams.get("room");

export function RoomScreen({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState<RoomAttempt | null>(
    initialRoomId ? { roomId: initialRoomId, inviteUrl: initialUrl.href } : null,
  );
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const connection = useRoomConnection(attempt);
  const inviteUrl = attempt?.inviteUrl ?? "";
  const inviteToken = inviteUrl
    ? new URLSearchParams(new URL(inviteUrl).hash.slice(1)).get("invite")
    : null;
  const connecting = connection.kind === "checking" || connection.kind === "reconnecting";

  function openRoom(roomId: string, invitation: string) {
    history.replaceState(null, "", invitation);
    setAttempt({ roomId, inviteUrl: invitation });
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
    if (!attempt || !inviteToken) return;

    setJoining(true);
    setError("");

    try {
      const result = await requestJoin(attempt.roomId, inviteToken);
      if (result === "invalid") {
        setError("Zaproszenie jest nieprawidłowe lub pokój wygasł.");
        return;
      }
      if (result === "full") {
        setError("Pokój jest pełny.");
        return;
      }

      openRoom(attempt.roomId, attempt.inviteUrl);
    } catch (cause) {
      console.error(cause);
      setError("Nie udało się dołączyć do pokoju. Spróbuj ponownie.");
    } finally {
      setJoining(false);
    }
  }

  return (
    <main>
      <header>
        <h1>Mordokan</h1>
        {connection.kind === "connected" && <span role="status">Gracze: {connection.playerCount}/{MAX_PLAYERS}</span>}
      </header>

      {children}

      <section aria-label="Pokój">
        {connection.kind === "connected" ? (
          <InviteLink key={inviteUrl} url={inviteUrl} />
        ) : (
          <>
            {connecting ? (
              <p role="status">
                {connection.kind === "reconnecting" ? "Wznawianie połączenia…" : "Sprawdzanie sesji…"}
              </p>
            ) : (
              <>
                {connection.kind === "replaced" && attempt ? (
                  <>
                    <p role="status">Pokój jest otwarty w innej karcie.</p>
                    <button type="button" onClick={() => setAttempt({ ...attempt })}>
                      Przejmij połączenie
                    </button>
                  </>
                ) : (
                  <>
                    {connection.kind === "expired" && <p role="status">Sesja wygasła.</p>}
                    {inviteToken && (
                      <button type="button" disabled={joining || creating} onClick={() => void joinRoom()}>
                        {joining ? "Dołączanie…" : "Dołącz do pokoju"}
                      </button>
                    )}
                    <button type="button" disabled={creating || joining} onClick={() => void createRoom()}>
                      {creating ? "Tworzenie…" : "Utwórz pokój"}
                    </button>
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
