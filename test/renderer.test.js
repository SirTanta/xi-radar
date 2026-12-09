"use strict";
// Loads the map window's renderer.js with a fake DOM (no Electron) and drives the mouse.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"),
  path = require("path"),
  vm = require("vm");

const src = path.join(__dirname, "..", "src");

function loadMapWindow() {
  const sent = [],
    ipc = {},
    win = {},
    cv = {};
  const anything = () =>
    new Proxy(function () {}, {
      get: (t, k) =>
        k === Symbol.toPrimitive ? () => 0 : k === "width" ? 0 : anything(),
      apply: () => anything(),
      set: () => true,
    });
  const on = (map) => (type, fn) => {
    (map[type] = map[type] || []).push(fn);
  };
  const canvas = {
    style: {},
    getContext: () => anything(),
    addEventListener: on(cv),
  };
  const el = () => ({
    style: {},
    dataset: {},
    classList: { add() {}, toggle() {} },
    addEventListener() {},
    appendChild() {},
    contains: () => false,
    querySelector: () => null,
  });
  const sandbox = {
    console,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    performance,
    Math,
    Date,
    location: { search: "?mode=big" },
    window: {
      innerWidth: 520,
      innerHeight: 584,
      devicePixelRatio: 1,
      addEventListener: on(win),
    },
    document: {
      body: el(),
      getElementById: (id) => (id === "c" ? canvas : el()),
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: el,
      addEventListener() {},
    },
    requestAnimationFrame: () => 0,
    Image: function () {
      return {};
    },
    Audio: function () {
      return anything();
    },
    AudioContext: function () {
      return anything();
    },
    require: (m) =>
      m === "electron"
        ? {
            ipcRenderer: {
              on: (c, fn) => {
                ipc[c] = fn;
              },
              send: (c, d) => sent.push([c, d]),
              invoke: async () => null,
            },
          }
        : m.startsWith("./")
          ? require(path.join(src, m))
          : require(m),
  };
  vm.createContext(sandbox);
  vm.runInContext(
    fs.readFileSync(path.join(src, "renderer.js"), "utf8"),
    sandbox,
  );
  const mapdefs = JSON.parse(
    fs.readFileSync(path.join(src, "mapdefs.json"), "utf8"),
  );
  ipc.init(null, {
    cfg: {
      bigZoom: 1,
      bigView: {},
      mapSet: {},
      filters: {},
      alerts: {},
      rangesOn: [],
      hunt: [],
      tod: {},
      maps: "",
      autoRecentre: true,
    },
    mapdefs,
  });
  ipc.feed(null, {
    zone: 100,
    me: { i: 1, n: "T", x: 0, y: 0, z: 0, yaw: 0, hp: 100 },
    e: [],
  });
  const fire = (map, type, e) =>
    (map[type] || []).forEach((fn) =>
      fn(
        Object.assign(
          {
            button: 0,
            buttons: 1,
            clientX: 300,
            clientY: 300,
            screenX: 300,
            screenY: 300,
            target: canvas,
            preventDefault() {},
          },
          e,
        ),
      ),
    );
  return {
    sandbox,
    sent,
    win: (t, e) => fire(win, t, e),
    canvas: (t, e) => fire(cv, t, e),
    draw: () => vm.runInContext("draw()", sandbox),
    get: (x) => vm.runInContext(x, sandbox),
  };
}

test("map window keeps drawing after a wheel zoom", () => {
  const w = loadMapWindow();
  w.draw();
  assert.ok(w.get("view.found"), "zone 100 has a map");
  w.win("mousemove", { buttons: 0 });
  w.win("wheel", { deltaY: -100 });
  w.draw();
  assert.ok(w.get("cfg.bigZoom") > 1);
});

test("map window keeps drawing while the map is dragged", () => {
  const w = loadMapWindow();
  w.draw();
  w.win("wheel", { deltaY: -100 });
  w.win("wheel", { deltaY: -100 });
  w.canvas("mousedown", {});
  w.win("mousemove", { clientX: 260, clientY: 270 });
  const before = w.get("view.cu");
  w.draw();
  w.win("mousemove", { clientX: 240, clientY: 270 });
  w.draw();
  assert.notStrictEqual(w.get("view.cu"), before);
  w.win("mouseup", {});
});
