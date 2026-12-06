import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomScreen } from "./RoomScreen";
import { requestJoin } from "./room-api";
import { useRoomConnection } from "./use-room-connection";

vi.mock("./room-api", () => ({
  requestJoin: vi.fn(),
  requestLeave: vi.fn(),
  requestRoom: vi.fn(),
}));

vi.mock("./use-room-connection", () => ({
  useRoomConnection: vi.fn(() => ({
    connection: { kind: "idle" },
    reconnect: vi.fn(),
    selectCharacter: vi.fn(),
    setReady: vi.fn(),
    endMatch: vi.fn(),
  })),
}));

describe("RoomScreen invitation handling", () => {
  afterEach(() => cleanup());
  beforeEach(() => vi.clearAllMocks());

  it("automatically joins when opening a valid invitation link", async () => {
    vi.mocked(requestJoin).mockResolvedValue("joined");

    render(<RoomScreen>arena</RoomScreen>);

    await waitFor(() => expect(requestJoin).toHaveBeenCalledWith("test-room", "test-token"));
    expect(screen.queryByRole("button", { name: "Dołącz do pokoju" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Próba połączenia z pokojem");
  });

  it("does not try to join again when an existing room session is already connected", async () => {
    vi.mocked(useRoomConnection).mockReturnValue({
      connection: {
        kind: "connected", type: "lobby", playerCount: 1, seat: 1, players: [{ seat: 1, characterId: null, ready: false }],
        phase: { kind: "waiting" }, serverTime: Date.now(), receivedAt: performance.now(),
      },
      reconnect: vi.fn(), selectCharacter: vi.fn(), setReady: vi.fn(), endMatch: vi.fn(),
    });

    render(<RoomScreen>arena</RoomScreen>);

    await waitFor(() => expect(screen.getByText("Jesteś w pokoju jako gracz 1.")).toBeInTheDocument());
    expect(requestJoin).not.toHaveBeenCalled();
  });

  it("confirms to the invited player after the room connection succeeds", async () => {
    vi.mocked(useRoomConnection).mockReturnValue({
      connection: {
        kind: "connected", type: "lobby", playerCount: 2, seat: 2,
        players: [{ seat: 1, characterId: null, ready: false }, { seat: 2, characterId: null, ready: false }],
        phase: { kind: "waiting" }, serverTime: Date.now(), receivedAt: performance.now(),
      },
      reconnect: vi.fn(), selectCharacter: vi.fn(), setReady: vi.fn(), endMatch: vi.fn(),
    });

    render(<RoomScreen>arena</RoomScreen>);

    expect(screen.getByText("Jesteś w pokoju jako gracz 2.")).toBeInTheDocument();
  });

  it("confirms the joining player to the host", async () => {
    vi.mocked(useRoomConnection).mockReturnValue({
      connection: {
        kind: "connected", type: "lobby", playerCount: 2, seat: 1,
        players: [{ seat: 1, characterId: null, ready: false }, { seat: 2, characterId: null, ready: false }],
        phase: { kind: "waiting" }, serverTime: Date.now(), receivedAt: performance.now(),
      },
      reconnect: vi.fn(), selectCharacter: vi.fn(), setReady: vi.fn(), endMatch: vi.fn(),
    });

    render(<RoomScreen>arena</RoomScreen>);

    expect(screen.getByText("Gracz 2 dołączył do pokoju.")).toBeInTheDocument();
  });
});
