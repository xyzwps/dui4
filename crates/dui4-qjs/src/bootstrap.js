// Host globals for the embedded QuickJS runtime: console, timers, UTF-8 codecs and microtasks.
// Host bridge methods live on globalThis.__dui4Host, installed by crates/dui4-qjs before this file runs.

globalThis.console = {
  log: (...args) => __dui4Host.log(0, args.map(String).join(" ")),
  info: (...args) => __dui4Host.log(0, args.map(String).join(" ")),
  debug: (...args) => __dui4Host.log(0, args.map(String).join(" ")),
  warn: (...args) => __dui4Host.log(1, args.map(String).join(" ")),
  error: (...args) => __dui4Host.log(2, args.map(String).join(" ")),
};

globalThis.print = (...args) => __dui4Host.log(0, args.map(String).join(" "));

class TextEncoder {
  encode(input = "") {
    const str = String(input);
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      let code = str.charCodeAt(i);
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
        const next = str.charCodeAt(++i);
        const cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        bytes.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f),
        );
      } else {
        bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      }
    }
    return new Uint8Array(bytes);
  }
}

class TextDecoder {
  decode(input) {
    if (!input) return "";
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    let out = "";
    const chunk = [];
    let i = 0;
    const n = bytes.length;
    while (i < n) {
      const b0 = bytes[i++];
      let cp;
      if (b0 < 0x80) {
        cp = b0;
      } else if ((b0 & 0xe0) === 0xc0) {
        const b1 = bytes[i++];
        cp = ((b0 & 0x1f) << 6) | (b1 & 0x3f);
      } else if ((b0 & 0xf0) === 0xe0) {
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        cp = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f);
      } else {
        const b1 = bytes[i++];
        const b2 = bytes[i++];
        const b3 = bytes[i++];
        cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      }
      if (cp > 0xffff) {
        cp -= 0x10000;
        chunk.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      } else {
        chunk.push(cp);
      }
      if (chunk.length >= 4096) {
        out += String.fromCharCode.apply(null, chunk);
        chunk.length = 0;
      }
    }
    if (chunk.length > 0) out += String.fromCharCode.apply(null, chunk);
    return out;
  }
}

globalThis.TextEncoder = TextEncoder;
globalThis.TextDecoder = TextDecoder;

globalThis.queueMicrotask = (fn) => {
  Promise.resolve().then(fn);
};

const timers = new Map();
let nextTimerId = 1;

globalThis.setTimeout = (fn, ms = 0) => {
  const id = nextTimerId++;
  timers.set(id, { fn, due: Date.now() + Number(ms), repeat: 0 });
  return id;
};

globalThis.setInterval = (fn, ms = 0) => {
  const id = nextTimerId++;
  timers.set(id, { fn, due: Date.now() + Number(ms), repeat: Math.max(1, Number(ms)) });
  return id;
};

globalThis.clearTimeout = (id) => {
  timers.delete(id);
};

globalThis.clearInterval = (id) => {
  timers.delete(id);
};

globalThis.performance = { now: () => Date.now() };

globalThis.__dui4RunTimers = () => {
  const now = Date.now();
  for (const [id, timer] of Array.from(timers)) {
    if (timer.due > now) continue;
    if (timer.repeat > 0) timer.due = now + timer.repeat;
    else timers.delete(id);
    try {
      timer.fn();
    } catch (err) {
      console.error("[dui4] timer callback failed:", err);
    }
  }
};
