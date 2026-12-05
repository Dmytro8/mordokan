import {
  MAX_PLAYERS,
  ROOMS_PATH,
  type CreateRoomResponse,
  type JoinRoomRequest,
} from "@mordokan/shared";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Arena } from "./arena";
import { useRoomConnection, type RoomAttempt } from "./use-room-connection";
import "./style.css";

const initialUrl = new URL(location.href);
const initialRoomId = initialUrl.searchParams.get("room");

function App() {
  const inviteInput = useRef<HTMLInputElement>(null);
  const [attempt, setAttempt] = useState<RoomAttempt | null>(
    initialRoomId ? { roomId: initialRoomId, inviteUrl: initialUrl.href } : null,
  );
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [copied, setCopied] = useState(false);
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
    setCopied(false);
  }

  async function createRoom() {
    setCreating(true);
    setError("");

    try {
      const response = await fetch(ROOMS_PATH, { method: "POST" });
      if (!response.ok) throw new Error("Could not create room");

      const room: CreateRoomResponse = await response.json();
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
      const body: JoinRoomRequest = { inviteToken };
      const response = await fetch(`${ROOMS_PATH}/${encodeURIComponent(attempt.roomId)}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (response.status === 404) {
        setError("Zaproszenie jest nieprawidłowe lub pokój wygasł.");
        return;
      }
      if (response.status === 409) {
        setError("Pokój jest pełny.");
        return;
      }
      if (!response.ok) throw new Error("Could not join room");

      openRoom(attempt.roomId, attempt.inviteUrl);
    } catch (cause) {
      console.error(cause);
      setError("Nie udało się dołączyć do pokoju. Spróbuj ponownie.");
    } finally {
      setJoining(false);
    }
  }

  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
    } catch {
      inviteInput.current?.focus();
      inviteInput.current?.select();
    }
  }

  return (
    <main>
      <header>
        <h1>Mordokan</h1>
        {connection.kind === "connected" && <span role="status">Gracze: {connection.playerCount}/{MAX_PLAYERS}</span>}
      </header>

      <Arena />

      <section aria-label="Pokój">
        {connection.kind === "connected" ? (
          <>
            <label>
              Link do pokoju
              <input ref={inviteInput} readOnly value={inviteUrl} onFocus={(event) => event.target.select()} />
            </label>
            <button type="button" onClick={() => void copyInvitation()}>Kopiuj link</button>
            {copied && <p role="status">Skopiowano link.</p>}
          </>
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

createRoot(document.getElementById("root")!).render(<App />);
