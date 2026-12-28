# ΔT - Maxwell's demons

A multiplayer classroom game: everybody plays Maxwell's demon at the same time,
and all the gases are shown superimposed on a main screen.

**Play:** <https://thkirchner.github.io/DeltaT/>
**Host a game:** <https://thkirchner.github.io/DeltaT/admin.html>

## Running a session

1. Open the *host* page on the projected computer. It shows a game code and a
   join link.
2. Students open the link (or the *play* page and type the code), enter a name
   and wait in the lobby.
3. Choose the settings and press **Start round**. After a 3 s countdown,
   everybody plays at once: hold the screen to open the gate, release to close it.
4. The host page overlays all games, one colour per player, with a live
   leaderboard. Point at a name to single that player out.

The score is 100 points per kelvin of ΔT = T(top) − T(bottom), negative if the
top ends up colder.

**Play alone:** <https://thkirchner.github.io/DeltaT/?solo> (no host or internet
connection needed; you pick the settings yourself).

## Physics

- The gas is a 2D ideal gas of equal-mass hard discs with perfectly elastic
  collisions. Units are chosen so that the particle mass m = 1 and the
  Boltzmann constant k<sub>B</sub> = 1. Temperatures (shown as "K") are therefore
  just energies, not real kelvin.
- Each chamber's temperature comes from its mean kinetic energy per particle,
  ⟨½mv²⟩ = k<sub>B</sub>T (two degrees of freedom), so T = ⟨v²⟩ / 2.
- **S − S₀** in the header is the entropy change since the round started
  (S₀ is the initial entropy), in units of k<sub>B</sub>. Per chamber with N particles, area A and temperature T,
  S = N [ ln(A/N) + ln T + 2 ] (2D Sackur–Tetrode, additive constant dropped);
  the total is the sum over both chambers.
- Both chambers start at the same temperature, which is the maximum-entropy
  state, so S − S₀ ≤ 0 unless particle counts change. For equal counts and small
  ΔT, S − S₀ ≈ −N·ΔT² / (4T̄²): every kelvin of score is paid for by lowering the
  gas's entropy. The second law is not violated, as the demon (you) is the one
  acquiring and erasing the information.

## Things to know

- There is no game server. The host tab *is* the server: keep it open and
  visible. Reloading it empties the lobby and the scores.
- Browsers connect to each other with WebRTC, using the free public
  [PeerJS](https://peerjs.com/) service to find each other (and to relay traffic
  when a direct connection is impossible). Both it and the library, loaded from
  jsDelivr, need internet access.
- Some school or university networks block such connections. **Try it in the
  room before class**; mobile data is a fallback.
- Traffic between browsers is encrypted, but the PeerJS and jsDelivr servers
  see connection details such as IP addresses. The game stores nothing on any
  server, and nicknames are enough.
- Scores are reported by the players' browsers and are not cheat-proof.

## Development

Static files, no build step. GitHub Pages publishes the `main` branch.

| File         | Purpose                                         |
| ------------ | ----------------------------------------------- |
| `index.html` | player page and the game's physics              |
| `player.js`  | joining, round control and connection to host   |
| `admin.html` | host page: connections, overlay and leaderboard |
| `lobby.js`   | lobby and round rules                           |

```sh
node --test                  # tests of the lobby rules
python -m http.server 8000   # then open http://localhost:8000/admin.html
```
