import {
  ARENA_SNAPSHOT_STEPS,
  ARENA_STEP_MS,
  ARENA_WIDTH,
  FIGHTER_WIDTH,
  MOVEMENT_REFRESH_MS,
  START_POSITIONS,
  type ArenaSnapshot,
  type MoveCommand,
  type MovementDirection,
} from "@mordokan/shared";
import Phaser from "phaser";
import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from "react";

export type ArenaProps = {
  seat?: number;
  matchId?: string;
  snapshot: RefObject<ArenaSnapshot | null>;
  sendMovement(command: MoveCommand): void;
};

type ArenaView = Pick<ArenaProps, "seat" | "matchId"> & { snapshot: ArenaSnapshot | null };
type Arrow = "ArrowLeft" | "ArrowRight";
const SNAPSHOT_INTERVAL_MS = ARENA_STEP_MS * ARENA_SNAPSHOT_STEPS;
const ARENA_HEIGHT = 520;

class ArenaScene extends Phaser.Scene {
  private fighters!: [Phaser.GameObjects.Rectangle, Phaser.GameObjects.Rectangle];
  private matchId: string | undefined;
  private tick = -1;
  private positions: ArenaSnapshot["positions"] = START_POSITIONS;
  private from: ArenaSnapshot["positions"] = START_POSITIONS;
  private to: ArenaSnapshot["positions"] = START_POSITIONS;
  private receivedAt = 0;
  private seat: number | undefined;

  constructor(private readonly readView: () => ArenaView) {
    super();
  }

  create() {
    this.add.rectangle(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, ARENA_WIDTH, ARENA_HEIGHT, 0x151a25);
    this.add.circle(480, 190, 96, 0x272d3c);
    this.add.rectangle(480, 442, ARENA_WIDTH, 156, 0x212838);
    this.add.rectangle(480, 365, ARENA_WIDTH, 2, 0x536279);

    this.fighters = [
      this.add.rectangle(START_POSITIONS[0], 318, FIGHTER_WIDTH, 92, 0xf16861),
      this.add.rectangle(START_POSITIONS[1], 318, FIGHTER_WIDTH, 92, 0x69c6d6),
    ];
  }

  update(time: number) {
    const { matchId, seat, snapshot } = this.readView();
    if (seat !== this.seat) {
      this.seat = seat;
      this.fighters.forEach((fighter, index) => {
        fighter.setStrokeStyle(seat === index + 1 ? 3 : 0, 0xffffff);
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
    this.fighters[0].x = this.positions[0];
    this.fighters[1].x = this.positions[1];
  }
}

function movementDirection(keys: ReadonlySet<Arrow>): MovementDirection {
  if (keys.has("ArrowLeft") === keys.has("ArrowRight")) return 0;
  return keys.has("ArrowLeft") ? -1 : 1;
}

export function Arena({ seat, matchId, snapshot, sendMovement }: ArenaProps) {
  const parent = useRef<HTMLDivElement>(null);
  const keys = useRef(new Set<Arrow>());
  const sequence = useRef(0);
  const view = useRef({ seat, matchId });

  useLayoutEffect(() => {
    view.current = { seat, matchId };
  }, [seat, matchId]);

  const sendDirection = useCallback((direction: MovementDirection) => {
    if (matchId) sendMovement({ type: "move", matchId, sequence: ++sequence.current, direction });
  }, [matchId, sendMovement]);

  function updateKey(event: KeyboardEvent<HTMLDivElement>, down: boolean) {
    if (!matchId || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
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
      parent: parent.current,
      width: ARENA_WIDTH,
      height: ARENA_HEIGHT,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      scene: new ArenaScene(() => ({ ...view.current, snapshot: snapshot.current })),
      banner: false,
    });

    return () => game.destroy(true);
  }, [snapshot]);

  return (
    <div>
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
          Twoja postać ma białą obwódkę. Kliknij arenę lub przejdź do niej Tabem, a potem użyj strzałek.
        </p>
      )}
    </div>
  );
}
