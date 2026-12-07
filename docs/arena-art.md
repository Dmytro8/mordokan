# Arena art and animation

Mordokan’s Phaser arena uses a 960 × 520 stage, a floor line at y = 365 and a 46-unit fighter width. The scene interpolates each fighter’s horizontal position, and the server resolves punches at up to 80 units between fighter centers. Use these measurements to sketch both fighters at contact distance before painting the final poses. [Arena scene](../packages/client/src/arena/Arena.tsx) · [Shared dimensions](../packages/shared/src/index.ts) · [Combat rules](../packages/server/src/rooms/arena-combat.ts)

## Original assets

- Draw a front-facing portrait and right-facing combat turnaround for each hero. Give each a distinct silhouette recognizable at arena scale. Use the same costume shapes and colors in the selection portrait and combat frames. Keep the layered originals alongside their exports so poses can be revised consistently.
- Draw idle, step, windup, extension, recovery, hit and knockout poses on equal transparent cells. Keep the planted foot on one baseline and the body center at the same horizontal anchor. Leave room on both sides for an extended arm and a fallen fighter. Export one PNG sheet per hero with a documented frame order. Phaser’s sheet loader takes the cell width and height and indexes frames from zero. [Phaser texture guide](https://docs.phaser.io/phaser/concepts/textures)
- Paint one stage image at the arena’s aspect ratio. Keep floor detail quiet around the feet and check both silhouettes against the brightest and darkest parts of the stage. Preserve a visible local-player marker even when both seats choose the same hero. The current controls identify the local fighter by a white outline. [Arena controls](../packages/client/src/arena/Arena.tsx)

## Phaser integration

Load the stage with `this.load.image` and the sheets with `this.load.spritesheet` in scene `preload`. In `create`, draw the stage as an Image and each fighter as a Sprite, anchored at bottom center. Resolve the sheet from the lobby player’s character ID by seat, including on reconnect. Use right-facing artwork for facing +1 and flip it horizontally for −1. [Phaser 4 loader](https://docs.phaser.io/api-documentation/4.0.0/class/loader-loaderplugin) · [Phaser 4 Sprite](https://docs.phaser.io/api-documentation/4.0.0/class/gameobjects-sprite) · [Lobby player model](../packages/shared/src/index.ts)

Loop idle or step while ready, choosing step from movement between accepted snapshots. Switch on pose changes so each render tick lets the loop advance. During a punch, select the windup, extension and recovery frames from the existing playback phase. The server allocates five ticks to windup, one to contact and eight to recovery at 30 Hz. Playback already queues contact and hit cues, so simultaneous hits can show both extensions with a brief hit flash before settling into knockout poses. Leave damage and movement timing in the server simulation. [Phaser animation guide](https://docs.phaser.io/phaser/concepts/animations) · [Client playback](../packages/client/src/arena/arena-playback.ts) · [Combat timing](../packages/server/src/rooms/arena-combat.ts)

## First playable assets

Cinder wears copper armor and a flame crest. Rime wears a teal hood and long mantle. Each portrait is cropped from its fighter's guard pose. Both sheets use six 36 × 36 transparent cells in this order: guard, step, windup, extension, recovery and knockout. This pass uses a static guard and a hit flash. The stage is drawn from Phaser geometry. The painted stage, layered art files and dedicated hit poses described above are follow-up art work.
