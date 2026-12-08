# Coding standards

## Across the workspace

- Keep client and server message types and constants used by both packages in `packages/shared`. Validate data at the boundary that receives it. A TypeScript type alone does not validate JSON.
- Use explicit names for room phases, player seats, match IDs, simulation ticks, and connection state. Keep generated files and build output out of source control.
- Put tests beside the code they exercise. Use Playwright when a change depends on what two players see or do in separate browser contexts.

## Client

- Use React for lobby controls and room state, and Phaser for arena rendering. Apply updates from the server to the active fight and discard snapshots for older fights or ticks.
- Keep keyboard input scoped to the focused arena during a fight. Clear held input on focus loss and clean up timers and event listeners when they are no longer needed.
- Give controls accessible names and use visible status feedback for changes that matter to players.

## Server

- Keep HTTP routing in the Worker and room behavior in the room’s Durable Object. Keep simulation rules independently testable.
- Bind game input to the authenticated session and its seat. Validate the active match, phase, and payload before applying input. The server owns positions and resolves collisions.
- Store room and session state needed for recovery in SQLite. Keep high-frequency arena state in memory and stop the simulation timer when the fight ends. Cover changes to reconnect, takeover, and room phase behavior through the room’s HTTP or WebSocket interface.

## Verification

| Command | What it checks |
| --- | --- |
| `pnpm lint` | Oxlint correctness rules across the workspace, plus React Hooks rules in the client. |
| `pnpm build` | TypeScript checks in the packages and the frontend production bundle. |
| `pnpm test` | Client and server Vitest suites. |
| `pnpm test:e2e` | Chromium tests against the local Worker. |

The [CI workflow](.github/workflows/ci.yml) runs these checks on GitHub Actions. Playwright test artifacts are uploaded on failure.
