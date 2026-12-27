/** Where a product's photo lives: one file per product id, whatever its collection. */
export const imageFor = (id: string): string => `/wall/collection/${id}.webp`;
