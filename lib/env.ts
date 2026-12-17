import "server-only";

/**
 * Lit une variable d'environnement au moment de l'exécution (jamais à la compilation).
 * L'accès dynamique évite toute substitution par le bundler et tolère un nom
 * contenant des espaces ou une casse différente.
 */
export function envValue(name: string, ...fallbacks: string[]): string {
  const names = [name, ...fallbacks];
  for (const candidate of names) {
    const value = process.env[candidate];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  const targets = names.map((candidate) => candidate.trim().toUpperCase());
  for (const key of Object.keys(process.env)) {
    if (!targets.includes(key.trim().toUpperCase())) continue;
    const value = process.env[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}
