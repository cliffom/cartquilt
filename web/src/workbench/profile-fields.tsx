import { useState } from "react";
import { jumpLayout, jumpPhysics } from "../play-physics.js";
import type { Movement, Named } from "../world-settings.js";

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
    <label>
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
  items: Named[];
  value?: string;
  empty: string;
  change: (id: string) => void;
}) {
  return (
    <label>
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
export function MovementFields({
  profile: m,
  change,
}: {
  profile: Movement;
  change: (m: Movement) => void;
}) {
  const [advanced, setAdvanced] = useState(false);
  const numeric = (
    key:
      | "speed"
      | "acceleration"
      | "braking"
      | "airControl"
      | "gravity"
      | "launchSpeed"
      | "maxFallSpeed",
    label: string,
    min: number,
    max: number,
  ) => (
    <NumberField
      label={label}
      value={m[key]}
      min={min}
      max={max}
      step="any"
      change={(v) => change({ ...m, [key]: v })}
    />
  );
  return (
    <>
      {numeric("speed", "Horizontal speed (px/s)", 0.001, 960)}
      <output>{(m.speed / 8).toFixed(2)} tiles/s</output>
      {numeric("acceleration", "Acceleration (px/s²)", 0, 57600)}
      {numeric("braking", "Braking (px/s²)", 0, 57600)}
      <small>Use 0 for an immediate speed change.</small>
      <label>
        Walking directions
        <select
          data-1p-ignore=""
          value={m.directions}
          onChange={(e) => change({ ...m, directions: Number(e.target.value) })}
        >
          <option value={4}>Four</option>
          <option value={8}>Eight</option>
        </select>
      </label>
      <label>
        <input
          data-1p-ignore=""
          type="checkbox"
          checked={m.normalize}
          onChange={(e) => change({ ...m, normalize: e.target.checked })}
        />
        Normalize diagonal speed
      </label>
      {numeric("airControl", "Air control (0–1)", 0, 1)}
      {numeric("maxFallSpeed", "Maximum fall speed (px/s)", 0.001, 1920)}
      <label>
        <input
          data-1p-ignore=""
          type="checkbox"
          checked={advanced}
          onChange={(e) => setAdvanced(e.target.checked)}
        />
        Advanced jump physics
      </label>
      {advanced ? (
        <>
          {numeric("gravity", "Gravity (px/s²)", 0.001, 57600)}
          {numeric("launchSpeed", "Launch speed (px/s)", Math.max(0.001, m.gravity / 60), 1920)}
        </>
      ) : (
        <JumpFields key={m.id} profile={m} change={change} />
      )}
    </>
  );
}
function JumpFields({ profile, change }: { profile: Movement; change: (m: Movement) => void }) {
  const [layout, setLayout] = useState(() => jumpLayout(profile));
  function update(v: typeof layout) {
    setLayout(v);
    change({ ...profile, ...jumpPhysics(v.tiles, v.seconds) });
  }
  return (
    <>
      <NumberField
        label="Jump height (tiles)"
        value={layout.tiles}
        min={0.001}
        step="any"
        change={(tiles) => update({ ...layout, tiles })}
      />
      <NumberField
        label="Time to apex (seconds)"
        value={layout.seconds}
        min={1.5 / 60}
        step="any"
        change={(seconds) => update({ ...layout, seconds })}
      />
    </>
  );
}
