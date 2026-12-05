/**
 * Klassen verbinden, ohne tailwind-merge: Der Shop lädt so ~25 KB weniger JavaScript. Klassen,
 * die sich widersprechen, dürfen hier nicht gemeinsam vorkommen – jede Bedingung setzt eine.
 */
export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}
