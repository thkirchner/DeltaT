// Multiplayer layer on top of the game script in index.html, whose globals it
// uses (form, settings, particles, phase, pointers, gateOpen, start, finish,
// measure). It talks directly to the host's browser (admin.html) over WebRTC.
"use strict";

(() => {
  const SEND_INTERVAL_MS = 100;
  const PING_INTERVAL_MS = 1000;
  const SILENCE_MS = 6000;        // reconnect if the host says nothing this long
  const MAX_BUFFERED = 64 * 1024; // drop snapshots rather than queue them up

  form.hidden = true;
  $("again").hidden = true;
  $("setup").insertAdjacentHTML("beforeend", `
    <form class="panel" id="join">
      <h1>ΔT - Maxwell's demons</h1>
      <p><b>Hold the screen to open the gate.</b> Send fast (red) particles up
        and slow (blue) ones down to make the <span class="hot">top hot</span>
        and the <span class="cold">bottom cold</span>.</p>
      <label>Your name
        <input name="name" maxlength="20" required autocomplete="nickname"
          style="width:100%;padding:10px;font-size:1.1rem"></label>
      <label>Game code
        <input name="room" maxlength="5" required autocomplete="off"
          autocapitalize="characters" spellcheck="false"
          style="width:100%;padding:10px;font-size:1.1rem;text-transform:uppercase"></label>
      <button type="submit">Join the lobby</button>
      <p id="status" role="status"></p>
      <p class="solo"><a href="?solo">Play alone instead</a></p>
    </form>`);
  const join = $("join");
  const status = $("status");
  const standing = document.createElement("p");
  $("result").querySelector(".panel").append(standing);

  // The token is this tab's identity, so that a reload keeps name and score.
  const token = sessionStorage.getItem("demonToken") ||
    Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join("");
  sessionStorage.setItem("demonToken", token);

  let name = "", room = "";
  let peer = null, connection = null;
  let joined = false;     // the host has answered at least once
  let heard = 0, tried = 0, pinged = 0;
  let round = 0;          // round being played (or last played) in this tab
  let game = "";          // identifies the host screen the round belongs to
  let countdown = null;
  let finalSent = true;

  function showForm(visible, message) {
    for (const element of join.querySelectorAll("label, button, .solo")) {
      element.hidden = !visible;
    }
    status.textContent = message;
  }

  const showWaiting = (message) => showForm(false, message);

  function showSetup() {
    phase = "setup";
    pointers.clear();
    gateOpen = false;
    document.body.classList.remove("playing");
    $("result").hidden = true;
    $("setup").hidden = false;
  }

  function stopCountdown() {
    clearInterval(countdown);
    countdown = null;
  }

  function startRound(state) {
    stopCountdown();
    showSetup();
    round = state.round;
    finalSent = true;
    for (const [key, value] of Object.entries(state.settings)) {
      form.elements[key].value = value;
    }
    let seconds = 3;
    const tick = () => {
      if (seconds > 0) {
        showWaiting(`Get ready, ${state.name}… ${seconds--}`);
        return;
      }
      stopCountdown();
      document.activeElement.blur();
      finalSent = false;
      start();
    };
    tick();
    countdown = setInterval(tick, 1000);
  }

  function send() {
    if (!connection || !connection.open) return;
    const now = performance.now();
    const playing = phase === "running";
    if (!finalSent && (playing || phase === "done") &&
        connection.dataChannel.bufferedAmount <= MAX_BUFFERED) {
      // The final score (done) is repeated until the host acknowledges it.
      connection.send({
        type: "state",
        round,
        done: !playing,
        gate: gateOpen,
        delta: measure().delta,
        particles: particles.flatMap((p) => [Math.round(p.x), Math.round(p.y)]),
      });
      pinged = now;
    } else if (now - pinged >= PING_INTERVAL_MS) {
      connection.send({ type: "ping" });
      pinged = now;
    }
  }

  const originalFinish = finish;
  finish = () => {
    originalFinish();
    standing.textContent = "Waiting for the others to finish…";
    send();
  };

  function onState(state) {
    // A reloaded host screen counts its rounds from the start again.
    if (state.game !== game) {
      game = state.game;
      round = 0;
    }
    $("join").querySelector("h1").style.color = `hsl(${state.hue} 90% 65%)`;
    if (state.phase === "running") {
      if (state.round === round) return;          // reconnected mid-round
      if (state.canPlay) {
        startRound(state);
      } else {
        stopCountdown();
        showSetup();
        showWaiting("A round is running. You will play in the next one.");
      }
    } else if (state.phase === "results" && state.round === round) {
      if (countdown) {
        stopCountdown();
        showWaiting("The round was ended. Waiting for the next one…");
      } else if (phase === "running") {
        finish();                                 // ended early, or we lag behind
      }
      if (state.rank) {
        standing.textContent = `Rank ${state.rank} of ${state.players}. ` +
          "Waiting for the next round…";
      }
    } else {
      stopCountdown();
      showSetup();
      showWaiting(state.phase === "lobby"
        ? `${state.name}, you're in! ${state.players} in the lobby. ` +
          "Waiting for the start…"
        : `${state.name}, you're in! Waiting for the next round…`);
    }
  }

  function onMessage(message) {
    heard = performance.now();
    if (message.type === "view") {
      joined = true;
      onState(message);
    } else if (message.type === "ack" && message.round === round) {
      finalSent = true;
    } else if (message.type === "full") {
      room = "";
      disconnect();
      showForm(true, "The lobby is full.");
    }
  }

  function disconnect() {
    const old = peer;
    peer = connection = null;
    if (old) old.destroy();
  }

  function connect() {
    disconnect();
    tried = performance.now();
    heard = 0;
    const attempt = peer = new Peer();
    attempt.on("open", () => {
      if (peer !== attempt) return;
      const channel = attempt.connect(peerId(room), { serialization: "json", reliable: true });
      connection = channel;
      channel.on("open", () => channel.send({ type: "join", token, name }));
      channel.on("data", (message) => {
        if (connection === channel) onMessage(message);
      });
      channel.on("close", () => {
        if (connection !== channel) return;
        // Try again in two seconds.
        heard = 0;
        tried = performance.now() - SILENCE_MS + 2000;
      });
    });
    attempt.on("error", (error) => {
      if (peer !== attempt) return;
      if (error.type === "peer-unavailable" && !joined) {
        const code = room;
        room = "";
        disconnect();
        showForm(true, `No game with code ${code}. Check the code on the main screen.`);
      } else if (!joined) {
        status.textContent = "Cannot connect yet, retrying…";
      }
    });
  }

  join.addEventListener("submit", (event) => {
    event.preventDefault();
    name = join.elements.name.value.trim();
    room = join.elements.room.value.trim().toUpperCase();
    if (!name || !room) return;
    sessionStorage.setItem("demonName", name);
    sessionStorage.setItem("demonRoom", room);
    joined = false;
    round = 0;
    showWaiting("Connecting…");
    connect();
  });

  setInterval(send, SEND_INTERVAL_MS);
  setInterval(() => {
    if (room && performance.now() - Math.max(heard, tried) > SILENCE_MS) connect();
  }, 1000);
  // Tells the host right away that this player has gone.
  addEventListener("pagehide", disconnect);

  const invited = (new URLSearchParams(location.search).get("room") || "").toUpperCase();
  const previous = sessionStorage.getItem("demonRoom") || "";
  join.elements.room.value = invited || previous;
  join.elements.name.value = sessionStorage.getItem("demonName") || "";
  if (typeof Peer === "undefined") {
    showWaiting("Could not load the connection library. Check the internet " +
      "connection and reload the page.");
  } else if (join.elements.name.value && previous && (!invited || invited === previous)) {
    join.requestSubmit();     // back after a reload
  }
})();
