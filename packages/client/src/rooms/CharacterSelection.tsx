import { CHARACTERS, type CharacterId, type LobbyPlayer } from "@mordokan/shared";

const characterLabels: Record<CharacterId, string> = {
  "fighter-a": "Cinder",
  "fighter-b": "Rime",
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
    <fieldset className="hero-select" disabled={locked}>
      <legend>Wybierz postać</legend>
      <div className="hero-cards">
        {CHARACTERS.map((character) => (
          <button
            key={character}
            type="button"
            aria-pressed={ownChoice === character}
            onClick={() => onSelect(character)}
          >
            <img alt="" src={`/heroes/${characterLabels[character].toLowerCase()}-cinematic-portrait.webp`} />
            <strong>{characterLabels[character]}</strong>
          </button>
        ))}
      </div>
      <p role="status">
        {!opponent
          ? "Czekasz na drugiego gracza."
          : opponent.characterId
            ? `Drugi gracz wybrał: ${characterLabels[opponent.characterId]}.`
            : "Drugi gracz jeszcze nie wybrał postaci."}
      </p>
    </fieldset>
  );
}
