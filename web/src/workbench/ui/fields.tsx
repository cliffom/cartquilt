import "./controls.css";

export function NumberField({
  label,
  value,
  change,
  min = 0,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  change: (value: number) => void;
  min?: number;
  max?: number;
  step?: number | "any";
}) {
  return (
    <label className="ui-field">
      {label}
      <input
        data-1p-ignore=""
        type="number"
        required
        value={Number.isFinite(value) ? value : ""}
        min={min}
        max={max}
        step={step}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
    </label>
  );
}
export function Choice({
  label,
  items,
  value,
  empty,
  change,
}: {
  label: string;
  items: readonly { id: string; name: string }[];
  value?: string;
  empty: string;
  change: (id: string) => void;
}) {
  return (
    <label className="ui-field">
      {label}
      <select data-1p-ignore="" value={value ?? ""} onChange={(e) => change(e.target.value)}>
        <option value="">{empty}</option>
        {items.map((n) => (
          <option value={n.id} key={n.id}>
            {n.name}
          </option>
        ))}
      </select>
    </label>
  );
}
