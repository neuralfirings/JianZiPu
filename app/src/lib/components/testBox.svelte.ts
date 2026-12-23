// For component tests: a value held in $state, so a bound prop the component sets is read back reactively.
export function box<T>(v: T): { v: T } {
  let s = $state(v);
  return { get v() { return s; }, set v(x: T) { s = x; } };
}
