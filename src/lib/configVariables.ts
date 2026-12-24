/** A configuration variable as the API returns it. */
export type ConfigVariable = { id?: unknown; name?: unknown; value?: unknown };

/** The first of `names` that is set (the same setting can have the prefix BALENA_ or RESIN_). */
export const pickVariable = (
  names: readonly string[],
  variables: ConfigVariable[] | undefined,
): ConfigVariable | undefined =>
  names.map((name) => variables?.find((variable) => variable.name === name)).find(Boolean);
