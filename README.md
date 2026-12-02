<div align="center">

<img src="icon-192.png" width="120" alt="BomberKid icon">

# 💣 BomberKid

**Blast. Dodge. Win.**
A modern, bomb-blasting arcade game for phones and desktops.

![Genre](https://img.shields.io/badge/genre-arcade-ff5d73)
![Modes](https://img.shields.io/badge/modes-adventure%20%7C%20battle%20%7C%202P-3b82f6)
![Platform](https://img.shields.io/badge/platform-WebOS%20%26%20browser-22d3ee)
![PWA](https://img.shields.io/badge/PWA-offline%20ready-4ade80)
![Dependencies](https://img.shields.io/badge/dependencies-none-lightgrey)
![License](https://img.shields.io/badge/license-MIT-yellow)

</div>

---

## 🎮 Game modes

| Mode | What you do |
|------|-------------|
| 🗺️ **Adventure** | Blow up crates, defeat every monster, then dash through the exit. Endless levels with new monsters. |
| ⚔️ **Battle** | Fight 1–3 computer rivals. Dodge blasts, grab power-ups, be the last kid standing. |
| 👥 **Two Players** | Face a friend on one device, with optional computer rivals. |

Three difficulty levels (**Easy**, **Medium**, **Hard**) change monster speed, lives and how clever the computer rivals are.

## ✨ Features

- 🎨 Light, dark or system mode, plus 3 colour themes: **Arena**, **Candy**, **Jungle**
- 🔊 Synthesised sound effects and background music, with volume controls and vibration
- 💾 Autosave, so **Continue** picks up where you left off
- 📊 Statistics, settings and progress remembered on your device
- 📱 Phone-first touch controls: on-screen pad, or swipe anywhere on the board to move
- ⌨️ Keyboard and gamepad support on desktop
- 📦 Installable and fully playable offline

## 🕹️ Controls

| | Move | Bomb |
|---|---|---|
| Touch | On-screen pad, or drag anywhere on the board | Bomb button (or tap the board in Swipe mode) |
| Keyboard | Arrows or W A S D | Space |
| Two Players | P1: W A S D · P2: Arrows | P1: Space · P2: Enter |
| Gamepad | D-pad or stick | A button |

Pause with **Esc**, **P** or the pause button.

## 🎁 Power-ups

| | Power-up | Effect |
|---|---|---|
| 💣 | Extra Bomb | Place one more bomb at a time |
| 🔥 | Flame | Blasts reach one tile further |
| ⚡ | Speed | Run faster |
| 🛡️ | Shield | Survive one hit |

## 📁 Project structure

```
index.html        game page
manifest.json     app manifest
sw.js             offline cache
icon-192.png
icon-512.png
css/style.css     styles and themes
js/storage.js     settings, stats, autosave
js/engine.js      game rules
js/ai.js          computer players
js/sound.js       sound effects and music
js/render.js      canvas drawing
js/game.js        game loop and input
js/ui.js          menus and screens
js/main.js        start-up
```

## 📜 License

Released under the [MIT License](LICENSE).
