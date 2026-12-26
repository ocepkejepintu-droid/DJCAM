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

Click **Turn on camera and sound**, then send the picture to the [second screen](#second-screen). After the install it needs no internet, and video and sound never leave the computer.

## Second screen

The audience sees only the picture. The controls stay on the laptop, and you can cover them with your DJ software.

1. Plug in the projector, TV or LED processor. Set the computer to **Extend**, not Duplicate: Windows key + P on Windows, Displays in System Settings on a Mac.
2. Press **Send to second screen** (O) and allow the browser to see your screens.
3. Click once more to fill the screen. Browsers require that second click.

**Open in a window** gives a plain window named "DJCAM output" to capture in OBS.

### LED walls

Choose **LED wall** and ask the LED operator two things:

1. **How many pixels is the wall?** Type the width and height. If nobody knows, **Work it out from metres** does it from the size and panel type.
2. **Does the processor take the pixels as they are, or scale the full screen?** If it takes them as they are, also ask where the wall starts. That is usually left 0, top 0.

Then press **Test picture**. The setup is right when the thin red line shows on all four sides and the circle is round. LED is much brighter than a projector, so turn **Brightness** down if the DJ or the crowd is squinting.

## Getting good sound

1. Best at a gig: a cable from the mixer's record or booth output into an audio interface. Pick it under **Listen to**.
2. Music playing on the same computer, such as SoundCloud: press **Sound from a tab**, choose the tab, and leave its audio switch on. For DJ software, share the entire screen with its system audio; on a Mac that needs a recent Chrome and macOS 14.2 or later. Chrome and Edge only.
3. Works anywhere: the laptop microphone. It hears the room, so not headphones.
4. At home: **Play a track** plays one of your files, and **Test beat** needs nothing at all.

Safari works with the microphone, a cable and your own tracks. It cannot pass on the sound of another tab.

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
| O | Send to second screen |
| F | Fullscreen on this screen |

## Flashing

**Limit flashing** is on by default. It caps how fast each part of the screen can change brightness, whatever effect is running. It lowers the risk for people with photosensitive epilepsy but is not a medical guarantee.

## Code

- `src/audio/analyzer.ts` finds the hits and the drop. It runs on the audio thread.
- `src/video/reactor.ts` turns hits into movement, and `src/video/shaders.ts` draws it.
- `src/video/scenes.ts` holds the scenes and `src/video/loops.ts` the built-in clips.
- `src/output.ts` runs the second screen and the LED sizes.
- `src/video/director.ts` decides when to cut and to what.
- `src/video/person.worker.ts` finds the person to cut out. The model is Google's MediaPipe Selfie Segmentation, Apache 2.0.

```bash
npm test
```
