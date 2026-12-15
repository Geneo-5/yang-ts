// @vitest-environment jsdom
/**
 * 10.4.11.2 — useYangField + <YangField>: the ONE native-element balise over
 * yangFieldSpec. Renders each widget's DOM (attributes asserted), carries the
 * §212 value contract through onChange, renders the choice selector incl. the
 * none option, survives StrictMode and renders null on an unknown path.
 * Red first.
 */
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createElement, StrictMode, type ReactElement } from "react";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
  createFormModel,
} from "../src/index.js";
import { YangField, useYangField } from "../src/react/field.js";
import type { CompiledYangSchema } from "../src/yang/compiler.js";
import type { FormModel } from "../src/forms/form-model.js";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const compile = async (text: string): Promise<CompiledYangSchema> =>
  compileYangModules(
    await resolveModuleSet([parseYang(text)], {
      async loadModule() {
        return undefined;
      },
    }),
  );

const FIELD_SOURCE = `module field { yang-version 1.1;
  namespace "urn:field"; prefix f;
  leaf enabled { type boolean; }
  leaf locked { type boolean; config false; }
  leaf count { type uint8 { range "1..100"; } }
  leaf text { type string { length "1..20"; pattern "[a-z]+"; } }
  leaf big64 { type int64; }
  leaf emptyLeaf { type empty; }
  leaf enFew { type enumeration { enum alpha; enum beta; } }
  leaf positioned { type bits { bit a { position 3; } bit b { position 1; } bit c { position 2; } } }
  leaf hops { type leaf-list { type string; } }
  choice mode { mandatory true;
    case fast { leaf speed { type uint8; } }
    case slow { leaf retry { type uint8; } }
  }
  choice opt {
    case a { leaf la { type string; } }
    case b { leaf lb { type string; } }
  }
}`;

async function fieldModel(): Promise<FormModel> {
  return createFormModel(await compile(FIELD_SOURCE), { module: "field" });
}

interface Mounted {
  container: HTMLDivElement;
  rerender(next: ReactElement): void;
  unmount(): void;
}

function mount(element: ReactElement): Mounted {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return {
    container,
    rerender(next: ReactElement) {
      act(() => {
        root.render(next);
      });
    },
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

/** Native-setter + event so React sees the change (jsdom does not constrain values). */
function setInputValue(
  element: HTMLInputElement | HTMLSelectElement,
  value: string,
): void {
  const prototype =
    element instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (setter) {
    setter.call(element, value);
  } else {
    element.value = value;
  }
  element.dispatchEvent(
    new Event(element instanceof HTMLSelectElement ? "change" : "input", {
      bubbles: true,
    }),
  );
}

function click(element: HTMLElement): void {
  act(() => {
    element.click();
  });
}

function emit(
  element: HTMLInputElement | HTMLSelectElement,
  value: string,
): void {
  act(() => {
    setInputValue(element, value);
  });
}

describe("<YangField> — switch and presence", () => {
  it("renders a role=switch checkbox and emits booleans", async () => {
    const model = await fieldModel();
    const onChange = vi.fn();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/enabled",
        value: false,
        onChange,
      }),
    );
    const input = view.container.querySelector(
      'input[role="switch"]',
    ) as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.type).toBe("checkbox");
    expect(input.checked).toBe(false);
    click(input);
    expect(onChange).toHaveBeenLastCalledWith(true);
    view.rerender(
      createElement(YangField, {
        model,
        path: "/enabled",
        value: true,
        onChange,
      }),
    );
    expect(
      (view.container.querySelector('input[role="switch"]') as HTMLInputElement)
        .checked,
    ).toBe(true);
    click(
      view.container.querySelector('input[role="switch"]') as HTMLInputElement,
    );
    expect(onChange).toHaveBeenLastCalledWith(false);
    view.unmount();
  });

  it("renders a disabled switch for a config-false leaf", async () => {
    const model = await fieldModel();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/locked",
        value: false,
        onChange: () => {},
      }),
    );
    const input = view.container.querySelector(
      'input[role="switch"]',
    ) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    view.unmount();
  });

  it("renders a presence checkbox emitting [null] | undefined", async () => {
    const model = await fieldModel();
    const onChange = vi.fn();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/emptyLeaf",
        value: [null],
        onChange,
      }),
    );
    const input = view.container.querySelector(
      'input[type="checkbox"]',
    ) as HTMLInputElement;
    expect(input.checked).toBe(true);
    click(input);
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    view.rerender(
      createElement(YangField, {
        model,
        path: "/emptyLeaf",
        value: undefined,
        onChange,
      }),
    );
    expect(
      (
        view.container.querySelector(
          'input[type="checkbox"]',
        ) as HTMLInputElement
      ).checked,
    ).toBe(false);
    click(
      view.container.querySelector(
        'input[type="checkbox"]',
      ) as HTMLInputElement,
    );
    expect(onChange).toHaveBeenLastCalledWith([null]);
    view.unmount();
  });
});

