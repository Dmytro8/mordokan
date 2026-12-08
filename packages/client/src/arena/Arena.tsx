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
import { FIGHTER_FOOT_Y, FIGHTER_FRAME_SIZE, FighterMotion } from "./fighter-motion";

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
  previousPose: Phaser.GameObjects.Sprite;
  marker: Phaser.GameObjects.Rectangle;
  shadow: Phaser.GameObjects.Ellipse;
  motion: FighterMotion;
  poseChangedAt: number;
};
type Arrow = "ArrowLeft" | "ArrowRight";
const SNAPSHOT_INTERVAL_MS = ARENA_STEP_MS * ARENA_SNAPSHOT_STEPS;
const ARENA_HEIGHT = 520;
const POSE_BLEND_MS = 26;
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
  private matchPlayers: readonly LobbyPlayer[] = [];

  constructor(private readonly readView: () => ArenaView, private readonly playback: ArenaPlayback) {
    super();
  }

  preload() {
    this.load.image("coastal-fortress", "/arenas/coastal-fortress.webp");
    for (const hero of ["cinder", "rime"]) {
      this.load.spritesheet(hero, `/heroes/${hero}-motion.webp`, {
        frameWidth: FIGHTER_FRAME_SIZE, frameHeight: FIGHTER_FRAME_SIZE,
      });
    }
  }

  create() {
    this.add.image(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, "coastal-fortress")
      .setDisplaySize(ARENA_WIDTH, ARENA_HEIGHT);

    this.fighters = ([0, 1] as const).map((index) => {
      const x = START_POSITIONS[index];
      const hero = index === 0 ? "cinder" : "rime";
      const shadow = this.add.ellipse(x, 361, 90, 15, 0x120e0c, 0.65);
      const addPose = () => this.add.sprite(x, 361, hero, 0)
        .setOrigin(0.5, FIGHTER_FOOT_Y / FIGHTER_FRAME_SIZE);
      return {
        index,
        shadow,
        previousPose: addPose().setAlpha(0),
        body: addPose(),
        motion: new FighterMotion(),
        poseChangedAt: -Infinity,
        marker: this.add.rectangle(x, 369, 38, 6, FIGHTER_COLORS[index]),
      };
    });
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
      this.matchPlayers = players;
      for (const fighter of this.fighters) {
        fighter.motion = new FighterMotion();
        fighter.poseChangedAt = -Infinity;
      }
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
    const previousPositions = this.positions;
    this.positions = [
      Phaser.Math.Linear(this.from[0], this.to[0], progress),
      Phaser.Math.Linear(this.from[1], this.to[1], progress),
    ];
    this.fighters.forEach((fighter) => {
      const { body, previousPose, marker, shadow, index, motion } = fighter;
      const state = snapshot?.matchId === matchId ? this.playback.fighter(index, time) : undefined;
      const choice = (matchId ? this.matchPlayers : players).find((player) => player.seat === index + 1)?.characterId;
      const hero = (choice ?? (index === 0 ? "fighter-a" : "fighter-b")) === "fighter-a" ? "cinder" : "rime";
      const down = state?.health === 0;
      const phase = state?.phase ?? "ready";
      const distance = Math.abs(this.positions[index] - previousPositions[index]);
      const moving = this.from[index] !== this.to[index] && time - this.receivedAt < SNAPSHOT_INTERVAL_MS * 2;
      const action = down && !state?.hit ? "knockout"
        : phase === "active" ? phase
        : !activeMatchId && resultMatchId ? "hold"
        : activeMatchId && phase !== "ready" ? phase
        : activeMatchId && moving ? "walk" : "ready";
      const pose = motion.sample(time, action, distance);
      const facing = state?.facing ?? (index === 0 ? 1 : -1);
      const flip = facing < 0;
      const canBlend = !!activeMatchId && action !== "active" && !state?.hit && !down &&
        body.texture.key === hero && body.flipX === flip;
      if (body.texture.key !== hero || Number(body.frame.name) !== pose.frame) {
        previousPose.setTexture(body.texture.key, body.frame.name);
        body.setTexture(hero, pose.frame);
        fighter.poseChangedAt = canBlend ? time : -Infinity;
      }

      const blend = canBlend ? Math.min((time - fighter.poseChangedAt) / POSE_BLEND_MS, 1) : 1;
      body.setAlpha(blend);
      previousPose.setAlpha(1 - blend);
      for (const sprite of [body, previousPose]) {
        sprite.x = this.positions[index];
        sprite.setFlipX(flip).setScale(1, pose.scaleY).setAngle(pose.angle * facing);
      }
      marker.x = shadow.x = this.positions[index];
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
    <div className="arena-panel">
      {matchId && (
        <div className="fight-hud">
          <ArenaHealth health={health} />
          <p role="timer" aria-label="Czas rundy">{remainingSeconds} s</p>
        </div>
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
