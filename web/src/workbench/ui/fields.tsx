import { useCallback, type ComponentPropsWithRef, type ReactNode } from "react";
import "./controls.css";

export function Fieldset(props: ComponentPropsWithRef<"fieldset">) {
  return <fieldset {...props} />;
}

export function Input(props: ComponentPropsWithRef<"input">) {
  return <input data-1p-ignore="" {...props} />;
}
export function Select(props: ComponentPropsWithRef<"select">) {
  return <select data-1p-ignore="" {...props} />;
}
export function Textarea(props: ComponentPropsWithRef<"textarea">) {
  return <textarea data-1p-ignore="" {...props} />;
}

export function FieldLabel(props: ComponentPropsWithRef<"label">) {
  // biome-ignore lint/a11y/noLabelWithoutControl: Callers nest a control or supply htmlFor.
  return <label {...props} />;
}

export function Field({
  label,
  hideLabel,
  children,
}: {
  label: string;
  hideLabel?: boolean;
  children: ReactNode;
}) {
  return (
    <FieldLabel className="ui-field">
      {hideLabel ? <span className="ui-visually-hidden">{label}</span> : label}
      {children}
    </FieldLabel>
  );
}

export function CheckField({
  label,
  ref,
  indeterminate = false,
  ...props
}: Omit<ComponentPropsWithRef<"input">, "type" | "children"> & {
  label: string;
  indeterminate?: boolean;
}) {
  // Mixed is a native checkbox property, unavailable as an HTML attribute.
  const attach = useCallback(
    (input: HTMLInputElement | null) => {
      if (input) input.indeterminate = indeterminate;
      if (typeof ref === "function") return ref(input);
      if (ref) ref.current = input;
    },
    [ref, indeterminate],
  );
  return (
    <FieldLabel className="ui-check">
      <Input type="checkbox" ref={attach} {...props} />
      {label}
    </FieldLabel>
  );
}

export function NumberField({
  label,
  hideLabel,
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
  hideLabel?: boolean;
  value: number;
  change: (value: number) => void;
  min?: number;
  max?: number;
  step?: number | "any";
}) {
  return (
    <Field label={label} hideLabel={hideLabel}>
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
  hideLabel,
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
  hideLabel?: boolean;
  items: readonly { id: string; name: string }[];
  value?: string;
  empty: string;
  change: (id: string) => void;
}) {
  return (
    <Field label={label} hideLabel={hideLabel}>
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
