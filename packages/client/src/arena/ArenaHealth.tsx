import { MAX_HEALTH } from "@mordokan/shared";

export function ArenaHealth({ health }: { health: readonly [number, number] }) {
  return (
    <div className="arena-health">
      {health.map((value, index) => {
        const label = `Zdrowie gracza ${index + 1}`;
        return (
          <label key={label}>
            <span>{label}</span>
            <strong>{value} / {MAX_HEALTH}</strong>
            <progress aria-label={label} value={value} max={MAX_HEALTH} />
          </label>
        );
      })}
    </div>
  );
}
