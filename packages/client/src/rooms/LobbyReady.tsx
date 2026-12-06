import { useLayoutEffect, useState } from "react";
import type { LobbyState, MatchResult } from "@mordokan/shared";
import { ArenaHealth } from "../arena/ArenaHealth";

type Props = {
  lobby: LobbyState & { clockOffset?: number };
  onSetReady(ready: boolean): void;
};

const resultReasons: Record<MatchResult["reason"], string> = {
  knockout: "Nokaut",
  "double-knockout": "Podwójny nokaut",
  timeout: "Koniec czasu",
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

export function LobbyReady({ lobby, onSetReady }: Props) {
  const { phase, players, seat, clockOffset } = lobby;
  const self = players.find((player) => player.seat === seat);
  const opponent = players.find((player) => player.seat !== seat);
  const rematch = phase.kind === "finished" || (phase.kind === "countdown" && phase.rematch);
  const result = phase.kind === "finished" || phase.kind === "countdown" ? phase.result : undefined;

  const until = phase.kind === "countdown" && clockOffset !== undefined
    ? phase.startsAt + clockOffset
    : undefined;
  const seconds = useRemainingSeconds(until);
  const canCancelRematch = rematch && self?.ready;
  const countdownLocked = phase.kind === "countdown" && !canCancelRematch &&
    (seconds === undefined || seconds === 0);

  if (phase.kind === "fighting") {
    return <p role="status">Walka trwa.</p>;
  }

  return (
    <div>
      {result && (
        <section aria-label="Wynik pojedynku">
          <h2>{result.winnerSeat === null ? "Remis" : result.winnerSeat === seat ? "Wygrana" : "Przegrana"}</h2>
          <p>{resultReasons[result.reason]}</p>
          <ArenaHealth health={[result.health[1], result.health[2]]} />
        </section>
      )}
      {phase.kind === "waiting" && phase.interrupted && (
        <p role="status">Walka została przerwana. Oznaczcie się jako gotowi, aby zacząć od nowa.</p>
      )}
      <button
        type="button"
        disabled={!self?.characterId || countdownLocked}
        aria-pressed={self?.ready ?? false}
        onClick={() => {
          if (canCancelRematch || until === undefined || performance.now() < until) onSetReady(!self?.ready);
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