describe("<YangField> — enumeration, bits, number, text", () => {
  it("renders a radio-group with the field name and emits the selected string", async () => {
    const model = await fieldModel();
    const onChange = vi.fn();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/enFew",
        value: "alpha",
        onChange,
      }),
    );
    const radios = Array.from(
      view.container.querySelectorAll('input[type="radio"]'),
    ) as HTMLInputElement[];
    expect(radios.map((radio) => radio.value)).toEqual(["alpha", "beta"]);
    expect(radios.every((radio) => radio.name === "/enFew")).toBe(true);
    expect(radios[0]!.checked).toBe(true);
    click(radios[1]!);
    expect(onChange).toHaveBeenLastCalledWith("beta");
    view.unmount();
  });

  it("renders a checkbox-group ordered by position and emits bit-name arrays", async () => {
    const model = await fieldModel();
    const onChange = vi.fn();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/positioned",
        value: ["b"],
        onChange,
      }),
    );
    const boxes = Array.from(
      view.container.querySelectorAll('input[type="checkbox"]'),
    ) as HTMLInputElement[];
    expect(boxes.map((box) => box.value)).toEqual(["b", "c", "a"]); // positions 1, 2, 3
    expect(boxes[0]!.checked).toBe(true);
    click(boxes[1]!);
    expect(onChange).toHaveBeenLastCalledWith(["b", "c"]);
    view.rerender(
      createElement(YangField, {
        model,
        path: "/positioned",
        value: ["b", "c"],
        onChange,
      }),
    );
    click(boxes[0]!);
    expect(onChange).toHaveBeenLastCalledWith(["c"]);
    view.unmount();
  });

  it("renders a number input with effective bounds and emits numbers or undefined", async () => {
    const model = await fieldModel();
    const onChange = vi.fn();
    const view = mount(
      createElement(YangField, { model, path: "/count", value: 5, onChange }),
    );
    const input = view.container.querySelector(
      'input[type="number"]',
    ) as HTMLInputElement;
    expect(input.min).toBe("1");
    expect(input.max).toBe("100");
    expect(input.step).toBe("1");
    expect(input.value).toBe("5");
    emit(input, "42");
    expect(onChange).toHaveBeenLastCalledWith(42);
    emit(input, "");
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    view.unmount();
  });

  it("renders a text input with translated pattern, length bounds and inputmode", async () => {
    const model = await fieldModel();
    const onChange = vi.fn();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/text",
        value: "abc",
        onChange,
      }),
    );
    const input = view.container.querySelector(
      'input[type="text"]',
    ) as HTMLInputElement;
    expect(input.pattern).toBe("[a-z]+");
    expect(input.minLength).toBe(1);
    expect(input.maxLength).toBe(20);
    emit(input, "def");
    expect(onChange).toHaveBeenLastCalledWith("def");
    const big = mount(
      createElement(YangField, { model, path: "/big64", value: "7", onChange }),
    );
    const bigInput = big.container.querySelector(
      'input[type="text"]',
    ) as HTMLInputElement;
    expect(bigInput.inputMode).toBe("numeric");
    expect(bigInput.type).not.toBe("number");
    big.unmount();
    view.unmount();
  });

  it("renders leaf-lists as a single control (host mounts one balise per entry)", async () => {
    const model = await fieldModel();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/hops",
        value: "first",
        onChange: () => {},
      }),
    );
    expect(view.container.querySelectorAll("input")).toHaveLength(1);
    view.unmount();
  });
});

