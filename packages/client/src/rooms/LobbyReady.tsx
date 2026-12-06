import { useEffect, useState } from "react";
import type { LobbyState } from "@mordokan/shared";

type Props = {
  lobby: LobbyState & { receivedAt: number };
  onSetReady(ready: boolean): void;
  onEndMatch(): void;
};

function Countdown({ until, label }: { until: number; label: string }) {
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(timer);
  }, []);

  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  return <p role="status">{seconds > 0 ? `${label} ${seconds}…` : "Rozpoczynanie pojedynku…"}</p>;
}

export function LobbyReady({ lobby, onSetReady, onEndMatch }: Props) {
  const { phase, players, seat, serverTime, receivedAt } = lobby;
  const self = players.find((player) => player.seat === seat);
  const opponent = players.find((player) => player.seat !== seat);
  const rematch = phase.kind === "finished" || (phase.kind === "countdown" && phase.rematch);

  if (phase.kind === "fighting") {
    return (
      <div>
        <p role="status">Prototypowa walka trwa.</p>
        <button type="button" onClick={onEndMatch}>Zakończ testową walkę</button>
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        disabled={!self?.characterId}
        aria-pressed={self?.ready ?? false}
        onClick={() => onSetReady(!self?.ready)}
      >
        {self?.ready
          ? rematch ? "Anuluj rewanż" : "Cofnij gotowość"
          : rematch ? "Poproś o rewanż" : "Gotowy"}
      </button>
      {opponent && <p role="status">
        {opponent.ready
          ? rematch ? "Drugi gracz chce rewanżu." : "Drugi gracz jest gotowy."
          : rematch ? "Drugi gracz nie poprosił jeszcze o rewanż." : "Drugi gracz nie jest gotowy."}
      </p>}
      {phase.kind === "countdown" && (
        <Countdown
          key={phase.startsAt}
          label={phase.rematch ? "Rewanż za" : "Start za"}
          until={receivedAt + phase.startsAt - serverTime}
        />
      )}
    </div>
  );
}
