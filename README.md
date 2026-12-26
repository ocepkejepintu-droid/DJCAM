# DJCAM

Live visuals for DJs. It takes the camera, listens to the music, and turns the picture into glass, glow and liquid metal in time with it. Made for breakbeat and drum and bass.

## Run it

You need [Node.js](https://nodejs.org) and Chrome or Edge.

```bash
npm install
```

```bash
npm start
```

Click **Turn on camera and sound**, then drag the window to the projector or TV and press **F**. After the install it needs no internet, and video and sound never leave the computer.

## Getting good sound

1. Best: a cable from the mixer's record or booth output into an audio interface. Pick it under **Listen to**.
2. Works anywhere: the laptop microphone.
3. At home: **A track from this computer** plays one of your files, and **Test beat** needs nothing at all.

The sound panel shows every kick, snare and hi-hat as it is heard. If hits are missing, raise **Sensitivity**. If it reacts to talking, lower it.

## The show

**Direct the show by itself** (A) is on by default. It cuts between the performer, the audience and the clips like a live TV director: the DJ is home base, cutaways are short, some cuts come in a quick burst, and every cut lands on a hit. It slows down in a breakdown, speeds up in a build, and gives the drop to the DJ. Change anything by hand and it leaves your choice alone for about eight seconds.

- **Cameras**: up to four. Mark each one performer or audience.
- **Clips**: eight built-in loops that move with the music. **Add your videos** adds your own; they stay in this browser.
- **Scenes**: ten ways to build the picture, many with the performer cut out of the camera and placed in front of the crowd or a clip.
- **Looks**: what the picture is made of. Glass (ribbed, liquid, frosted), Glow (grainy light), Chrome (liquid metal, pearl, contour) and Film (grain and halation).

| Sound | Picture |
| --- | --- |
| Kick | Swells the glass and the light, and throws the picture a different way in each shot |
| Snare | Sends a ripple through the glass, sometimes rewinds the video |
| Hi-hat | Film grain |
| Bass | Bends and melts |
| Build-up | Faster and faster cuts |
| Drop | Overexposes, then shatters like thick glass, on a new scene |

## Keys

| Key | Does |
| --- | --- |
| 1 to 4 | Show that camera |
| C | Next clip |
| N | Another scene |
| A | Direct the show by itself |
| X | Cut between cameras and clips. Off means only scenes and looks change |
| Q W E R | Glass, Glow, Chrome, Film. Press again for the next version |
| Space, D | Hit, drop |
| Up, down | Intensity |
| M | Mirror echo |
| B | Blackout |
| F | Fullscreen |

## Flashing

**Limit flashing** is on by default. It caps how fast each part of the screen can change brightness, whatever effect is running. It lowers the risk for people with photosensitive epilepsy but is not a medical guarantee.

## Code

- `src/audio/analyzer.ts` finds the hits and the drop. It runs on the audio thread.
- `src/video/reactor.ts` turns hits into movement, and `src/video/shaders.ts` draws it.
- `src/video/scenes.ts` holds the scenes and `src/video/loops.ts` the built-in clips.
- `src/video/director.ts` decides when to cut and to what.
- `src/video/person.worker.ts` finds the person to cut out. The model is Google's MediaPipe Selfie Segmentation, Apache 2.0.

```bash
npm test
```