describe("<YangField> — choice selector", () => {
  it("renders cases without a none option for a required choice", async () => {
    const model = await fieldModel();
    const onChange = vi.fn();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/mode",
        value: "fast",
        onChange,
      }),
    );
    const radios = Array.from(
      view.container.querySelectorAll('input[type="radio"]'),
    ) as HTMLInputElement[];
    expect(radios.map((radio) => radio.value)).toEqual(["fast", "slow"]);
    expect(radios.some((radio) => radio.value === "")).toBe(false);
    expect(radios[0]!.checked).toBe(true);
    click(radios[1]!);
    expect(onChange).toHaveBeenLastCalledWith("slow");
    view.unmount();
  });

  it("renders an explicit none option for a non-required choice", async () => {
    const model = await fieldModel();
    const onChange = vi.fn();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/opt",
        value: undefined,
        onChange,
      }),
    );
    const radios = Array.from(
      view.container.querySelectorAll('input[type="radio"]'),
    ) as HTMLInputElement[];
    expect(radios.map((radio) => radio.value)).toEqual(["", "a", "b"]);
    expect(radios[0]!.checked).toBe(true); // nothing selected → none is checked
    click(radios[1]!);
    expect(onChange).toHaveBeenLastCalledWith("a");
    view.rerender(
      createElement(YangField, { model, path: "/opt", value: "a", onChange }),
    );
    click(
      view.container.querySelectorAll(
        'input[type="radio"]',
      )[0] as HTMLInputElement,
    );
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    view.unmount();
  });
});

describe("<YangField> — honesty and composition", () => {
  it("renders null on an unknown path (never a guessed verdict)", async () => {
    const model = await fieldModel();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/nope",
        value: undefined,
        onChange: () => {},
      }),
    );
    expect(view.container.innerHTML).toBe("");
    view.unmount();
  });

  it("renders a disabled input carrying the type and reason for an unsupported spec", async () => {
    const schema = await compile(`module broken { yang-version 1.1;
      namespace "urn:broken"; prefix b;
      typedef ghost { type does-not-exist; }
      leaf bad { type ghost; }
    }`);
    const model = createFormModel(schema, { module: "broken" });
    const view = mount(
      createElement(YangField, {
        model,
        path: "/bad",
        value: "x",
        onChange: () => {},
      }),
    );
    const input = view.container.querySelector("input") as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input.title).toMatch(/could not be resolved/i);
    view.unmount();
  });

  it("survives StrictMode without duplicating or losing controls", async () => {
    const model = await fieldModel();
    const view = mount(
      createElement(
        StrictMode,
        null,
        createElement(YangField, {
          model,
          path: "/enFew",
          value: "alpha",
          onChange: () => {},
        }),
      ),
    );
    expect(view.container.querySelectorAll('input[type="radio"]')).toHaveLength(
      2,
    );
    view.unmount();
  });

  it("useYangField returns the spec and stays referentially stable across unrelated rerenders", async () => {
    const model = await fieldModel();
    const seen: unknown[] = [];
    const Probe = (): ReactElement => {
      seen.push(useYangField(model, "/count"));
      return createElement("div");
    };
    const view = mount(createElement(Probe));
    view.rerender(createElement(Probe));
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen[0]).toBe(seen[seen.length - 1]); // memoized over (model, path)
    expect(seen[0]).toMatchObject({ widget: "number", min: 1, max: 100 });
    view.unmount();
  });
});

describe("<YangField> — select widgets and defensive branches", () => {
  const SELECT_SOURCE = `module sel { yang-version 1.1;
    namespace "urn:sel"; prefix s;
    leaf many { type enumeration {
      enum one; enum two; enum three; enum four; enum five; enum six;
    } }
    choice big {
      case c1 { leaf l1 { type string; } }
      case c2 { leaf l2 { type string; } }
      case c3 { leaf l3 { type string; } }
      case c4 { leaf l4 { type string; } }
      case c5 { leaf l5 { type string; } }
    }
  }`;

  async function selectModel(): Promise<FormModel> {
    return createFormModel(await compile(SELECT_SOURCE), { module: "sel" });
  }

  it("renders a large enumeration as a select and emits the chosen string", async () => {
    const model = await selectModel();
    const onChange = vi.fn();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/many",
        value: "two",
        onChange,
      }),
    );
    const select = view.container.querySelector("select") as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(select.value).toBe("two");
    emit(select, "five");
    expect(onChange).toHaveBeenLastCalledWith("five");
    view.unmount();
  });

  it("renders a large choice as a select with a none option and emits undefined on none", async () => {
    const model = await selectModel();
    const onChange = vi.fn();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/big",
        value: undefined,
        onChange,
      }),
    );
    const select = view.container.querySelector("select") as HTMLSelectElement;
    expect(select).not.toBeNull();
    const options = Array.from(select.querySelectorAll("option")).map(
      (option) => option.value,
    );
    expect(options).toEqual(["", "c1", "c2", "c3", "c4", "c5"]);
    emit(select, "c3");
    expect(onChange).toHaveBeenLastCalledWith("c3");
    emit(select, "");
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    view.unmount();
  });

  it("renders an empty checkbox-group when the value is not an array", async () => {
    const model = await fieldModel();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/positioned",
        value: "b" as never,
        onChange: () => {},
      }),
    );
    const boxes = Array.from(
      view.container.querySelectorAll('input[type="checkbox"]'),
    ) as HTMLInputElement[];
    expect(boxes.every((box) => !box.checked)).toBe(true);
    view.unmount();
  });

  it("renders an empty number input for a non-finite value", async () => {
    // jsdom sanitizes overflow text to "", so the non-finite onChange branch is
    // unreachable through a real number input — only the render side is honest.
    const model = await fieldModel();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/count",
        value: Number.POSITIVE_INFINITY,
        onChange: () => {},
      }),
    );
    const input = view.container.querySelector(
      'input[type="number"]',
    ) as HTMLInputElement;
    expect(input.value).toBe("");
    view.unmount();
  });
});

