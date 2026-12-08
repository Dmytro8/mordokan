# Arena art and animation

Mordokan’s Phaser arena uses a 960 × 520 stage, a floor line at y = 365 and a 46-unit fighter width. The scene interpolates each fighter’s horizontal position, and the server resolves punches at up to 80 units between fighter centers. Use these measurements to sketch both fighters at contact distance before painting the final poses. [Arena scene](../packages/client/src/arena/Arena.tsx) · [Shared dimensions](../packages/shared/src/index.ts) · [Combat rules](../packages/server/src/rooms/arena-combat.ts)

## Original assets

- Draw a front-facing portrait and right-facing combat turnaround for each hero. Give each a distinct silhouette recognizable at arena scale. Use the same costume shapes and colors in the selection portrait and combat frames. Keep the layered originals alongside their exports so poses can be revised consistently.
- Draw idle, step, windup, extension, recovery, hit and knockout poses on equal transparent cells. Keep the planted foot on one baseline and the body center at the same horizontal anchor. Leave room on both sides for an extended arm and a fallen fighter. Export one PNG sheet per hero with a documented frame order. Phaser’s sheet loader takes the cell width and height and indexes frames from zero. [Phaser texture guide](https://docs.phaser.io/phaser/concepts/textures)
- Paint one stage image at the arena’s aspect ratio. Keep floor detail quiet around the feet and check both silhouettes against the brightest and darkest parts of the stage. Preserve a visible local-player marker even when both seats choose the same hero. The current controls identify the local fighter by a white outline. [Arena controls](../packages/client/src/arena/Arena.tsx)

## Phaser integration

Load the stage with `this.load.image` and the sheets with `this.load.spritesheet` in scene `preload`. In `create`, draw the stage as an Image and each fighter as a Sprite, anchored at bottom center. Resolve the sheet from the lobby player’s character ID by seat, including on reconnect. Use right-facing artwork for facing +1 and flip it horizontally for −1. [Phaser 4 loader](https://docs.phaser.io/api-documentation/4.0.0/class/loader-loaderplugin) · [Phaser 4 Sprite](https://docs.phaser.io/api-documentation/4.0.0/class/gameobjects-sprite) · [Lobby player model](../packages/shared/src/index.ts)

Loop idle or step while ready, choosing step from movement between accepted snapshots. Switch on pose changes so each render tick lets the loop advance. During a punch, select the windup, extension and recovery frames from the existing playback phase. The server allocates five ticks to windup, one to contact and eight to recovery at 30 Hz. Playback already queues contact and hit cues, so simultaneous hits can show both extensions with a brief hit flash before settling into knockout poses. Leave damage and movement timing in the server simulation. [Phaser animation guide](https://docs.phaser.io/phaser/concepts/animations) · [Client playback](../packages/client/src/arena/arena-playback.ts) · [Combat timing](../packages/server/src/rooms/arena-combat.ts)

## Cinematic assets

Phaser renders a 1440 × 780 WebP plate for the Coastal Fortress. Each fighter uses an alpha WebP atlas with fifteen 192 × 192 cells in a single row. Cells 0–5 hold the original guard, step, windup, extension, recovery and knockout poses. Cells 6–11 follow the left and right foot through contact, weight transfer and passing. Cells 12–14 show the intermediate draw-back, extension and retraction poses. Each cell has the same foot baseline at y = 180. The portraits are upper-body crops of the corresponding guard poses. The renderer uses filtered textures, contact shadows and the existing hit flash. The renderer blends adjacent poses over 26 ms during combat. Idle breathing scales and tilts around the foot anchor. The walk cycle advances with interpolated distance and the punch poses advance with the existing server-driven phases.

The built-in image generator produced the source images with these directions:

- Coastal Fortress. A cinematic, low side view of a storm-lit coastal courtyard at dusk, with a large stone arch, ocean mist, torchlight at the edges and a clear, level stone fighting floor.
- Cinder. Six isolated right-facing poses of the same original fighter in weathered bronze armor and burgundy leather, wearing a flame-crested helmet.
- Rime. Six isolated right-facing poses of the same original fighter in charcoal armor and an ice-teal hood, wearing a narrow steel visor.

For the motion atlases, the built-in generator used each original atlas as the costume and camera reference. It produced a 3 × 3 sheet with two rows of guarded walking poses and one row of punch transitions.

The exports live in [the arena artwork folder](../packages/client/public/arenas) and [the fighter artwork folder](../packages/client/public/heroes).
