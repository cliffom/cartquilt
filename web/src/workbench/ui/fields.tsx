import type { ComponentPropsWithRef, ReactNode } from "react";
import "./controls.css";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: Each caller supplies its native form control as the label child.
    <label className="ui-field">
      {label}
      {children}
    </label>
  );
}

export function CheckField({
  label,
  ...props
}: Omit<ComponentPropsWithRef<"input">, "type" | "children"> & { label: string }) {
  return (
    <label className="ui-check">
      <input type="checkbox" data-1p-ignore="" {...props} />
      {label}
    </label>
  );
}

export function NumberField({
  label,
  value,
  change,
  min = 0,
  max,
  step = 1,
  ...props
}: Omit<
  ComponentPropsWithRef<"input">,
  "children" | "type" | "value" | "defaultValue" | "onChange" | "min" | "max" | "step"
> & {
  label: string;
  value: number;
  change: (value: number) => void;
  min?: number;
  max?: number;
  step?: number | "any";
}) {
  return (
    <Field label={label}>
      <input
        data-1p-ignore=""
        type="number"
        required
        {...props}
        value={Number.isFinite(value) ? value : ""}
        min={min}
        max={max}
        step={step}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
    </Field>
  );
}
export function Choice({
  label,
  items,
  value,
  empty,
  change,
  ...props
}: Omit<
  ComponentPropsWithRef<"select">,
  "children" | "value" | "defaultValue" | "onChange" | "multiple"
> & {
  label: string;
  items: readonly { id: string; name: string }[];
  value?: string;
  empty: string;
  change: (id: string) => void;
}) {
  return (
    <Field label={label}>
      <select
        {...props}
        data-1p-ignore=""
        value={value ?? ""}
        onChange={(e) => change(e.target.value)}
      >
        <option value="">{empty}</option>
        {items.map((n) => (
          <option value={n.id} key={n.id}>
            {n.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
