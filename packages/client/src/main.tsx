import { Client } from "@colyseus/sdk";
import { FIGHT_ROOM, MAX_PLAYERS, type LobbyState } from "@mordokan/shared";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Arena } from "./arena";
import "./style.css";

const endpoint = import.meta.env.VITE_GAME_SERVER_URL || "ws://localhost:2567";
const client = new Client(endpoint);
const invitedRoomId = new URLSearchParams(window.location.search).get("room");

type Connection = {
  id: string;
  leave: () => void;
};

function App() {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [playerCount, setPlayerCount] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");

  async function connect(roomId?: string) {
    setConnecting(true);
    setError("");

    try {
      const room = roomId
        ? await client.joinById<LobbyState>(roomId)
        : await client.create<LobbyState>(FIGHT_ROOM);

      room.onStateChange((state) => setPlayerCount(state.playerCount));
      room.onLeave(() => {
        setConnection(null);
        setPlayerCount(0);
      });

      setPlayerCount(room.state?.playerCount ?? 0);
      setConnection({ id: room.roomId, leave: () => void room.leave() });
    } catch (cause) {
      console.error(cause);
      setError(roomId ? "Nie udało się dołączyć. Sprawdź link i spróbuj ponownie." :
        "Nie udało się utworzyć pokoju. Sprawdź połączenie z serwerem.");
    } finally {
      setConnecting(false);
    }
  }

  const inviteUrl = new URL(window.location.href);
  if (connection) inviteUrl.searchParams.set("room", connection.id);

  return (
    <main>
      <header>
        <h1>Mordokan</h1>
        {connection && <span role="status">Gracze: {playerCount}/{MAX_PLAYERS}</span>}
      </header>

      <Arena />

      <section aria-label="Pokój">
        {connection ? (
          <>
            <label>
              Link do pokoju
              <input readOnly value={inviteUrl.href} onFocus={(event) => event.target.select()} />
            </label>
            <button type="button" onClick={connection.leave}>Opuść pokój</button>
          </>
        ) : (
          <>
            {invitedRoomId && (
              <button type="button" disabled={connecting} onClick={() => void connect(invitedRoomId)}>
                Dołącz do pokoju
              </button>
            )}
            <button type="button" disabled={connecting} onClick={() => void connect()}>
              Utwórz pokój
            </button>
          </>
        )}
        {connecting && <p role="status">Łączenie…</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
