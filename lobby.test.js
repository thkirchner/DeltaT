"use strict";

const assert = require("node:assert");
const { test } = require("node:test");
const { Lobby, COUNTDOWN, GRACE, TIMEOUT } = require("./lobby.js");

const SETTINGS = { count: 100, temperature: 15, radius: 8, gate: 30, speed: 1, duration: 10 };
const snapshot = (round, delta, done = false) =>
  ({ round, delta, done, gate: false, particles: [1, 2] });

function setup(...tokens) {
  const clock = { now: 0 };
  const lobby = new Lobby(() => clock.now);
  for (const token of tokens) lobby.join(token, token);
  return { clock, lobby };
}

test("rejoining with the same token keeps one player", () => {
  const { lobby } = setup("a");
  assert.strictEqual(lobby.join("a", "other").name, "a");
  assert.strictEqual(lobby.players.size, 1);
  assert.strictEqual(lobby.join("b", "   "), null);
});

test("a round ranks players and ends once all are done", () => {
  const { lobby } = setup("a", "b");
  assert.ok(lobby.start(SETTINGS));
  assert.ok(lobby.update("a", snapshot(1, -1, true)));
  assert.strictEqual(lobby.phase, "running");
  assert.ok(lobby.update("b", snapshot(1, 2, true)));
  assert.strictEqual(lobby.phase, "results");
  assert.strictEqual(lobby.playerView("a").rank, 2);
  assert.ok(!lobby.update("a", snapshot(1, 99, true)), "a final score is final");
});

test("late joiners and reloaded players cannot play the running round", () => {
  const { lobby } = setup("a");
  lobby.start(SETTINGS);
  assert.ok(lobby.playerView("a").canPlay);
  lobby.update("a", snapshot(1, 0));
  lobby.join("a", "a");
  assert.ok(!lobby.playerView("a").canPlay);
  lobby.join("late", "late");
  assert.ok(!lobby.playerView("late").canPlay);
  assert.ok(!lobby.update("late", snapshot(1, 0)));
});

test("silent players are not waited for, and the deadline ends the round", () => {
  const { clock, lobby } = setup("a", "b");
  lobby.start(SETTINGS);
  clock.now = TIMEOUT + 1;
  lobby.update("a", snapshot(1, 1, true));
  assert.strictEqual(lobby.phase, "results");

  lobby.join("a", "a");
  lobby.start(SETTINGS);
  clock.now += COUNTDOWN + SETTINGS.duration + GRACE;
  lobby.seen("a");
  lobby.tick();
  assert.strictEqual(lobby.phase, "results");
});

test("rejects malformed data from players and hosts without players", () => {
  const { lobby } = setup();
  assert.ok(!lobby.start(SETTINGS));
  lobby.join("a", "a");
  assert.ok(!lobby.start({ ...SETTINGS, duration: "10" }));
  lobby.start(SETTINGS);
  for (const bad of [{ delta: NaN }, { particles: "x" }, { particles: [1] },
    { particles: [null, 1] }, { round: 7 }]) {
    assert.ok(!lobby.update("a", { ...snapshot(1, 0), ...bad }), JSON.stringify(bad));
  }
});
