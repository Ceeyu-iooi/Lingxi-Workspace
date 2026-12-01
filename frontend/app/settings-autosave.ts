type Values = Record<string, unknown>;
interface Options {
  initial: Values;
  read: () => Values;
  write: (patch: Values, snapshot: Values) => Promise<void>;
  status: (state: 'idle' | 'pending' | 'saving' | 'saved' | 'error', error?: unknown) => void;
}

/** One ordered writer per mounted preferences panel; newer edits stay in the queue. */
export function createSettingsAutosave({initial, read, write, status}: Options) {
  let saved = structuredClone(initial), timer: ReturnType<typeof setTimeout> | undefined;
  let flight: Promise<boolean> | undefined, disposed = false, failed = false;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const patch = (value: Values) => Object.fromEntries(Object.entries(value).filter(([key, item]) => !same(item, saved[key])));
  const dirty = () => Object.keys(patch(read())).length > 0;
  async function drain() {
    try {
      while (!disposed) {
        const snapshot = structuredClone(read()), changes = patch(snapshot);
        if (!Object.keys(changes).length) { status('saved'); return true; }
        status('saving');
        await write(changes, snapshot);
        saved = {...saved, ...changes};
      }
      return false;
    } catch (error) { failed = true; if (!disposed) status('error', error); return false; }
  }
  async function flush(): Promise<boolean> {
    clearTimeout(timer);
    if (disposed) return !dirty();
    if (flight) { if (!await flight) return false; return dirty() ? flush() : true; }
    failed = false;
    flight = drain();
    const result = await flight;
    flight = undefined;
    return result;
  }
  function change() {
    clearTimeout(timer); failed = false;
    status(dirty() ? 'pending' : 'idle');
    if (dirty()) timer = setTimeout(() => { if (!failed) void flush(); }, 350);
  }
  return {change, flush, dirty, dispose() { disposed = true; clearTimeout(timer); }};
}

if (typeof window !== 'undefined') Object.assign(window, {createSettingsAutosave});
