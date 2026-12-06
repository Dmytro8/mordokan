import { useEffect, useState } from "react";
import type { LobbyState } from "@mordokan/shared";

type Props = {
  lobby: LobbyState & { receivedAt: number };
  onSetReady(ready: boolean): void;
};

function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(performance.now);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(timer);
  }, []);

  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  return <p role="status">{seconds > 0 ? `Start za ${seconds}…` : "Rozpoczynanie pojedynku…"}</p>;
}

export function LobbyReady({ lobby, onSetReady }: Props) {
  const { phase, players, seat, serverTime, receivedAt } = lobby;
  const self = players.find((player) => player.seat === seat);
  const opponent = players.find((player) => player.seat !== seat);

  if (phase.kind === "starting") {
    return <p role="status">Pojedynek za chwilę.</p>;
  }

  return (
    <div>
      <button
        type="button"
        disabled={!self?.characterId}
        aria-pressed={self?.ready ?? false}
        onClick={() => onSetReady(!self?.ready)}
      >
        {self?.ready ? "Cofnij gotowość" : "Gotowy"}
      </button>
      {opponent && <p role="status">{opponent.ready ? "Drugi gracz jest gotowy." : "Drugi gracz nie jest gotowy."}</p>}
      {phase.kind === "countdown" && (
        <Countdown key={phase.startsAt} until={receivedAt + phase.startsAt - serverTime} />
      )}
    </div>
  );
}
