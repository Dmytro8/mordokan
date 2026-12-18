import { ARENA_STEP_MS, type AttackPhase } from "@mordokan/shared";
import { PUNCH_CUE_MS } from "./arena-playback";

export const FIGHTER_FRAME_SIZE = 192;
export const FIGHTER_FOOT_Y = 180;

const STRIDE_DISTANCE = 144;
const STEP_FRAMES = [6, 7, 8, 9, 10, 11] as const;
const PUNCH = {
  windup: { duration: 5 * ARENA_STEP_MS, frames: [0, 12, 2, 13] },
  active: { duration: PUNCH_CUE_MS, frames: [3] },
  recovery: { duration: 5 * ARENA_STEP_MS, frames: [3, 14, 4, 0] },
} as const;

type Motion = AttackPhase | "walk" | "knockout" | "hold";

export class FighterMotion {
  private motion: Motion = "hold";
  private startedAt = 0;
  private stride = 0;

  sample(time: number, motion: Motion, distance: number) {
    if (motion !== this.motion) {
      this.motion = motion;
      this.startedAt = time;
      this.stride = 0;
    }
    const age = time - this.startedAt;

    if (motion === "knockout") return { frame: 5, scaleY: 1, angle: 0 };
    if (motion === "hold") return { frame: 0, scaleY: 1, angle: 0 };
    if (motion === "walk") {
      this.stride = (this.stride + distance) % STRIDE_DISTANCE;
      const progress = this.stride / STRIDE_DISTANCE;
      return {
        frame: STEP_FRAMES[Math.floor(progress * STEP_FRAMES.length)],
        scaleY: 1 + .009 * Math.cos(progress * 4 * Math.PI),
        angle: 1,
      };
    }
    if (motion === "ready") {
      const breathing = Math.sin(age * 2 * Math.PI / 1650);
      return { frame: 0, scaleY: 1 + breathing * .018, angle: breathing * .4 };
    }

    const { frames, duration } = PUNCH[motion];
    const frame = frames[Math.min(frames.length - 1, Math.floor(age / duration * frames.length))];
    const drive = Math.sin(Math.min(age / duration, 1) * Math.PI);
    return { frame, scaleY: 1, angle: drive * (motion === "windup" ? -2 : 2) };
  }
}
