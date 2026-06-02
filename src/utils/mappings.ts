export function labelsByValues(values: number[], mapping: Record<number, string>): string[] {
  return values.map((item) => mapping[item]).filter(Boolean);
}
