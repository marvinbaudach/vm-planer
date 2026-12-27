/** jsdom has no `DataTransfer`: a Map-backed stand-in with the parts the screen uses. */
export type FakeDataTransfer = {
  readonly types: readonly string[];
  setData: (type: string, value: string) => void;
  getData: (type: string) => string;
  dropEffect: string;
  effectAllowed: string;
};

export function createDataTransfer(): FakeDataTransfer {
  const data = new Map<string, string>();
  return {
    get types() {
      return Array.from(data.keys());
    },
    setData: (type, value) => {
      data.set(type, value);
    },
    getData: (type) => data.get(type) ?? "",
    dropEffect: "none",
    effectAllowed: "uninitialized",
  };
}