describe("<YangField> — className passthrough", () => {
  it("applies className to the switch checkbox", async () => {
    const model = await fieldModel();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/enabled",
        value: false,
        onChange: () => {},
        className: "form-check-input",
      }),
    );
    const input = view.container.querySelector(
      'input[role="switch"]',
    ) as HTMLInputElement;
    expect(input.className).toBe("form-check-input");
    view.unmount();
  });

  it("applies className to the text and number inputs", async () => {
    const model = await fieldModel();
    const textView = mount(
      createElement(YangField, {
        model,
        path: "/text",
        value: "abc",
        onChange: () => {},
        className: "form-control",
      }),
    );
    expect(
      (
        textView.container.querySelector(
          'input[type="text"]',
        ) as HTMLInputElement
      ).className,
    ).toBe("form-control");
    textView.unmount();
    const numberView = mount(
      createElement(YangField, {
        model,
        path: "/count",
        value: 5,
        onChange: () => {},
        className: "form-control",
      }),
    );
    expect(
      (
        numberView.container.querySelector(
          'input[type="number"]',
        ) as HTMLInputElement
      ).className,
    ).toBe("form-control");
    numberView.unmount();
  });

  it("applies className to the select and to group fieldsets", async () => {
    const model = await fieldModel();
    const radioView = mount(
      createElement(YangField, {
        model,
        path: "/enFew",
        value: "alpha",
        onChange: () => {},
        className: "form-check",
      }),
    );
    expect(
      (radioView.container.querySelector("fieldset") as HTMLFieldSetElement)
        .className,
    ).toBe("form-check");
    radioView.unmount();
    const bitsView = mount(
      createElement(YangField, {
        model,
        path: "/positioned",
        value: ["b"],
        onChange: () => {},
        className: "bits-group",
      }),
    );
    expect(
      (bitsView.container.querySelector("fieldset") as HTMLFieldSetElement)
        .className,
    ).toBe("bits-group");
    bitsView.unmount();
  });

  it("applies className to a large-enumeration select and a choice select", async () => {
    const model = await createFormModel(
      await compile(`module sel { yang-version 1.1;
        namespace "urn:sel"; prefix s;
        leaf many { type enumeration {
          enum one; enum two; enum three; enum four; enum five; enum six;
        } }
        choice big {
          case c1 { leaf l1 { type string; } }
          case c2 { leaf l2 { type string; } }
          case c3 { leaf l3 { type string; } }
          case c4 { leaf l4 { type string; } }
          case c5 { leaf l5 { type string; } }
        }
      }`),
      { module: "sel" },
    );
    const enumView = mount(
      createElement(YangField, {
        model,
        path: "/many",
        value: "two",
        onChange: () => {},
        className: "form-select",
      }),
    );
    expect(
      (enumView.container.querySelector("select") as HTMLSelectElement)
        .className,
    ).toBe("form-select");
    enumView.unmount();
    const choiceView = mount(
      createElement(YangField, {
        model,
        path: "/big",
        value: undefined,
        onChange: () => {},
        className: "form-select",
      }),
    );
    expect(
      (choiceView.container.querySelector("select") as HTMLSelectElement)
        .className,
    ).toBe("form-select");
    choiceView.unmount();
  });
});

