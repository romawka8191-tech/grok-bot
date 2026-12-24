export declare function createBlindMap(engineIds: string[], random?: () => number): Record<string, string>;
export declare function withoutApiKeys<T extends Record<string, { key?: string; [key: string]: any }>>(
  config: T
): { [K in keyof T]: Omit<T[K], "key"> & { key: string } };
