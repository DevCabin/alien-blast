# Alien Blast: Quest 3 sideload pilot

## What's ready and what still needs the headset

The preview exposes a web app manifest and launcher icons. It is still the same hosted game, not a second engine or an offline Android port. Ordinary browser tabs still use the existing Start game and Enter VR buttons. The installed Quest app is meant to enter immersive mode on launch; the real device must confirm that.

## Follow the request from the launcher to the game

1. `index.html` links `/manifest.webmanifest`. Vite copies the manifest and PNG files from `public/` to the build without renaming them, so Bubblewrap can fetch them by these stable URLs.
2. The manifest gives the launcher its name, icon, landscape orientation, and `/?quest=1` start page. The two regular PNGs come from the UFO favicon. The separate maskable icon gives the saucer extra space so a rounded or circular launcher mask does not cut it off.
3. `src/quest-launch.js` is a pure check: the launch URL must explicitly opt in, the context must be secure, and the Meta-documented installed-app signal (`getDigitalGoodsService`) must exist. That function is never called, and the game does not use payments.
4. `prepareXR()` in `src/main.js` also checks actual XR support and prepares Babylon's experience and input bindings first. Only then does it call the same `enterVR()` function used by Enter VR. If automatic entry fails, that button is available for manual retry. No controller bindings or game rules changed.
5. The web container loads the game from its bound HTTPS origin. There is no offline cache. Pilot name and checkpoint are browser-local, not account data. Check whether the installed container shares existing saves rather than assuming they carry over. The first automatic entry may show Guest as it does when no name is saved.

## Prepare the wrapper after the browser baseline

- **Keep live and pilot separate.** Before producing an APK, choose a stable HTTPS pilot origin that both the headset and Android's verifier can reach without a sign-in, redirect, or temporary bypass. A protected Vercel preview is useful for review, not the final wrapper origin. Don't weaken protection on the live site's project to test.
- Use [Meta's WebXR PWA documentation](https://developers.meta.com/vr/documentation/web/pwa-webxr/) and [PWA packaging guide](https://developers.meta.com/vr/documentation/web/pwa-packaging/). In a separate working folder, use Meta's Bubblewrap CLI, initialize it from that origin's `/manifest.webmanifest`, and choose **immersive**. Use a test-only Android package identifier, e.g. `com.devcabin.alienblast.preview`. Leave Horizon Billing off. Follow Meta's current Gradle and target SDK instructions before building.
- Use a private signing key for the test package. Keep the keystore and passwords out of GitHub, Vercel, and chat. A replacement APK for this test package must use the same signing certificate to update in place.
- Use the actual signing **certificate fingerprint**, not the private key, in Android Digital Asset Links. Publish the generated file at `/.well-known/assetlinks.json` on the precise pilot origin, pointing to the pilot package. Verify that the URL returns the expected JSON directly over HTTPS, without authentication or redirects, before sideloading. No placeholder fingerprint is published in this branch.
- Build a signed **APK** for private testing. Use [Meta Quest Developer Hub](https://developers.meta.com/vr/documentation/unreal/ts-mqdh-deploy-build/) and add the build to the connected Quest 3 in Device Manager. This is device sideloading, not a Store upload. Developer Mode, a data-capable USB cable, and headset authorization may be required. Launch from the installed app list (Unknown Sources if applicable).

## Two passes on the Quest 3

| Check | Browser baseline | Installed APK |
| --- | --- | --- |
| Start | Open the known-good web game; Enter VR on purpose | Launcher shows the UFO icon; app enters XR without a second tap; if it doesn't, note the screen and try the button |
| Controls | Aim and fire with either trigger; if already unlocked, test A/X for the regular grenade and thumbstick click for the ice upgrade | Repeat both controllers and check no binding was lost in packaging |
| Air report | Confirm pilot name, hits/attempts, incoming count; firing pauses; trigger starts ground wave once | Repeat the same report and transition |
| Play/reset | Play one complete level, then exit and reopen; observe pilot/checkpoint and whether sound resumes | Repeat; make a note if this is a separate local save or shows Guest |
| Comfort | Try seated and standing; stop if uncomfortable | Check startup, readable HUD, smooth tracking, exit and relaunch |

Do not call the package ready until it installs, launches, and survives the full-level test on physical hardware. A desktop build or emulated XR test is not a substitute. No public Store submission is part of this pilot.
