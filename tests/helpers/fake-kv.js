import http from "node:http";

export function startFakeKv() {
  const store = new Map();
  const timers = new Set();
  const hash = (key) => {
    if (!(store.get(key) instanceof Map)) store.set(key, new Map());
    return store.get(key);
  };

  const commands = {
    GET: ([key]) =>
      typeof store.get(key) === "string" ? store.get(key) : null,
    SET: ([key, value, ...options]) => {
      const flags = options.map((option) => String(option).toUpperCase());
      if (flags.includes("NX") && store.has(key)) return null;
      store.set(key, String(value));
      const ex = flags.indexOf("EX");
      if (ex !== -1) {
        const timer = setTimeout(
          () => store.delete(key),
          Number(options[ex + 1]) * 1000,
        );
        timer.unref();
        timers.add(timer);
      }
      return "OK";
    },
    DEL: (keys) =>
      keys.reduce((count, key) => count + (store.delete(key) ? 1 : 0), 0),
    INCR: ([key]) => {
      const value = Number(store.get(key) || 0) + 1;
      store.set(key, String(value));
      return value;
    },
    EXPIRE: () => 1,
    HGET: ([key, field]) => store.get(key)?.get?.(field) ?? null,
    HGETALL: ([key]) =>
      store.get(key) instanceof Map ? [...store.get(key)].flat() : [],
    HKEYS: ([key]) =>
      store.get(key) instanceof Map ? [...store.get(key).keys()] : [],
    HSET: ([key, ...pairs]) => {
      const target = hash(key);
      let added = 0;
      for (let index = 0; index < pairs.length; index += 2) {
        if (!target.has(pairs[index])) added += 1;
        target.set(pairs[index], String(pairs[index + 1]));
      }
      return added;
    },
    HSETNX: ([key, field, value]) => {
      const target = hash(key);
      if (target.has(field)) return 0;
      target.set(field, String(value));
      return 1;
    },
    HDEL: ([key, ...fields]) => {
      const target = store.get(key);
      if (!(target instanceof Map)) return 0;
      return fields.reduce(
        (count, field) => count + (target.delete(field) ? 1 : 0),
        0,
      );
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
