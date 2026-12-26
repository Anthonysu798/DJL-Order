// The letter in the round badge beside a person's name. Names are typed by friends: one character of it, nothing more.
export function initialOf(name: string): string {
  return ([...name.trim()][0] ?? "").toLocaleUpperCase();
}
