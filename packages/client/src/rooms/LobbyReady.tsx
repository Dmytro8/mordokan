import { useLayoutEffect, useState } from "react";
import type { LobbyState } from "@mordokan/shared";

type Props = {
  lobby: LobbyState & { clockOffset?: number };
  onSetReady(ready: boolean): void;
  onEndMatch(): void;
};

function useRemainingSeconds(until: number | undefined) {
  const [now, setNow] = useState(() => performance.now());

  useLayoutEffect(() => {
    if (until === undefined) return;
    setNow(performance.now());
    const timer = window.setInterval(() => setNow(performance.now()), 100);
    return () => window.clearInterval(timer);
  }, [until]);

  return until === undefined ? undefined : Math.max(0, Math.ceil((until - now) / 1000));
}

export function LobbyReady({ lobby, onSetReady, onEndMatch }: Props) {
  const { phase, players, seat, clockOffset } = lobby;
  const self = players.find((player) => player.seat === seat);
  const opponent = players.find((player) => player.seat !== seat);
  const rematch = phase.kind === "finished" || (phase.kind === "countdown" && phase.rematch);

  const until = phase.kind === "countdown" && clockOffset !== undefined
    ? phase.startsAt + clockOffset
    : undefined;
  const seconds = useRemainingSeconds(until);
  const countdownLocked = phase.kind === "countdown" && !self?.ready &&
    (seconds === undefined || seconds === 0);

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
      {phase.kind === "waiting" && phase.interrupted && (
        <p role="status">Walka została przerwana. Oznaczcie się jako gotowi, aby zacząć od nowa.</p>
      )}
      <button
        type="button"
        disabled={!self?.characterId || countdownLocked}
        aria-pressed={self?.ready ?? false}
        onClick={() => {
          if (self?.ready || until === undefined || performance.now() < until) onSetReady(!self?.ready);
        }}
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
        <p role="status">
          {seconds === undefined ? "Synchronizacja odliczania…" : seconds > 0
            ? `${rematch ? "Rewanż za" : "Start za"} ${seconds}…`
            : "Rozpoczynanie pojedynku…"}
        </p>
      )}
    </div>
  );
}
