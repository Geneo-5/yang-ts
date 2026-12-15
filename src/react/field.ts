"use client";

/**
 * 10.4.11 — the ONE native-element balise over `yangFieldSpec`. Given a node
 * addressable by path, renders the widget the spec picks and carries the §212
 * value contract through `onChange`. Native elements only, zero styling, no
 * UI kit: the host owns layout and look — `className` is the single passthrough
 * for it (applied to the emitted control, or to the fieldset for group widgets).
 * Controlled throughout — no effects, no state, safe under StrictMode.
 */
import {
  createElement,
  useMemo,
  type ChangeEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  yangFieldSpec,
  type YangFieldSpec,
  type YangFieldSpecOptions,
} from "../forms/widget-spec.js";
import type { FormModel } from "../forms/form-model.js";

/** §212 value contract: switch boolean; presence [null] | undefined; radio/select string; checkbox-group bit-name array; number number | undefined; text string.
 * @public
 */
export type YangFieldValue =
  boolean | string | readonly string[] | number | readonly [null] | undefined;

/** Props for {@link YangField}: model + addressed path + value contract.
 * @public
 */
export interface YangFieldProps {
  /** Compiled form model; absent → `undefined`. */
  model: FormModel | undefined;
  /** Form path to spec (e.g. `/oven/turned-on`); absent → `undefined`. */
  path: string | undefined;
  /** Current field value (scalar, list of records, or choice discriminator). */
  value: YangFieldValue;
  /** Called with the new value on every edit. */
  onChange: (value: YangFieldValue) => void;
  /** Radio/fieldset name; defaults to the addressed path (leaf-list entries pass their own discriminator). */
  name?: string;
  /** Single styling passthrough: applied to the emitted control (input/select), or to the fieldset for group widgets.
   * @public
   */
  className?: string;
  /** Auto-widget overrides (radioThreshold); absent = the default threshold. */
  options?: YangFieldSpecOptions;
}

/** The auto-widget decision as a hook: memoized over (model, path, radioThreshold) so a fresh options literal does not recompile.
 *
 * @param model - Compiled form model (from {@link useFormModel} or a provider); absent → `undefined`.
 * @param path - Form path to spec (e.g. `/oven/turned-on`); absent → `undefined`.
 * @param options - `radioThreshold` override; absent = the default threshold.
 * @returns Widget spec (control, target, label, help…) or `undefined` while model/path are absent.
 *
 * @public
 */
export function useYangField(
  model: FormModel | undefined,
  path: string | undefined,
  options?: YangFieldSpecOptions,
): YangFieldSpec | undefined {
  const radioThreshold = options?.radioThreshold;
  return useMemo(
    () =>
      model && path
        ? yangFieldSpec(
            model,
            path,
            radioThreshold === undefined ? {} : { radioThreshold },
          )
        : undefined,
    [model, path, radioThreshold],
  );
}

function fieldset(
  spec: YangFieldSpec,
  children: ReactNode[],
  className?: string,
): ReactElement {
  return createElement(
    "fieldset",
    { title: spec.help, className },
    createElement("legend", null, spec.label),
    ...children,
  );
}

function choiceControl(
  spec: YangFieldSpec,
  props: YangFieldProps,
  name: string,
): ReactElement {
  const { value, onChange } = props;
  const selected =
    typeof value === "string" && value !== "" ? value : undefined;
  const disabled = spec.readOnly;
  const cases = spec.choice?.cases ?? [];
  if (spec.widget === "select") {
    return createElement(
      "select",
      {
        name,
        title: spec.help,
        "aria-label": spec.label,
        className: props.className,
        value: selected ?? "",
        disabled,
        onChange: (event: ChangeEvent<HTMLSelectElement>) => {
          const next = event.target.value;
          onChange(next === "" ? undefined : next);
        },
      },
      spec.offersNone
        ? createElement("option", { key: "__none", value: "" }, "none")
        : null,
      ...cases.map((entry) =>
        createElement(
          "option",
          { key: entry.name, value: entry.name },
          entry.name,
        ),
      ),
    );
  }
  const children: ReactNode[] = [];
  if (spec.offersNone) {
    children.push(
      createElement(
        "label",
        { key: "__none" },
        createElement("input", {
          type: "radio",
          name,
          value: "",
          checked: selected === undefined,
          disabled,
          onChange: () => onChange(undefined),
        }),
        " none",
      ),
    );
  }
  cases.forEach((entry) => {
    children.push(
      createElement(
        "label",
        { key: entry.name },
        createElement("input", {
          type: "radio",
          name,
          value: entry.name,
          checked: selected === entry.name,
          disabled,
          onChange: () => onChange(entry.name),
        }),
        ` ${entry.name}`,
      ),
    );
  });
  return fieldset(spec, children, props.className);
}

function switchControl(
  spec: YangFieldSpec,
  props: YangFieldProps,
  name: string,
): ReactElement {
  const { value, onChange } = props;
  return createElement("input", {
    type: "checkbox",
    role: "switch",
    name,
    title: spec.help,
    "aria-label": spec.label,
    className: props.className,
    checked: value === true,
    disabled: spec.readOnly,
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      onChange(event.target.checked),
  });
}

function presenceControl(
  spec: YangFieldSpec,
  props: YangFieldProps,
  name: string,
): ReactElement {
  const { value, onChange } = props;
  const present = value !== undefined && value !== null;
  return createElement("input", {
    type: "checkbox",
    name,
    title: spec.help,
    "aria-label": spec.label,
    className: props.className,
    checked: present,
    disabled: spec.readOnly,
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      onChange(event.target.checked ? [null] : undefined),
  });
}

