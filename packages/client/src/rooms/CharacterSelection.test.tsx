import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CharacterSelection } from "./CharacterSelection";

describe("join confirmations", () => {
  afterEach(() => cleanup());

  it("confirms to the host that player 2 joined", () => {
    render(
      <CharacterSelection
        seat={1}
        locked={false}
        players={[{ seat: 1, characterId: null, ready: false }, { seat: 2, characterId: null, ready: false }]}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Gracz 2 dołączył do pokoju.");
  });

});
