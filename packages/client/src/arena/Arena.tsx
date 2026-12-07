import {
  ARENA_SNAPSHOT_STEPS,
  ARENA_STEP_MS,
  ARENA_WIDTH,
  type LobbyPlayer,
  MATCH_DURATION_SECONDS,
  MAX_HEALTH,
  MOVEMENT_REFRESH_MS,
  START_POSITIONS,
  type ArenaCommand,
  type ArenaSnapshot,
  type MovementDirection,
} from "@mordokan/shared";
import Phaser from "phaser";
import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { ArenaHealth } from "./ArenaHealth";
import type { ArenaPlayback } from "./arena-playback";

export type ArenaProps = {
  players: readonly LobbyPlayer[];
  seat?: number;
  matchId?: string;
  resultMatchId?: string;
  playback: ArenaPlayback;
  health?: readonly [number, number];
  remainingSeconds?: number;
  sendArenaInput(command: ArenaCommand): void;
};

type ArenaView = Pick<ArenaProps, "players" | "seat" | "matchId" | "resultMatchId">;
type RenderedFighter = {
  index: 0 | 1;
  body: Phaser.GameObjects.Sprite;
  marker: Phaser.GameObjects.Rectangle;
};
type Arrow = "ArrowLeft" | "ArrowRight";
const SNAPSHOT_INTERVAL_MS = ARENA_STEP_MS * ARENA_SNAPSHOT_STEPS;
const ARENA_HEIGHT = 520;
const FIGHTER_COLORS = [0xf16861, 0x69c6d6] as const;
class ArenaScene extends Phaser.Scene {
  private fighters: RenderedFighter[] = [];
  private matchId: string | undefined;
  private tick = -1;
  private positions: ArenaSnapshot["positions"] = START_POSITIONS;
  private from: ArenaSnapshot["positions"] = START_POSITIONS;
  private to: ArenaSnapshot["positions"] = START_POSITIONS;
  private receivedAt = 0;
  private seat: number | undefined;

  constructor(private readonly readView: () => ArenaView, private readonly playback: ArenaPlayback) {
    super();
  }

  preload() {
    for (const hero of ["cinder", "rime"]) {
      this.load.spritesheet(hero, `/heroes/${hero}.png`, { frameWidth: 36, frameHeight: 36 });
    }
  }

  create() {
    this.add.rectangle(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, ARENA_WIDTH, ARENA_HEIGHT, 0x332c42);
    this.add.circle(635, 165, 74, 0xffb772);
    const peaks = this.add.graphics();
    peaks.fillStyle(0x5d4656);
    const ridge = [[0, 210], [154, 132], [330, 250], [460, 175], [570, 248],
      [806, 119], [960, 205], [960, 365], [0, 365]];
    peaks.fillPoints(ridge.map(([x, y]) => new Phaser.Math.Vector2(x, y)), true);
    for (const x of [70, 180, 766, 885]) {
      this.add.rectangle(x, 280, 28, 170, 0x312c3b);
      this.add.rectangle(x, 194, 44, 13, 0x413442);
    }
    this.add.rectangle(480, 442, ARENA_WIDTH, 156, 0x212838);
    this.add.rectangle(480, 365, ARENA_WIDTH, 2, 0x536279);

    this.fighters = ([0, 1] as const).map((index) => ({
      index,
      body: this.add.sprite(START_POSITIONS[index], 361, index === 0 ? "cinder" : "rime").setOrigin(0.5, 0.88).setScale(3),
      marker: this.add.rectangle(START_POSITIONS[index], 369, 38, 6, FIGHTER_COLORS[index]),
    }));
  }

  update(time: number) {
    const { matchId: activeMatchId, resultMatchId, seat, players } = this.readView();
    const matchId = activeMatchId ?? resultMatchId;
    const snapshot = this.playback.snapshot;
    if (seat !== this.seat) {
      this.seat = seat;
      this.fighters.forEach(({ marker, index }) => {
        marker.setStrokeStyle(seat === index + 1 ? 3 : 0, 0xffffff);
      });
    }

    if (matchId !== this.matchId) {
      this.matchId = matchId;
      this.tick = -1;
      this.from = this.to = this.positions = START_POSITIONS;
    }

    if (snapshot && snapshot.matchId === matchId && snapshot.tick > this.tick) {
      this.from = this.tick === -1 ? snapshot.positions : this.positions;
      this.to = snapshot.positions;
      this.receivedAt = time;
      this.tick = snapshot.tick;
    }

    const progress = Phaser.Math.Clamp((time - this.receivedAt) / SNAPSHOT_INTERVAL_MS, 0, 1);
    this.positions = [
      Phaser.Math.Linear(this.from[0], this.to[0], progress),
      Phaser.Math.Linear(this.from[1], this.to[1], progress),
    ];
    this.fighters.forEach(({ body, marker, index }) => {
      const state = snapshot?.matchId === matchId ? this.playback.fighter(index, time) : undefined;
      const choice = players.find((player) => player.seat === index + 1)?.characterId;
      const hero = (choice ?? (index === 0 ? "fighter-a" : "fighter-b")) === "fighter-a" ? "cinder" : "rime";
      const moving = !!activeMatchId && progress < 1 && this.from[index] !== this.to[index];
      const attackFrames = { ready: moving ? Math.floor(time / 100) % 2 : 0, windup: 2, active: 3, recovery: 4 };
      const down = state?.health === 0;
      const phase = activeMatchId || state?.phase === "active" ? state?.phase ?? "ready" : "ready";
      const frame = down && !state?.hit ? 5 : attackFrames[phase];
      body.setTexture(hero, frame).setFlipX((state?.facing ?? (index === 0 ? 1 : -1)) < 0);
      body.x = marker.x = this.positions[index];
      if (state?.hit) body.setTint(0xfff0cc).setTintMode(Phaser.TintModes.FILL);
      else body.clearTint();
      marker.setFillStyle(down ? 0x687180 : FIGHTER_COLORS[index]);
    });
  }
}