function radioGroupControl(
  spec: YangFieldSpec,
  props: YangFieldProps,
  name: string,
): ReactElement {
  const { value, onChange } = props;
  const children: ReactNode[] = (spec.options ?? []).map((option) =>
    createElement(
      "label",
      { key: option.value },
      createElement("input", {
        type: "radio",
        name,
        value: option.value,
        checked: value === option.value,
        disabled: spec.readOnly,
        onChange: () => onChange(option.value),
      }),
      ` ${option.label}`,
    ),
  );
  return fieldset(spec, children, props.className);
}

function selectControl(
  spec: YangFieldSpec,
  props: YangFieldProps,
  name: string,
): ReactElement {
  const { value, onChange } = props;
  return createElement(
    "select",
    {
      name,
      title: spec.help,
      "aria-label": spec.label,
      className: props.className,
      value: typeof value === "string" ? value : "",
      disabled: spec.readOnly,
      onChange: (event: ChangeEvent<HTMLSelectElement>) =>
        onChange(event.target.value),
    },
    ...(spec.options ?? []).map((option) =>
      createElement(
        "option",
        { key: option.value, value: option.value },
        option.label,
      ),
    ),
  );
}

function checkboxGroupControl(
  spec: YangFieldSpec,
  props: YangFieldProps,
  name: string,
): ReactElement {
  const { value, onChange } = props;
  const selected = Array.isArray(value) ? value : [];
  const options = spec.options ?? [];
  const children: ReactNode[] = options.map((option) =>
    createElement(
      "label",
      { key: option.value },
      createElement("input", {
        type: "checkbox",
        name,
        value: option.value,
        checked: selected.includes(option.value),
        disabled: spec.readOnly,
        onChange: (event: ChangeEvent<HTMLInputElement>) => {
          const next = new Set(selected);
          if (event.target.checked) {
            next.add(option.value);
          } else {
            next.delete(option.value);
          }
          onChange(
            options
              .filter((candidate) => next.has(candidate.value))
              .map((candidate) => candidate.value),
          );
        },
      }),
      ` ${option.label}`,
    ),
  );
  return fieldset(spec, children, props.className);
}

function numberControl(
  spec: YangFieldSpec,
  props: YangFieldProps,
  name: string,
): ReactElement {
  const { value, onChange } = props;
  const numeric =
    typeof value === "number" && Number.isFinite(value) ? value : undefined;
  return createElement("input", {
    type: "number",
    name,
    title: spec.help,
    "aria-label": spec.label,
    className: props.className,
    min: spec.min,
    max: spec.max,
    step: spec.step,
    value: numeric === undefined ? "" : String(numeric),
    disabled: spec.readOnly,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const text = event.target.value;
      if (text === "") {
        onChange(undefined);
        return;
      }
      const parsed = Number(text);
      onChange(Number.isFinite(parsed) ? parsed : undefined);
    },
  });
}

function textControl(
  spec: YangFieldSpec,
  props: YangFieldProps,
  name: string,
): ReactElement {
  const { value, onChange } = props;
  return createElement("input", {
    type: "text",
    name,
    title: spec.help,
    "aria-label": spec.label,
    className: props.className,
    inputMode: spec.inputmode,
    pattern: spec.pattern,
    minLength: spec.minLength,
    maxLength: spec.maxLength,
    value: typeof value === "string" ? value : "",
    disabled: spec.readOnly,
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      onChange(event.target.value),
  });
}

function unsupportedControl(
  spec: YangFieldSpec,
  props: YangFieldProps,
  name: string,
): ReactElement {
  const { value } = props;
  return createElement("input", {
    type: "text",
    name,
    title: `${spec.yangType || "unknown"}: ${spec.reason ?? "unsupported"}`,
    "aria-label": spec.label,
    className: props.className,
    value: value == null ? "" : String(value),
    disabled: true,
  });
}

function fieldControl(
  spec: YangFieldSpec,
  props: YangFieldProps,
  name: string,
): ReactElement {
  switch (spec.widget) {
    case "switch":
      return switchControl(spec, props, name);
    case "presence":
      return presenceControl(spec, props, name);
    case "radio-group":
      return radioGroupControl(spec, props, name);
    case "select":
      return selectControl(spec, props, name);
    case "checkbox-group":
      return checkboxGroupControl(spec, props, name);
    case "number":
      return numberControl(spec, props, name);
    case "text":
      return textControl(spec, props, name);
    default:
      return unsupportedControl(spec, props, name);
  }
}

/**
 * The balise: renders the widget `yangFieldSpec` picks for `path`, controlled
 * over §212. Renders `null` on an unknown path — never a guessed verdict.
 *
 * @param props - `model`/`path`/`name`/`options` plus controlled `value`/`onChange`/`disabled`/`required`/`className`.
 * @returns The rendered control, or `null` on an unknown path.
 *
 * @public
 */
export function YangField(props: YangFieldProps): ReactElement | null {
  const { model, path, name, options } = props;
  const spec = useYangField(model, path, options);
  if (!spec) {
    return null;
  }
  const controlName = name ?? spec.path;
  if (spec.target === "choice") {
    return choiceControl(spec, props, controlName);
  }
  return fieldControl(spec, props, controlName);
}
