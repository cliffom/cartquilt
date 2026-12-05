import { DataInteractive, Fieldset } from "@headlessui/react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import "./controls.css";

export { Fieldset };

// Keep author-supplied accessible names, descriptions and validation on the native
// control. DataInteractive supplies Headless UI's focus, hover and press states.
export function Input(props: ComponentPropsWithRef<"input">) {
  return <DataInteractive as="input" data-1p-ignore="" {...props} />;
}
export function Select(props: ComponentPropsWithRef<"select">) {
  return <DataInteractive as="select" data-1p-ignore="" {...props} />;
}
export function Textarea(props: ComponentPropsWithRef<"textarea">) {
  return <DataInteractive as="textarea" data-1p-ignore="" {...props} />;
}

export function FieldLabel(props: ComponentPropsWithRef<"label">) {
  // biome-ignore lint/a11y/noLabelWithoutControl: Callers nest a control or supply htmlFor.
  return <label {...props} />;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <FieldLabel className="ui-field">
      {label}
      {children}
    </FieldLabel>
  );
}

export function CheckField({
  label,
  ...props
}: Omit<ComponentPropsWithRef<"input">, "type" | "children"> & { label: string }) {
  return (
    <FieldLabel className="ui-check">
      <Input type="checkbox" data-1p-ignore="" {...props} />
      {label}
    </FieldLabel>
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
      <Input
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
      <Select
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
      </Select>
    </Field>
  );
}