function movementDirection(keys: ReadonlySet<Arrow>): MovementDirection {
  if (keys.has("ArrowLeft") === keys.has("ArrowRight")) return 0;
  return keys.has("ArrowLeft") ? -1 : 1;
}

export function Arena({
  players, seat, matchId, resultMatchId, playback, health = [MAX_HEALTH, MAX_HEALTH],
  remainingSeconds = MATCH_DURATION_SECONDS, sendArenaInput,
}: ArenaProps) {
  const parent = useRef<HTMLDivElement>(null);
  const keys = useRef(new Set<Arrow>());
  const sequence = useRef(0);
  const view = useRef({ players, seat, matchId, resultMatchId });

  useLayoutEffect(() => {
    view.current = { players, seat, matchId, resultMatchId };
  }, [players, seat, matchId, resultMatchId]);

  const sendDirection = useCallback((direction: MovementDirection) => {
    if (matchId) sendArenaInput({ type: "move", matchId, sequence: ++sequence.current, direction });
  }, [matchId, sendArenaInput]);

  function updateKey(event: KeyboardEvent<HTMLDivElement>, down: boolean) {
    if (!matchId) return;
    if (event.key.toLowerCase() === "j") {
      event.preventDefault();
      if (down && !event.repeat) sendArenaInput({ type: "attack", matchId, sequence: ++sequence.current });
      return;
    }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    if (event.repeat) return;

    const before = movementDirection(keys.current);
    if (down) keys.current.add(event.key);
    else keys.current.delete(event.key);
    const direction = movementDirection(keys.current);
    if (direction !== before) sendDirection(direction);
  }

  useEffect(() => {
    if (!matchId) return;

    function clearKeys() {
      const wasMoving = movementDirection(keys.current) !== 0;
      keys.current.clear();
      if (wasMoving) sendDirection(0);
    }

    const stopWhenHidden = () => {
      if (document.hidden) clearKeys();
    };
    const arena = parent.current;
    arena?.addEventListener("blur", clearKeys);
    window.addEventListener("blur", clearKeys);
    document.addEventListener("visibilitychange", stopWhenHidden);
    const refresh = window.setInterval(() => {
      const direction = movementDirection(keys.current);
      if (direction !== 0) sendDirection(direction);
    }, MOVEMENT_REFRESH_MS);

    return () => {
      window.clearInterval(refresh);
      arena?.removeEventListener("blur", clearKeys);
      window.removeEventListener("blur", clearKeys);
      document.removeEventListener("visibilitychange", stopWhenHidden);
      keys.current.clear();
    };
  }, [matchId, sendDirection]);

  useEffect(() => {
    if (!parent.current) return;

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      pixelArt: true,
      parent: parent.current,
      width: ARENA_WIDTH,
      height: ARENA_HEIGHT,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      scene: new ArenaScene(() => view.current, playback),
      banner: false,
    });

    return () => game.destroy(true);
  }, [playback]);

  return (
    <div>
      {matchId && (
        <>
          <p role="timer" aria-label="Czas rundy">{remainingSeconds} s</p>
          <ArenaHealth health={health} />
        </>
      )}
      <div
        className="arena"
        ref={parent}
        role="group"
        aria-label="Sterowanie areną"
        aria-describedby={matchId ? "arena-controls" : undefined}
        tabIndex={matchId ? 0 : undefined}
        onPointerDown={(event) => {
          if (matchId) event.currentTarget.focus();
        }}
        onKeyDown={(event) => updateKey(event, true)}
        onKeyUp={(event) => updateKey(event, false)}
      />
      {matchId && (
        <p id="arena-controls">
          Twój znacznik pod postacią ma białą obwódkę. Kliknij arenę lub przejdź do niej Tabem. Strzałki poruszają postacią, a J zadaje cios.
        </p>
      )}
    </div>
  );
}
