import { Field, Select } from "./ui/fields.js";
import { isKeyOf, sceneTypes, type SceneType } from "../blockout-model.js";

export function SceneTypeField({
  value,
  onChange,
  disabled,
}: {
  value: SceneType;
  onChange: (value: SceneType) => void;
  disabled?: boolean;
}) {
  return (
    <Field label="Scene type">
      <Select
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
