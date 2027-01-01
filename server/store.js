// Everything is kept in one JSON file. It is written to a temporary file first and then renamed, so a power cut cannot
// leave half a file. During an update the old and the new process can run side by side for a moment, so the file is
// the truth: it is read again before every change, and changes made by the other process are noticed.
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { defaultSettings, firstName } from './draw.js';
import { defaultLook } from './look.js';

const empty = () => ({
  settings: defaultSettings(), look: defaultLook(), prizes: [],
  names: [], former: [], nextName: firstName, // names: [entry, text]; former: drawn earlier, no longer on the list
  draws: [], presets: {}, admin: null, sessions: {},
});

/** Settings that were added in a later version get their default. */
function complete(saved) {
  const base = empty();
  return { ...base, ...saved, settings: { ...base.settings, ...saved.settings }, look: { ...base.look, ...saved.look } };
}

const stampOf = ({ mtimeMs, size, ino }) => `${mtimeMs}-${size}-${ino}`;

export function openStore(file) {
  let state = empty();
  let stamp = '';

  /** Reads the file again if another process has changed it. Returns whether it had. */
  const refresh = () => {
    let now;
    try {
      now = stampOf(statSync(file));
      if (now === stamp) return false;
      state = complete(JSON.parse(readFileSync(file, 'utf8')));
    } catch (error) {
      if (error.code === 'ENOENT') return false; // first start, no file yet
      // A damaged file must stop the app. Carrying on would overwrite the record of the draws.
      throw new Error(`Cannot read the data file ${file}: ${error.message}`);
    }
    stamp = now;
    return true;
  };
  refresh();

  return {
    get state() { return state; },
    refresh,
    update(change) {
      const next = { ...state, ...change };
      mkdirSync(dirname(file), { recursive: true });
      const draft = `${file}.${process.pid}.tmp`;
      writeFileSync(draft, JSON.stringify(next, null, 2), { mode: 0o600 });
      renameSync(draft, file);
      stamp = stampOf(statSync(file));
      state = next;
    },
    /** Looks at the file twice a second and calls onChange(what it was) when another process has changed it. */
    watch(onChange, every = 500) {
      const timer = setInterval(async () => {
        try {
          if (stampOf(await stat(file)) === stamp) return;
          const before = state;
          if (refresh()) onChange(before);
        } catch { /* not there yet, or being renamed right now: look again next time */ }
      }, every);
      timer.unref();
      return () => clearInterval(timer);
    },
  };
}
