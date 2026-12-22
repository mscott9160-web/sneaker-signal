type Send = (id: string, save: boolean) => Promise<{ error: string | null }>;

/**
 * One person's saved releases. Requests for the same release run one at a time, and a tap always
 * wins over a list that was requested before it.
 */
export function createSavedList(send: Send, onChange: (ids: string[]) => void) {
  let loaded: string[] = [];
  const answered = new Map<string, boolean>();
  const wanted = new Map<string, boolean>();
  const queues = new Map<string, Promise<unknown>>();

  const isSaved = (id: string) => wanted.get(id) ?? answered.get(id) ?? loaded.includes(id);
  const changed = () =>
    onChange([...new Set([...loaded, ...answered.keys(), ...wanted.keys()])].filter(isSaved));

  return {
    isSaved,
    load(ids: string[]) {
      loaded = ids;
      changed();
    },
    /** Returns what failed, or null when it worked or a later tap replaced it. */
    async toggle(id: string): Promise<"save" | "remove" | null> {
      const save = !isSaved(id);
      wanted.set(id, save);
      changed();

      const request = (queues.get(id) ?? Promise.resolve())
        .then(() => send(id, save))
        .catch(() => ({ error: "The request failed." }));
      queues.set(id, request);
      const { error } = await request;

      if (!error) answered.set(id, save);
      if (queues.get(id) !== request) return null;
      wanted.delete(id);
      changed();
      return error ? (save ? "save" : "remove") : null;
    },
  };
}
