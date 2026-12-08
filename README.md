# Alien Blast

A 25-level browser arcade campaign about imaginary aliens, inspired by the rhythm of two-clay skeet rounds. Built with JavaScript, Babylon.js, WebXR and Vite. Play the [live build](https://alien-blast.vercel.app/) without installing anything.

- **Sky trap:** Aim with the mouse and click to take down pairs of retreating UFOs. Level 1 opens with two easy parallel pairs, then mixes in wide splits and stacked high-low approaches. The leading saucer in those pairs slips away sooner. Hits are worth 100 points; some send a smoking wreck tumbling to the ground.
- **Flyover:** Armored transports are untouchable and pass in tight formations, so the late-game flyover stays brief. Levels 1–2 start at 20 shootable UFOs and 10 transports; each level from 3 onward adds two to both phases.
- **Ground assault:** One trooper per transport, and one more per missed UFO. Regular shots draw a short cyan tracer even on a miss. Three breaches cost the level; surviving the wave clears it. A defeated trooper is worth 50 points. Fast mint scouts take 1 hit, blue guards take 2, red 3, and navy elites take 5 starting at level 11.
- **Armory:** Pick one upgrade after level 3, then every fifth clear while options remain. Unpicked upgrades roll forward. The Ice Grenade and Ice Cloud join after level 5, the laser and bazooka after level 10; the homing missile and shotgun after level 15.
- **Finale:** Clear Level 25’s ground wave to draw out the Rift Behemoth. The giant has 16 health and must go down before it reaches you. The fight uses your remaining ground gear; basic fire can win on its own. This browser remembers your level and upgrades. Refreshing mid-level restarts that level rather than pausing it.

**Desktop aim:** Visible shot effects start at the lower center of the screen and travel toward your aim. In VR, effects still follow the controller.

**Pilot and accuracy:** Optionally enter a display name before starting. It stays on this browser; there are no accounts or cross-device stats. After the flyover, the air-wave report shows the pilot name, air-wave hits and shots, percentage, and incoming troopers. Ground combat waits for Start ground wave on desktop or a trigger press in VR. The end-of-level report shows the same pilot and accuracy for the whole level. Armor hits count, but a blast or beam that hits several targets still counts as one successful shot. Armored flyover inputs don’t count because they don’t fire. Each level and retry starts a fresh counter.

## Upgrades

| Upgrade | Phase | Desktop | Quest controller | Effect |
| --- | --- | --- | --- | --- |
| Grenades | Ground | Right click | A/X | 3 per level; lob toward aim, 2 damage to nearby troopers |
| Machine gun | Sky | Hold left click | Hold trigger | Automatic shots with visible tracers |
| Ice Grenade | Ground | Right click | Thumbstick click | 1 per wave; a lobbed burst slows nearby troopers for 2.2 seconds |
| Ice Cloud | Sky | E | Thumbstick click | 1 per wave; slows both live UFOs in the pair for 1.6 seconds |
| Laser | Sky | Q | B/Y | 1 piercing shot; can hit multiple aligned UFOs |
| Bazooka | Ground | Q | B/Y | 1 shot; 5 damage to a direct target, 3 to nearby troopers |
| Homing missile | Sky | Right click or G | A/X | 1 shot; homes onto the UFO closest to your aim |
| Shotgun | Ground | F | Grip | 1 blast; 5 damage to a direct target, 3 to nearby troopers |

On desktop, right-click in the ground wave uses an Ice Grenade first if charged, then regular grenades. The HUD shows what the next click will throw. The ice upgrades deal no damage and don’t count against accuracy. Basic fire works with a mouse click, screen tap, or a tracked VR trigger. In VR, use A/X to cycle shop choices and B/Y to pick; pull the trigger to begin the next level. Quest controls and comfort still need physical-device testing.

## Run or deploy

Use the Node.js version supported by the locked Vite version. From the project root:

    npm ci
    npm run dev
    npm test
    npm run build

Vercel: Vite preset, build command `npm run build`, output directory `dist`. No environment variables or back end. See [DEVELOPERS.md](DEVELOPERS.md) for a guided tour.

## Soundtrack

“Pixel Ragtime” starts when you play, loops through waves and level clears, and stops on a loss or campaign victory. **Music** and **SFX** can be switched independently in the top bar; the settings stay in this browser.
