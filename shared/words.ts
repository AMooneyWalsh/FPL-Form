// Small wording helpers shared by the site and the share pictures.

/** "1 pt", "0 pts", "12 pts", "-1 pt". */
export function pts(n: number): string {
  return `${n} ${Math.abs(n) === 1 ? "pt" : "pts"}`;
}
