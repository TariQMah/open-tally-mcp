export type Theme = "auto" | "light" | "dark";

/** `false` is light, `true` is dark and "auto" follows Windows. */
export function savedTheme(): boolean | "auto" {
  const saved = localStorage.getItem("theme");
  return saved === "light" ? false : saved === "dark" ? true : "auto";
}

export function saveTheme(theme: Theme): boolean | "auto" {
  localStorage.setItem("theme", theme);
  return savedTheme();
}
