import { Field, Select } from "./ui/fields.js";
import { isKeyOf, sceneTypes, type SceneType } from "../blockout-model.js";
import type { Ref } from "react";

export function SceneTypeField({
  value,
  onChange,
  disabled,
  ref,
}: {
  value: SceneType;
  onChange: (value: SceneType) => void;
  disabled?: boolean;
  ref?: Ref<HTMLSelectElement>;
}) {
  return (
    <Field label="Scene type">
      <Select
        ref={ref}
        name="sceneType"
        value={value}
        disabled={disabled}
        onChange={({ currentTarget }) => {
          if (isKeyOf(sceneTypes, currentTarget.value)) onChange(currentTarget.value);
        }}
      >
        {Object.entries(sceneTypes).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </Select>
    </Field>
  );
}
