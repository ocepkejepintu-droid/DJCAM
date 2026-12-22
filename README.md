# DJCAM

Live visuals for DJs. It takes the camera, listens to the music, and tears the picture apart in time with it. Made for breakbeat and drum and bass.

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

## What moves what

| Sound | Picture |
| --- | --- |
| Kick | Punches towards you, breaks new blocks |
| Snare | Slices sideways, splits the colours |
| Hi-hat | Fine flicker |
| Bass | Bends and melts |
| Build-up | Breaks up step by step |
| Drop | Shatters completely |

## Keys

| Key | Does |
| --- | --- |
| 1 to 4 | Show that camera |
| X | Switch cameras by itself |
| Q W E R | Digital, Analog, Data, Mono. Press again for the next version |
| A | Change looks by itself |
| Space, D | Hit, drop |
| Up, down | Intensity |
| M | Mirror tunnel |
| B | Blackout |
| F | Fullscreen |

## Flashing

**Limit flashing** is on by default. It caps how fast each part of the screen can change brightness, whatever effect is running. It lowers the risk for people with photosensitive epilepsy but is not a medical guarantee.

## Code

- `src/audio/analyzer.ts` finds the hits and the drop. It runs on the audio thread.
- `src/video/reactor.ts` turns hits into movement, and `src/video/shaders.ts` draws it.
- `src/video/director.ts` picks looks and cameras when they change by themselves.

```bash
npm test
```
