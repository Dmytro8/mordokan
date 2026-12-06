import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CharacterSelection } from "./CharacterSelection";

describe("character selection", () => {
  afterEach(() => cleanup());

  it("shows the other player’s selection", () => {
    render(
      <CharacterSelection
        seat={1}
        locked={false}
        players={[{ seat: 1, characterId: null, ready: false }, { seat: 2, characterId: "fighter-b", ready: false }]}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Drugi gracz wybrał: Postać B.");
  });

});
