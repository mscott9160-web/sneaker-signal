import { describe, expect, it } from "vitest";
import { createSavedList } from "./saved-list";

function setup() {
  const sent: { id: string; save: boolean; answer: (error?: string) => void }[] = [];
  let shown: string[] = [];
  const list = createSavedList(
    (id, save) =>
      new Promise((resolve) => {
        sent.push({ id, save, answer: (error) => resolve({ error: error ?? null }) });
      }),
    (ids) => (shown = ids),
  );
  return { list, sent, shown: () => shown };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("saved list", () => {
  it("keeps a tap made before an older list arrives, during and after the request", async () => {
    const { list, sent, shown } = setup();
    const tap = list.toggle("a");
    list.load(["b"]);
    expect(shown().toSorted()).toEqual(["a", "b"]);
    await settle();
    sent[0].answer();
    expect(await tap).toBeNull();
    list.load(["b"]);
    expect(shown().toSorted()).toEqual(["a", "b"]);
  });

  it("sends a quick save and remove in order", async () => {
    const { list, sent, shown } = setup();
    const save = list.toggle("a");
    const remove = list.toggle("a");
    await settle();
    expect(sent.map((request) => request.save)).toEqual([true]);
    expect(shown()).toEqual([]);
    sent[0].answer();
    await settle();
    expect(sent.map((request) => request.save)).toEqual([true, false]);
    sent[1].answer();
    expect(await Promise.all([save, remove])).toEqual([null, null]);
    expect(shown()).toEqual([]);
  });

  it("goes back to what is really stored when a request fails", async () => {
    const { list, sent, shown } = setup();
    list.load(["a"]);
    const remove = list.toggle("a");
    expect(shown()).toEqual([]);
    await settle();
    sent[0].answer("offline");
    expect(await remove).toBe("remove");
    expect(shown()).toEqual(["a"]);

    const first = list.toggle("b");
    const second = list.toggle("b");
    await settle();
    sent[1].answer();
    await settle();
    sent[2].answer("offline");
    expect(await Promise.all([first, second])).toEqual([null, "remove"]);
    expect(shown().toSorted()).toEqual(["a", "b"]);
  });
});
