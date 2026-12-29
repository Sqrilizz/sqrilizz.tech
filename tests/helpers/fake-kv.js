import http from "node:http";

function sliceRange(length, start, stop) {
  let from = Number(start);
  let to = Number(stop);
  if (from < 0) from = Math.max(length + from, 0);
  if (to < 0) to = length + to;
  if (to >= length) to = length - 1;
  if (from > to || from >= length) return [];
  return [from, to];
}

export function startFakeKv() {
  const store = new Map();
  const timers = new Set();
  const scheduleExpiry = (key, seconds) => {
    const delay = Number(seconds) * 1000;
    if (delay > 2147483647) return;
    const timer = setTimeout(() => store.delete(key), delay);
    timer.unref();
    timers.add(timer);
  };
  const hash = (key) => {
    if (!(store.get(key) instanceof Map)) store.set(key, new Map());
    return store.get(key);
  };
  const setOf = (key) => {
    if (!(store.get(key) instanceof Set)) store.set(key, new Set());
    return store.get(key);
  };
  const sortedEntries = (key) =>
    [...(store.get(key)?.entries?.() ?? [])].sort(
      (a, b) => a[1] - b[1] || String(a[0]).localeCompare(String(b[0])),
    );

  const commands = {
    GET: ([key]) =>
      typeof store.get(key) === "string" ? store.get(key) : null,
    SET: ([key, value, ...options]) => {
      const flags = options.map((option) => String(option).toUpperCase());
      if (flags.includes("NX") && store.has(key)) return null;
      store.set(key, String(value));
      const ex = flags.indexOf("EX");
      if (ex !== -1) scheduleExpiry(key, options[ex + 1]);
      return "OK";
    },
    DEL: (keys) =>
      keys.reduce((count, key) => count + (store.delete(key) ? 1 : 0), 0),
    INCR: ([key]) => {
      const value = Number(store.get(key) || 0) + 1;
      store.set(key, String(value));
      return value;
    },
    EXPIRE: ([key, seconds]) => {
      if (!store.has(key)) return 0;
      scheduleExpiry(key, seconds);
      return 1;
    },
    HGET: ([key, field]) => store.get(key)?.get?.(String(field)) ?? null,
    HGETALL: ([key]) =>
      store.get(key) instanceof Map ? [...store.get(key)].flat() : [],
    HKEYS: ([key]) =>
      store.get(key) instanceof Map ? [...store.get(key).keys()] : [],
    HMGET: ([key, ...fields]) => {
      const target = store.get(key);
      return fields.map((field) =>
        target instanceof Map ? (target.get(String(field)) ?? null) : null,
      );
    },
    HEXISTS: ([key, field]) =>
      store.get(key) instanceof Map && store.get(key).has(String(field))
        ? 1
        : 0,
    HSET: ([key, ...pairs]) => {
      const target = hash(key);
      let added = 0;
      for (let index = 0; index < pairs.length; index += 2) {
        const field = String(pairs[index]);
        if (!target.has(field)) added += 1;
        target.set(field, String(pairs[index + 1]));
      }
      return added;
    },
    HSETNX: ([key, field, value]) => {
      const target = hash(key);
      const name = String(field);
      if (target.has(name)) return 0;
      target.set(name, String(value));
      return 1;
    },
    HDEL: ([key, ...fields]) => {
      const target = store.get(key);
      if (!(target instanceof Map)) return 0;
      return fields.reduce(
        (count, field) => count + (target.delete(String(field)) ? 1 : 0),
        0,
      );
    },
    HINCRBY: ([key, field, increment]) => {
      const target = hash(key);
      const name = String(field);
      const value = Number(target.get(name) || 0) + Number(increment);
      target.set(name, String(value));
      return value;
    },
    SADD: ([key, ...members]) => {
      const target = setOf(key);
      let added = 0;
      for (const member of members) {
        const name = String(member);
        if (!target.has(name)) {
          target.add(name);
          added += 1;
        }
      }
      return added;
    },
    SREM: ([key, ...members]) => {
      const target = store.get(key);
      if (!(target instanceof Set)) return 0;
      return members.reduce(
        (count, member) => count + (target.delete(String(member)) ? 1 : 0),
        0,
      );
    },
    LRANGE: ([key, start, stop]) => {
      const list = store.get(key);
      if (!Array.isArray(list)) return [];
      const [from, to] = sliceRange(list.length, start, stop);
      return to === undefined ? [] : list.slice(from, to + 1);
    },
    ZADD: ([key, ...pairs]) => {
      const target = hash(key);
      let added = 0;
      for (let index = 0; index < pairs.length; index += 2) {
        const score = Number(pairs[index]);
        const member = String(pairs[index + 1]);
        if (!target.has(member)) added += 1;
        target.set(member, score);
      }
      return added;
    },
    ZREM: ([key, ...members]) => {
      const target = store.get(key);
      if (!(target instanceof Map)) return 0;
      return members.reduce(
        (count, member) => count + (target.delete(member) ? 1 : 0),
        0,
      );
    },
    ZRANGE: ([key, start, stop, ...options]) => {
      const entries = sortedEntries(key);
      if (
        options.map((option) => String(option).toLowerCase()).includes("rev")
      ) {
        entries.reverse();
      }
      const [from, to] = sliceRange(entries.length, start, stop);
      return to === undefined
        ? []
        : entries.slice(from, to + 1).map(([member]) => member);
    },
    ZREMRANGEBYRANK: ([key, start, stop]) => {
      const target = store.get(key);
      if (!(target instanceof Map)) return 0;
      const entries = sortedEntries(key);
      const [from, to] = sliceRange(entries.length, start, stop);
      if (to === undefined) return 0;
      const removed = entries.slice(from, to + 1);
      for (const [member] of removed) target.delete(member);
      return removed.length;
    },
  };

  const run = ([name, ...args]) => {
    const command = commands[String(name).toUpperCase()];
    if (!command) throw new Error(`fake kv: unsupported command ${name}`);
    return command(args);
  };

  const encode = (value, base64) => {
    if (!base64) return value;
    if (typeof value === "string") return Buffer.from(value).toString("base64");
    if (Array.isArray(value)) return value.map((item) => encode(item, base64));
    return value;
  };

  const server = http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      const base64 = request.headers["upstash-encoding"] === "base64";
      const parsed = JSON.parse(body);
      const pipeline =
        request.url.startsWith("/pipeline") ||
        request.url.startsWith("/multi-exec");
      try {
        const result = pipeline
          ? parsed.map((command) => ({ result: encode(run(command), base64) }))
          : { result: encode(run(parsed), base64) };
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify(result));
      } catch (error) {
        response.statusCode = 400;
        response.end(JSON.stringify({ error: error.message }));
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        store,
        close: () => {
          for (const timer of timers) clearTimeout(timer);
          return new Promise((done) => server.close(done));
        },
      });
    });
  });
}