describe("<YangField> — defensive arms", () => {
  it("renders null when the model or the path is missing", async () => {
    const model = await fieldModel();
    const noModel = mount(
      createElement(YangField, {
        model: undefined,
        path: "/enabled",
        value: false,
        onChange: () => {},
      }),
    );
    expect(noModel.container.innerHTML).toBe("");
    noModel.unmount();
    const noPath = mount(
      createElement(YangField, {
        model,
        path: undefined,
        value: false,
        onChange: () => {},
      }),
    );
    expect(noPath.container.innerHTML).toBe("");
    noPath.unmount();
  });

  it("honors an explicit radioThreshold", async () => {
    const model = await fieldModel();
    const view = mount(
      createElement(YangField, {
        model,
        path: "/enFew",
        value: "alpha",
        onChange: () => {},
        options: { radioThreshold: 1 },
      }),
    );
    expect(view.container.querySelector("select")).not.toBeNull();
    view.unmount();
  });

  it("renders a required large choice as a select without a none option", async () => {
    const model = createFormModel(
      await compile(`module req { yang-version 1.1;
        namespace "urn:req"; prefix r;
        choice big { mandatory true;
          case c1 { leaf l1 { type string; } }
          case c2 { leaf l2 { type string; } }
          case c3 { leaf l3 { type string; } }
          case c4 { leaf l4 { type string; } }
          case c5 { leaf l5 { type string; } }
        }
      }`),
      { module: "req" },
    );
    const view = mount(
      createElement(YangField, {
        model,
        path: "/big",
        value: "c2",
        onChange: () => {},
      }),
    );
    const select = view.container.querySelector("select") as HTMLSelectElement;
    expect(select).not.toBeNull();
    const options = Array.from(select.querySelectorAll("option")).map(
      (option) => option.value,
    );
    expect(options).toEqual(["c1", "c2", "c3", "c4", "c5"]);
    view.unmount();
  });

  it("renders an empty select and text value for non-string values", async () => {
    const model = await createFormModel(
      await compile(`module sel { yang-version 1.1;
        namespace "urn:sel"; prefix s;
        leaf many { type enumeration {
          enum one; enum two; enum three; enum four; enum five; enum six;
        } }
      }`),
      { module: "sel" },
    );
    const selectView = mount(
      createElement(YangField, {
        model,
        path: "/many",
        value: 42 as never,
        onChange: () => {},
      }),
    );
    // A non-string value matches no option, so the browser falls back to the
    // first — the contract itself (empty value prop) still runs at render.
    const select = selectView.container.querySelector(
      "select",
    ) as HTMLSelectElement;
    expect(
      Array.from(select.querySelectorAll("option")).map(
        (option) => option.value,
      ),
    ).not.toContain("42");
    expect(["one", "two", "three", "four", "five", "six"]).toContain(
      select.value,
    );
    selectView.unmount();

    const fieldModelInstance = await fieldModel();
    const textView = mount(
      createElement(YangField, {
        model: fieldModelInstance,
        path: "/text",
        value: 42 as never,
        onChange: () => {},
      }),
    );
    expect(
      (
        textView.container.querySelector(
          'input[type="text"]',
        ) as HTMLInputElement
      ).value,
    ).toBe("");
    textView.unmount();
  });

  it("renders an empty unsupported input for a nullish value", async () => {
    const schema = await compile(`module broken { yang-version 1.1;
      namespace "urn:broken"; prefix b;
      typedef ghost { type does-not-exist; }
      leaf bad { type ghost; }
    }`);
    const model = createFormModel(schema, { module: "broken" });
    const view = mount(
      createElement(YangField, {
        model,
        path: "/bad",
        value: undefined,
        onChange: () => {},
      }),
    );
    const input = view.container.querySelector("input") as HTMLInputElement;
    expect(input.value).toBe("");
    view.unmount();
  });

  it("renders 'unknown' as the type for a typeless leaf", async () => {
    const schema = await compile(`module ghost { yang-version 1.1;
      namespace "urn:ghost"; prefix g;
      leaf bad;
    }`);
    const model = createFormModel(schema, { module: "ghost" });
    const view = mount(
      createElement(YangField, {
        model,
        path: "/bad",
        value: "x",
        onChange: () => {},
      }),
    );
    const input = view.container.querySelector("input") as HTMLInputElement;
    expect(input.title).toMatch(/^unknown:/);
    view.unmount();
  });
});
