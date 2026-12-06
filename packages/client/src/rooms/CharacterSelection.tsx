import { CHARACTERS, type CharacterId, type LobbyPlayer } from "@mordokan/shared";

const characterLabels: Record<CharacterId, string> = {
  "fighter-a": "Postać A",
  "fighter-b": "Postać B",
};

type Props = {
  seat: number;
  locked: boolean;
  players: LobbyPlayer[];
  onSelect(characterId: CharacterId): void;
};

export function CharacterSelection({ seat, players, onSelect, locked }: Props) {
  const ownChoice = players.find((player) => player.seat === seat)?.characterId;
  const opponent = players.find((player) => player.seat !== seat);

  return (
    <fieldset disabled={locked}>
      <legend>Wybierz postać</legend>
      {CHARACTERS.map((character) => (
        <button
          key={character}
          type="button"
          aria-pressed={ownChoice === character}
          onClick={() => onSelect(character)}
        >
          {characterLabels[character]}
        </button>
      ))}
      <p role="status">
        {!opponent
          ? seat === 1 ? "Czekasz na drugiego gracza." : "Łączenie z gospodarzem pokoju…"
          : seat === 1
            ? opponent.characterId
              ? `Gracz 2 dołączył do pokoju i wybrał: ${characterLabels[opponent.characterId]}.`
              : "Gracz 2 dołączył do pokoju."
          : opponent.characterId
            ? `Drugi gracz wybrał: ${characterLabels[opponent.characterId]}.`
            : "Drugi gracz jeszcze nie wybrał postaci."}
      </p>
    </fieldset>
  );
}
