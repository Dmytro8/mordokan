# Hero selection and arena UI

## Entry and room

The opening screen shows the Mordokan wordmark, an arena preview and the room creation button. The host creates a private room and copies the invite link. Opening that link in another browser profile joins the guest automatically. The header counts occupied connections out of two. Room status identifies the local seat and announces the other player’s arrival. The invite field, copy button and leave action sit with the lobby controls. The game uses Polish interface text.

## Lobby and selection

The lobby puts hero selection and room controls above the arena preview. Two illustrated buttons show Cinder and Rime. A warm border and inset underline mark the selected card. Each button exposes its selection to assistive technology through its pressed state. The status underneath reports the opponent’s choice or says the room is waiting for a player. Both people can choose the same fighter. Each chooses a hero and presses Ready. Two ready players start a shared three-second countdown. Changing character clears that player’s readiness. Selection locks during a fight.

## Arena and HUD

The Coastal Fortress is a side-view arena with a stone arch, a stormy coastline and torchlight over wet paving. The stage scales from a logical 960 × 520 canvas. Each fighter casts a contact shadow. A coral or teal marker identifies the seat, and the local marker has a white outline. During play, the overlay places a round timer between two opposing health bars. The keyboard hint sits below the arena.

## Heroes and poses

Cinder wears weathered copper plate, burgundy leather and a crested helmet. Rime wears charcoal armor, a teal hood and a steel visor. Both use original 3D-style rendered artwork, with the lobby portrait cropped from the guard pose. Their stats are identical. Each sheet contains fifteen 192 × 192 frames. In guard, fighters breathe and shift their weight around the point where their feet meet the floor. Walking cycles through six guarded steps, with footwork advancing as the fighter covers distance. Punches pass through three additional poses as the arm draws back, extends and retracts. During combat, adjacent poses blend briefly. A hit flashes the fighter and knockout displays a grounded pose. Horizontal mirroring follows the fighter’s facing direction.

## Movement and attacks

Focus the arena by clicking it or tabbing to it. The left and right arrow keys move the local fighter along the floor. Opposing directions cancel. The server advances movement by eight units per tick at 30 Hz, enforces stage edges and keeps the fighters apart. The client interpolates between position updates. Releasing the key or losing focus clears movement.

Press J once to punch. The fighter holds position and facing through five windup ticks, one contact tick and eight recovery ticks. At contact the target must be ahead and within 80 units between fighter centers. A hit removes 20 health. Holding J does not repeat the punch. Both fighters can connect on the same tick. The visual playback queues brief extensions and hit flashes so a short contact event can be seen between network updates.

## Results, rematch and connection states

The server ends the round on a knockout or after 60 simulation seconds. The result shows victory, defeat or draw from the local seat’s perspective, the cause and both final health values. A double knockout is a draw. At timeout the higher health wins, with equal health producing a draw. A hit on the last tick counts before the time decision.

Each player can request a rematch. The UI shows the opponent’s readiness and the countdown when both agree. A player can cancel before the server starts the fight. The next match resets health, positions, attacks and the clock. Leaving or losing a connection during combat interrupts the fight and returns the remaining player to the lobby. Reconnection, session expiry and takeover have separate status messages and recovery actions.

## Developer spec review

- The current client keeps the finished match’s hero art when someone changes their lobby choice. A client opening or reloading the result reconstructs fighter art from the current lobby because the result payload carries health and outcome without the original roster.
- The animation uses 2D sprite frames and pivoted transforms. The lobby and active match show subtle breathing, and a finished match settles into a fixed pose.
- The browser tests sample seat-marker colors to check position. A swapped or duplicated fighter texture could still pass that check. The next visual regression should verify the sprite artwork itself with both players choosing the same hero.
