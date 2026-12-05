import { useId, useState } from "react";
import { jumpLayout, jumpPhysics } from "../play-physics.js";
import type { Movement } from "../world-settings.js";

import { NumberField, Field, CheckField, Select } from "./ui/fields.js";

export function MovementFields({
  profile: m,
  change,
}: {
  profile: Movement;
  change: (m: Movement) => void;
}) {
  const [advanced, setAdvanced] = useState(false);
  const speedGuidance = useId();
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
      aria-describedby={key === "speed" ? speedGuidance : undefined}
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
      <output>
        <span id={speedGuidance}>
          {Number.isFinite(m.speed) ? `${(m.speed / 8).toFixed(2)} tiles/s` : ""}
        </span>
      </output>
      {numeric("acceleration", "Acceleration (px/s²)", 0, 57600)}
      {numeric("braking", "Braking (px/s²)", 0, 57600)}
      <small>Use 0 for an immediate speed change.</small>
      <Field label="Walking directions">
        <Select
          data-1p-ignore=""
          value={m.directions}
          onChange={(e) => change({ ...m, directions: Number(e.target.value) })}
        >
          <option value={4}>Four</option>
          <option value={8}>Eight</option>
        </Select>
      </Field>
      <CheckField
        label="Normalize diagonal speed"
        checked={m.normalize}
        onChange={(e) => change({ ...m, normalize: e.target.checked })}
      />
      {numeric("airControl", "Air control (0–1)", 0, 1)}
      {numeric("maxFallSpeed", "Maximum fall speed (px/s)", 0.001, 1920)}
      <CheckField
        label="Advanced jump physics"
        checked={advanced}
        onChange={(e) => setAdvanced(e.target.checked)}
      />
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
  const [initial] = useState(() => jumpLayout(profile));
  const [draft, setDraft] = useState<Partial<typeof initial>>({});
  function update(patch: Partial<typeof initial>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    change({
      ...profile,
      ...jumpPhysics(next.tiles ?? initial.tiles, next.seconds ?? initial.seconds),
    });
  }
  return (
    <>
      <NumberField
        label="Jump height (tiles)"
        value={draft.tiles ?? Number(initial.tiles.toPrecision(6))}
        step="any"
        change={(tiles) => update({ tiles })}
      />
      <NumberField
        label="Time to apex (seconds)"
        value={draft.seconds ?? Number(initial.seconds.toPrecision(6))}
        min={1.5 / 60}
        step="any"
        change={(seconds) => update({ seconds })}
      />
    </>
  );
}
