# Alien Blast

A browser arcade game about imaginary aliens, inspired by the rhythm of two-clay skeet rounds. Built with JavaScript, Babylon.js and Vite. Nothing to install to play a hosted build.

- **Sky trap:** Ten pairs. Aim with the mouse and click (or tap) before the retreating UFOs get out of range. A sky hit is 100 points. Some hits leave a smoking wreck that tumbles to the ground without changing your timing or score.
- **Flyover:** Ten amber transports pass over. Their ships cannot be damaged, and they do not count as misses.
- **Ground assault:** Ten convoy troopers plus one for every missed UFO. Stop them before they reach the defense pad. Mint scouts take one hit, blue guards take two, and red heavies take three. A defeated trooper is worth 50 points. Lose if three enemies get through; otherwise survive until the wave is resolved.
- **Quest 3 (experimental):** Open the hosted HTTPS URL in Meta's browser. Use **Enter VR** when the browser exposes WebXR. Stand or sit facing the range, aim with either tracked controller, and pull the trigger. No forced player movement. Physical headset testing is still needed.

## Run or deploy

Use Node.js compatible with the locked Vite version. From the project root:

    npm ci
    npm run dev
    npm test
    npm run build

Vercel settings: Vite, build command `npm run build`, output directory `dist`. No environment variables, accounts, API or data storage in the game. See [DEVELOPERS.md](DEVELOPERS.md) for a guided tour.
