/** Public assets must retain the Vite base path when hosted on GitHub Pages. */
export function assetUrl(path: string) {
  return `${import.meta.env?.BASE_URL ?? "/"}${path.replace(/^\//, "")}`;
}
