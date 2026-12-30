// Run from app/ with jsdom on NODE_PATH. Only use trusted local Expo exports.
// This measures DOM updates with synthetic layout and preloaded rows, not browser frames.
const fs = require("fs"),
  http = require("http"),
  path = require("path"),
  { JSDOM } = require("jsdom");
const skeleton = process.argv.includes("--skeleton");
const island = process.argv.includes("--island");
const width = island ? 360 : 390;
const root = path.resolve(process.argv[2] || "dist");
const data = require(process.cwd() + "/data/storage.ts"),
  stress = require(process.cwd() + "/data/stress.ts").stress(
    require(process.cwd() + "/data/seed.ts").products,
  );
function rows(d) {
  return { ...data.delta(d), ...data.catalogDelta(d.catalogs) };
}
const big = rows(stress),
  small = rows(
    data.migrate(null, null, require(process.cwd() + "/data/seed.ts").products),
  );
const server = http.createServer((req, res) => {
  let file = path.resolve(root, "." + path.posix.normalize("/" + req.url.split("?")[0]));
  if (!fs.existsSync(file) || !fs.statSync(file).isFile())
    file = path.resolve(root, "index.html");
  if (!file.startsWith(path.resolve(root) + path.sep)) {
    res.writeHead(403);
    res.end();
    return;
  }
  // Instrument only the HTTP response. Fail below if Metro changes the matching code.
  let body = fs.readFileSync(file);
  if (file.endsWith(".js")) {
    res.setHeader("Content-Type", "application/javascript");
    let s = body.toString();
    if (/(estoque|historico)-/.test(file))
      s = s.replace(
        /function \w+\(\)\{(?=.{0,130}useProducts)/,
        "$&window.renders++;",
      );
    if (s.includes("tico-stress"))
      s = s.replace(
        /\[(\w+),(\w+)\]=\(0,\w+.useState\)\("+"\),\[\w+,\w+\]=\(0,\w+.useState\)\((?:\(\)=>)?\(0,\w+.day\)\(\)\)/,
        "$&,probe=(window.toast=$2)",
      );
    body = s;
  } else if (file.endsWith("html")) res.setHeader("Content-Type", "text/html");
  res.end(body);
});
const wait = (n) => new Promise((r) => setTimeout(r, n));
async function test(route) {
  const db = route.includes("grande") ? big : small;
  const dom = await JSDOM.fromURL(
    "http://127.0.0.1:" + server.address().port + "/" + route,
    {
      runScripts: "dangerously",
      resources: "usable",
      pretendToBeVisual: true,
      beforeParse(w) {
        Object.assign(w, {
          IDBKeyRange: { lowerBound: (x) => x },
          renders: 0,
          fetch: (url, o) => fetch(new URL(url, w.location), o),
          Request,
          Response,
          Headers,
          structuredClone,
          TextDecoder,
          TextEncoder,
          MessageChannel,
          matchMedia: (query) => ({
            matches: island && query === "(pointer: coarse)",
            addListener() {},
            removeListener() {},
            addEventListener() {},
            removeEventListener() {},
          }),
          ResizeObserver: class {
            constructor(cb) {
              this.cb = cb;
            }
            observe(el) {
              setTimeout(
                () =>
                  el.isConnected &&
                  this.cb([
                    { target: el, contentRect: el.getBoundingClientRect() },
                  ]),
                1,
              );
            }
            unobserve() {}
            disconnect() {}
          },
          IntersectionObserver: class {
            observe() {}
            unobserve() {}
            disconnect() {}
          },
          indexedDB: {
            open() {
              let req = {
                result: {
                  transaction() {
                    let tx = {
                      objectStore: (t) => ({
                        get: () => ({ result: true }),
                        index: () => ({
                          getAll: (pos, size) => {
                            const rows = db[t] || [],
                              start = pos == null ? 0 : pos - rows[0].pos + 1;
                            const r = {
                              result: size
                                ? rows.slice(start, start + size)
                                : rows,
                            };
                            queueMicrotask(() => r.onsuccess());
                            return r;
                          },
                        }),
                        put() {},
                      }),
                    };
                    setTimeout(() => tx.oncomplete(), 1);
                    return tx;
                  },
                },
              };
              setTimeout(() => req.onsuccess(), 1);
              return req;
            },
          },
        });
        w.document.fonts = {
          add() {},
          check() {
            return true;
          },
          load: async () => [],
          ready: Promise.resolve(),
        };
        w.FontFace = class {
          async load() {
            return this;
          }
        };
        w.HTMLElement.prototype.getBoundingClientRect = function () {
          return {
            width,
            height: this.style.position === "absolute" ? 110 : 740,
            top: 0,
            left: 0,
            right: width,
            bottom: 740,
            x: 0,
            y: 0,
          };
        };
        for (let k of [
          "offsetHeight",
          "clientHeight",
          "offsetWidth",
          "clientWidth",
        ])
          Object.defineProperty(w.HTMLElement.prototype, k, {
            get() {
              return this.getBoundingClientRect()[
                k.endsWith("Height") ? "height" : "width"
              ];
            },
          });
      },
    },
  );
  let w = dom.window,
    d = w.document;
  if (skeleton) {
    const busy = '[aria-busy="true"][aria-label="Carregando…"]';
    for (let i = 0; i < 500 && !d.querySelector(busy); i++) await wait(5);
    await wait(450);
    const node = d.querySelector(busy);
    if (!node?.querySelector('[aria-hidden="true"]'))
      throw Error(
        "Missing skeleton " + route + " " + d.body.textContent.slice(0, 100),
      );
    console.log(
      "OK",
      route,
      node.querySelectorAll('[aria-hidden="true"]').length,
    );
    w.close();
    return;
  }
  let hit = () =>
    route.startsWith("revista?")
      ? d.querySelector('[data-testid*="paginas"]')
      : route.startsWith("historico")
        ? d.body.textContent.includes("Romaneio")
        : route.startsWith("estoque")
          ? d.body.textContent.includes("SKU " + stress.products[0].sku) ||
            /SKU \d+/.test(d.body.textContent)
          : d.body.textContent.length > 90;
  for (let i = 0; i < 400 && !hit(); i++) await wait(5);
  let ok = !!hit(),
    ms = w.performance.now();
  await wait(130);
  if (island) {
    const tabs = [...d.querySelectorAll('[role="tablist"] [role="tab"]')];
    if (!route.startsWith("estoque")) {
      if (tabs.length) throw Error("Unexpected island on " + route);
    } else {
      const selected = () =>
        d.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
      if (tabs.length !== 5 || selected() !== "Estoque")
        throw Error("Tab semantics");
      const renders = w.renders;
      tabs[2].focus();
      await wait(60);
      if (renders !== w.renders) throw Error("Tab focus rendered stock");
      const search = d.querySelector("input");
      search.focus();
      await wait(60);
      if (d.querySelector('[role="tablist"]'))
        throw Error("Island over keyboard");
      search.blur();
      await wait(60);
      if (selected() !== "Estoque") throw Error("Missing island after blur");
      d.querySelectorAll('[role="tab"]')[2].click();
      for (let i = 0; i < 100 && selected() !== "Revistas"; i++) await wait(10);
      if (selected() !== "Revistas") throw Error("Tab navigation");
    }
    console.log("island OK", route);
    w.close();
    return;
  }
  let n = w.renders;
  if (!ok || (/^(estoque|historico)/.test(route) && (!n || !w.toast)))
    throw Error("Missing DOM or probe: " + route);
  if (n) {
    let el = [...d.querySelectorAll("div")].find(
      (e) =>
        w.getComputedStyle(e).overflowY === "auto" ||
        w.getComputedStyle(e).overflowY === "scroll",
    );
    if (el) {
      Object.defineProperty(el, "scrollHeight", { value: 2200000 });
      let old = d.body.textContent,
        t = w.performance.now();
      el.scrollTop = 3300;
      el.dispatchEvent(new w.Event("scroll", { bubbles: true }));
      for (let i = 0; i < 60 && old === d.body.textContent; i++) await wait(3);
      if (old === d.body.textContent) throw Error("No scroll update");
      console.log("scroll", route, Math.round(w.performance.now() - t));
      await wait(200);
      n = w.renders;
    } else throw Error("No scroll container");
  }
  if (n && w.toast) {
    w.toast("TESTE");
    await wait(60);
    if (!d.body.textContent.includes("TESTE")) throw Error("toast");
    w.toast("");
    await wait(60);
  }
  console.log(route, {
    ms: Math.round(ms),
    toastRenders: n ? w.renders - n : undefined,
  });
  w.close();
}
server.listen(0, "127.0.0.1", async () => {
  try {
    if (skeleton) {
      for (const route of [
        "hoje",
        "estoque",
        "produto",
        "entrada",
        "retirar",
        "pedidos",
        "novo-pedido",
        "pedido",
        "historico",
        "movimentacao",
        "revistas",
        "revista",
        "nova-revista",
        "mais",
        "login",
      ])
        await test(route + "?estado=carregando");
    } else
      for (let i = 0; i < Number(process.argv[3] || 4); i++)
        for (let r of [
          "estoque",
          "estoque?carga=grande",
          "historico?carga=grande",
          "revista?id=1001",
          "revista?id=1002",
        ])
          await test(r);
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
  process.exit();
});
