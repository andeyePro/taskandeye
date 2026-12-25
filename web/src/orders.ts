export const FLAT_ORDERS=['priority','importance','urgency','blocked'] as const;
export type FlatOrder=typeof FLAT_ORDERS[number];
export type Order='tree'|FlatOrder;
