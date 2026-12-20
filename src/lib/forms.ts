export type FormField = { label: string; type: "text" | "number" | "check"; unit?: string; required: boolean };

/**
 * One field per line: "Label | type | unit". Type is text, number or check.
 * A "*" after the label makes the field required.
 */
export function parseFields(input: string): FormField[] {
  return input
    .split("\n")
    .map((line) => line.split("|").map((part) => part.trim()))
    .filter(([label]) => label)
    .slice(0, 30)
    .map(([label, type, unit]) => ({
      label: label.replace(/\s*\*$/, "").slice(0, 80),
      type: type === "number" || type === "check" ? type : "text",
      ...(unit ? { unit: unit.slice(0, 12) } : {}),
      required: label.endsWith("*"),
    }));
}
