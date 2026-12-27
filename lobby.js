// Lobby and round rules of the multiplayer game. It runs in the host's browser
// (admin.html); index.html only uses the shared peerId().
"use strict";

(function (exports) {
  const SETTING_NAMES = ["count", "temperature", "radius", "gate", "speed", "duration"];
  const COUNTDOWN = 3;       // seconds between pressing start and the gate going live
  const GRACE = 5;           // extra seconds to wait for slow devices to finish
  const TIMEOUT = 5;         // a player silent for this long counts as disconnected
  const MAX_PLAYERS = 200;

  // PeerJS ids are global, so the short game code gets a project prefix.
  const peerId = (code) => `thkirchner-deltat-${code}`;

  const isNumber = (value) => Number.isFinite(value) && Math.abs(value) < 1e9;

  class Lobby {
    constructor(clock = () => performance.now() / 1000) {
      this.clock = clock;
      this.id = Math.random().toString(36).slice(2);   // tells reloaded hosts apart
      this.players = new Map();     // secret token -> player
      this.phase = "lobby";         // "lobby" | "running" | "results"
      this.round = 0;
      this.settings = null;
      this.startsAt = this.deadline = 0;
    }

    // Also used to reconnect: the same token gets the same player back.
    join(token, name) {
      let player = this.players.get(token);
      if (!player) {
        name = String(name).split(/\s+/).filter(Boolean).join(" ").slice(0, 20);
        if (typeof token !== "string" || !token || !name ||
            this.players.size >= MAX_PLAYERS) return null;
        const number = this.players.size + 1;
        player = {
          number, name, round: 0,
          hue: Math.round(number * 137.508) % 360,   // golden angle: distinct colours
          particles: [], delta: 0, gate: false, started: false, done: false,
        };
        this.players.set(token, player);
      }
      player.seen = this.clock();
      return player;
    }

    seen(token) {
      const player = this.players.get(token);
      if (player) player.seen = this.clock();
    }

    leave(token) {
      const player = this.players.get(token);
      if (player) player.seen = -Infinity;
    }

    connected(player) {
      return this.clock() - player.seen < TIMEOUT;
    }

    start(settings) {
      if (!settings || !SETTING_NAMES.every((key) =>
        isNumber(settings[key]) && settings[key] > 0 && settings[key] <= 1000)) return false;
      this.tick();
      const ready = [...this.players.values()].filter((p) => this.connected(p));
      if (this.phase === "running" || !ready.length) return false;
      this.round++;
      this.phase = "running";
      this.settings = Object.fromEntries(SETTING_NAMES.map((key) => [key, settings[key]]));
      this.startsAt = this.clock() + COUNTDOWN;
      this.deadline = this.startsAt + settings.duration + GRACE;
      for (const player of ready) {
        Object.assign(player, {
          round: this.round,
          particles: [], delta: 0, gate: false, started: false, done: false,
        });
      }
      return true;
    }

    end() {
      if (this.phase === "running") this.phase = "results";
    }

    reset() {
      if (this.phase === "results") this.phase = "lobby";
    }

    // A game snapshot from a player's browser; the data is not trusted.
    update(token, data) {
      this.tick();
      const player = this.players.get(token);
      // A final score may arrive just after the round was closed.
      if (!player || this.phase === "lobby" || player.done ||
          player.round !== this.round || data.round !== this.round) return false;
      const { particles } = data;
      if (!isNumber(data.delta) || !Array.isArray(particles) ||
          particles.length > 1000 || particles.length % 2 ||
          !particles.every(isNumber)) return false;
      Object.assign(player, {
        particles, delta: data.delta, gate: Boolean(data.gate),
        done: Boolean(data.done), started: true,
      });
      this.tick();
      return true;
    }

    tick() {
      if (this.phase !== "running") return;
      const waiting = [...this.players.values()].some(
        (p) => p.round === this.round && !p.done && this.connected(p));
      if (!waiting || this.clock() >= this.deadline) this.phase = "results";
    }

    // Players shown on the leaderboard, best first.
    ranking() {
      const all = [...this.players.values()];
      if (this.phase === "lobby") return all.filter((p) => this.connected(p));
      return all.filter((p) => p.round === this.round).sort((a, b) => b.delta - a.delta);
    }

    playerView(token) {
      this.tick();
      const player = this.players.get(token);
      const ranking = this.ranking();
      const view = {
        game: this.id,
        phase: this.phase,
        round: this.round,
        settings: this.settings,
        name: player.name,
        hue: player.hue,
        // False after a page reload mid-round: no second attempt.
        canPlay: this.phase === "running" && player.round === this.round && !player.started,
      };
      if (this.phase === "lobby") {
        view.players = ranking.length;
      } else if (this.phase === "results" && ranking.includes(player)) {
        view.rank = 1 + ranking.filter((p) => p.delta > player.delta).length;
        view.players = ranking.length;
      }
      return view;
    }

    adminView() {
      this.tick();
      const now = this.clock();
      const running = this.phase === "running";
      return {
        phase: this.phase,
        round: this.round,
        settings: this.settings,
        startsIn: running ? Math.max(this.startsAt - now, 0) : 0,
        timeLeft: running ? Math.ceil(Math.max(0, Math.min(
          this.deadline - GRACE - now, this.settings.duration))) : 0,
        players: this.ranking().map((p) => ({
          id: p.number, name: p.name, hue: p.hue,
          connected: this.connected(p), delta: p.delta,
          gate: p.gate && running && !p.done, done: p.done,
          particles: this.phase === "lobby" ? [] : p.particles,
        })),
      };
    }
  }

  Object.assign(exports, { Lobby, peerId, COUNTDOWN, GRACE, TIMEOUT });
})(typeof module === "undefined" ? window : module.exports);
