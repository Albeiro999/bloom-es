type Catalog = typeof import("./match");

let catalog: Catalog | null = null;

/** The catalog of flowers, once `loadCatalog` brought it: who does not use the Bloom
 * icons never reads it. */
export const flowerCatalog = () => catalog;

export const loadCatalog = async () => (catalog ??= await import("./match"));
