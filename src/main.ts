import '@fontsource-variable/archivo/wdth.css'
import './style.css'
import type { AudioFrame, Section } from './audio/analyzer'
import { CAN_SHARE_SOUND, SoundInput } from './audio/input'
import { Hearing } from './hearing'
import { Output, OUTPUT_DEFAULTS, PANELS, problemWith, renderSize, shapeOf, testPicture, wallPixels } from './output'
import { Cameras, MAX_CAMERAS, type Role } from './video/cameras'
import { Clips, type Clip, type Picture } from './video/clips'
import { Director, type Feed } from './video/director'
import { Reactor } from './video/reactor'
import { PersonFinder } from './video/person'
import { LOOKS, Renderer, type Backdrop, type Color } from './video/renderer'
import { SCENES } from './video/scenes'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

const settings = {
  version: 2, scene: 1, look: 1, variants: [0, 0, 0, 0], auto: true, autoColor: true, autoCut: true, tunnel: false, safe: true,
  intensity: 0.65, sensitivity: 0.5, quality: 720, accent: '#ff6a2b',
  cameras: [] as ReturnType<Cameras['save']>, micId: '', output: { ...OUTPUT_DEFAULTS },
}
try {
  const saved = JSON.parse(localStorage.getItem('djcam') ?? '{}')
  // Settings from the first design: keep the gear, start with the new picture.
  if (saved.version !== settings.version) for (const k of ['version', 'scene', 'look', 'variants', 'tunnel', 'accent']) delete saved[k]
  Object.assign(settings, saved, { output: { ...OUTPUT_DEFAULTS, ...saved.output } })
} catch { /* damaged settings: start fresh */ }
const save = () => localStorage.setItem('djcam', JSON.stringify(settings))

const stage = $('stage')
const reactor = new Reactor()
const director = new Director()
const cameras = new Cameras()
const finder = new PersonFinder()
const clips = new Clips()
/** The clip on the big screen, or null while a camera is. */
let clipOnAir: Clip | null = null
const hearing = new Hearing($<HTMLCanvasElement>('hearing'))
let latest: AudioFrame | null = null
let heardAt = 0
let running = false
/** What was being listened to, so a lost input can be explained. */
let lastSource = ''
let blackout = false

const sound = new SoundInput((f) => {
  latest = f
  heardAt = performance.now()
  reactor.hear(f, settings)
  hearing.hear(f, heardAt / 1000)
})
sound.setSensitivity(settings.sensitivity)
sound.onLost = () => {
  soundError = lastSource === 'computer' ? 'Sharing the sound was stopped. Press Sound from a tab to start again.'
    : 'The sound input was unplugged. Plug it back in, then choose it again.'
  void fillSources()
}

let renderer: Renderer | null = null
try {
  renderer = new Renderer(1280, 720)
  stage.append(renderer.canvas)
} catch (e) {
  console.error(e)
  $('welcome-note').textContent = (e as Error).message
}

function say(text: string) {
  $('message').textContent = text
}

// --- Cameras ---------------------------------------------------------------

function switchTo(index: number, byHand = true) {
  if (cameras.list[index]?.state !== 'live') return
  if (clipOnAir) {
    clipOnAir = null
    renderer?.startCut()
    drawClips()
    if (!cameras.select(index)) cameras.onChange()
  } else if (!cameras.select(index)) return
  if (byHand) director.touched()
}

function showClip(clip: Clip, byHand = true) {
  if (clip === clipOnAir) return
  clipOnAir = clip
  renderer?.startCut()
  if (byHand) director.touched()
  drawClips()
  void drawCameras()
}

function drawClips() {
  $('clips').replaceChildren(...clips.list.map((c) => {
    const item = document.createElement('div')
    item.className = 'clip'
    const show = document.createElement('button')
    show.textContent = c.name
    show.title = c.name
    show.setAttribute('aria-pressed', String(c === clipOnAir))
    show.onclick = () => showClip(c)
    item.append(show)
    if (c.loop === null) {
      const remove = document.createElement('button')
      remove.className = 'icon'
      remove.textContent = '✕'
      remove.setAttribute('aria-label', `Remove ${c.name}`)
      remove.onclick = () => {
        if (clipOnAir === c) { clipOnAir = null; renderer?.startCut() }
        if (c.picture) renderer?.forget(c.picture)
        void clips.remove(c)
      }
      item.append(remove)
    }
    return item
  }))
}
clips.onChange = drawClips
$('add-clip').onclick = () => $('clip-files').click()
$<HTMLInputElement>('clip-files').onchange = async (e) => {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  say('')
  for (const f of files) {
    const problem = await clips.add(f)
    if (problem) say(problem)
  }
}

let shownCamera = cameras.current
cameras.onChange = () => {
  // An unplugged camera changes the picture without anyone pressing a key.
  if (shownCamera !== cameras.current && !clipOnAir) renderer?.startCut()
  if (shownCamera && !cameras.list.includes(shownCamera)) renderer?.forget(shownCamera)
  shownCamera = cameras.current
  if (running) { settings.cameras = cameras.save(); save() }
  if (cameras.lastError) say(cameras.lastError)
  void drawCameras()
}

let cameraDraw = 0
async function drawCameras() {
  const mine = ++cameraDraw
  const devices = running ? await cameras.devices() : []
  if (mine !== cameraDraw) return
  const cards = cameras.list.map((c, i) => {
    const card = document.createElement('div')
    card.className = 'camera' + (i === cameras.active && c.state === 'live' && !clipOnAir ? ' on' : '')
    const shot = document.createElement('button')
    shot.className = 'shot'
    shot.setAttribute('aria-label', `Show camera ${i + 1}, ${c.role}`)
    shot.setAttribute('aria-pressed', String(i === cameras.active && !clipOnAir))
    c.video.style.transform = c.flip ? 'scaleX(-1)' : ''
    const number = document.createElement('span')
    number.textContent = String(i + 1)
    shot.append(c.video, number)
    if (c.state !== 'live') {
      const off = document.createElement('div')
      off.className = 'off'
      off.textContent = c.state === 'starting' ? 'Starting' : 'Unplugged'
      shot.append(off)
    } else void c.video.play().catch(() => {})
    shot.onclick = () => switchTo(i)

    const role = document.createElement('select')
    role.setAttribute('aria-label', `What camera ${i + 1} is pointed at`)
    role.title = c.name
    role.append(new Option('Performer', 'performer'), new Option('Audience', 'audience'))
    role.value = c.role
    role.onchange = () => { c.role = role.value as Role; cameras.onChange() }
    const flip = document.createElement('button')
    flip.className = 'icon'
    flip.textContent = '⇄'
    flip.title = 'Mirror left and right'
    flip.setAttribute('aria-label', `Mirror camera ${i + 1}`)
    flip.onclick = () => { c.flip = !c.flip; cameras.onChange() }
    const remove = document.createElement('button')
    remove.className = 'icon'
    remove.textContent = '✕'
    remove.title = 'Remove'
    remove.setAttribute('aria-label', `Remove camera ${i + 1}`)
    remove.onclick = () => { renderer?.forget(c); cameras.remove(i) }
    const under = document.createElement('div')
    under.className = 'under'
    under.append(role, flip, remove)
    card.append(shot, under)
    return card
  })

  if (running && cameras.list.length < MAX_CAMERAS) {
    const card = document.createElement('div')
    card.className = 'camera add'
    const pick = document.createElement('select')
    pick.setAttribute('aria-label', 'Add a camera')
    const used = new Set(cameras.list.map((c) => c.deviceId))
    const free = devices.filter((d) => !used.has(d.deviceId))
    pick.append(new Option(free.length ? 'Add camera' : 'Plug in a camera to add it', ''))
    free.forEach((d, i) => pick.append(new Option(d.label || `Camera ${i + 1}`, d.deviceId)))
    pick.disabled = !free.length && cameras.list.length > 0
    if (!cameras.list.length && !free.length) {
      const again = document.createElement('button')
      again.textContent = 'Turn on camera'
      again.style.cssText = 'width:100%;height:100%'
      again.onclick = () => void cameras.add()
      card.append(again)
    } else card.append(pick)
    pick.onchange = () => { if (pick.value) void cameras.add({ deviceId: pick.value }) }
    cards.push(card)
  }
  $('cameras').replaceChildren(...cards)
}

// --- Sound -----------------------------------------------------------------

const source = $<HTMLSelectElement>('sound-source')

async function fillSources() {
  const all = (await navigator.mediaDevices?.enumerateDevices()) ?? []
  const inputs = all.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
  const group = document.createElement('optgroup')
  group.label = 'Microphone or mixer cable'
  if (inputs.length) for (const d of inputs) group.append(new Option(d.label || 'Microphone', `device:${d.deviceId}`))
  else group.append(new Option('Microphone', 'device:'))
  source.replaceChildren(new Option('Nothing', 'none'), group, ...(CAN_SHARE_SOUND ? [new Option('A tab or this computer', 'computer')] : []), new Option('A track from this computer', 'file'), new Option('Test beat', 'test'))
  // Show the input that is really in use, not the one that was asked for.
  const id = [sound.deviceId, settings.micId].find((x) => inputs.some((d) => d.deviceId === x)) ?? inputs[0]?.deviceId ?? ''
  source.value = sound.source === 'device' ? `device:${id}` : sound.source
}

let soundError = ''
async function listenTo(value: string) {
  say('')
  soundError = ''
  try {
    if (value === 'none') sound.stop()
    else if (value === 'test') await sound.useTestBeat()
    else if (value === 'computer') await sound.useComputer()
    else if (value === 'file') { $<HTMLInputElement>('track').click(); return void fillSources() }
    else {
      const id = value.slice('device:'.length)
      await sound.useDevice(id || null)
      settings.micId = id
      save()
    }
  } catch (e) {
    const name = (e as Error).name
    if (value === 'computer') {
      // Closing the picker is a choice, not a fault. Whatever was on keeps playing.
      if (name !== 'NotAllowedError') say('That was shared without sound. Try again: choose the tab, and turn on the switch that shares its audio.')
      else say('Nothing was shared. If the browser never asked, allow Chrome under Screen & System Audio Recording in the Mac\'s Privacy settings.')
    } else soundError = (name === 'NotAllowedError' ? 'The browser blocked the microphone. Allow it from the icon in the address bar, then choose it again.'
      : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'That sound input is not connected. Plug it in or choose another.'
      : 'That sound input did not start. Close other apps using it, then choose it again.')
    console.error(e)
  }
  if (sound.source === 'none') latest = null
  lastSource = sound.source
  await fillSources()
}
source.onchange = () => void listenTo(source.value)
$('play-track').onclick = () => $<HTMLInputElement>('track').click()
$('share-sound').onclick = () => {
  if (CAN_SHARE_SOUND) void listenTo('computer')
  else say('This browser does not let a page hear other tabs. Open DJCAM in Chrome or Edge for that. Here you can play a track, or turn the speakers up so the microphone hears the music.')
}
$<HTMLInputElement>('track').onchange = async (e) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  soundError = ''
  try {
    await sound.useFile(file)
    lastSource = 'file'
    say(`Playing ${file.name}`)
  } catch {
    say('That file did not play. Try an MP3 or WAV.')
  }
  await fillSources()
}
navigator.mediaDevices?.addEventListener('devicechange', () => void fillSources())

const SECTION_NAMES: Record<Section, string> = {
  silent: 'No music', groove: 'Groove', breakdown: 'Breakdown', build: 'Building up', drop: 'Drop',
}

const SILENT = {
  none: '',
  device: 'No sound coming in. Check the cable or the mic.',
  computer: 'No sound from there yet. Is the music playing?',
  file: 'The track is silent. Try another one.',
  test: 'The test beat is not playing. Choose it again.',
}

function drawSound(now: number) {
  const verdict = $('verdict')
  let text = 'Not listening yet'
  let bad = false
  if (soundError) [text, bad] = [soundError, true]
  const live = latest && now - heardAt < 500
  if (sound.source !== 'none') {
    if (sound.blocked) [text, bad] = ['Click anywhere to start the sound', true]
    else if (!live || !latest) text = 'Starting'
    else if (latest.db < -75) [text, bad] = [SILENT[sound.source], true]
    else if (latest.section === 'silent') text = 'Sound is on, waiting for music'
    else if (latest.peak > 0.985 && sound.source === 'device') [text, bad] = ['Too loud, it is distorting. Turn the input down.', true]
    else if (latest.db < -48) [text, bad] = ['Hearing music, but quietly. Turn it up if hits are missed.', true]
    else text = 'Hearing the music clearly'
  }
  if (verdict.textContent !== text) verdict.textContent = text
  verdict.classList.toggle('bad', bad)
  const hint = sound.source !== 'device' ? '' : sound.filtered
    ? 'This browser removes the computer\'s own music from the microphone. Play the music from another device, use a cable, or press Sound from a tab.'
    : 'The microphone hears the room, not your headphones or other tabs.'
  if ($('sound-hint').textContent !== hint) $('sound-hint').textContent = hint
  const tag = live && latest && sound.source !== 'none' ? SECTION_NAMES[latest.section] : 'Off'
  if ($('section').textContent !== tag) $('section').textContent = tag
  hearing.draw(now / 1000)
}

// --- Look and reaction -----------------------------------------------------

const LOOK_KEYS = ['Q', 'W', 'E', 'R']

function drawControls() {
  $('looks').replaceChildren(...LOOKS.map((l, i) => {
    const b = document.createElement('button')
    b.append(l.name, Object.assign(document.createElement('kbd'), { textContent: LOOK_KEYS[i] }))
    b.setAttribute('aria-pressed', String(i === settings.look))
    b.onclick = () => setLook(i)
    return b
  }))
  $('variants').replaceChildren(...LOOKS[settings.look].variants.map((name, i) => {
    const b = document.createElement('button')
    b.textContent = name
    b.setAttribute('aria-pressed', String(i === settings.variants[settings.look]))
    b.onclick = () => setVariant(i)
    return b
  }))
  $('scenes').replaceChildren(...SCENES.map((s, i) => {
    const b = document.createElement('button')
    b.textContent = s.name
    b.setAttribute('aria-pressed', String(i === settings.scene))
    b.onclick = () => setScene(i)
    return b
  }))
  const pressed: [string, boolean][] = [
    ['auto', settings.auto], ['autocolor', settings.autoColor], ['autocut', settings.autoCut], ['tunnel', settings.tunnel],
    ['safe', settings.safe], ['blackout', blackout],
  ]
  for (const [id, on] of pressed) $(id).setAttribute('aria-pressed', String(on))
  $<HTMLInputElement>('intensity').value = String(settings.intensity)
  $<HTMLInputElement>('sensitivity').value = String(settings.sensitivity)
  $<HTMLInputElement>('accent').value = settings.accent
  $<HTMLSelectElement>('quality').value = String(settings.quality)
}

function changed() { save(); drawControls() }
function setLook(i: number, byHand = true) {
  settings.look = i
  if (byHand) director.touched()
  changed()
}
function setVariant(i: number, byHand = true) {
  settings.variants[settings.look] = i % LOOKS[settings.look].variants.length
  if (byHand) director.touched()
  changed()
}

/** The arrangement within a scene, rolled again every time one starts. */
const shot = { pick: 0, move: 0, beat: 0, wreck: 0 }
/** What stands behind the cut-out in this shot. */
let behind: 'crowd' | 'nothing' | Clip = 'crowd'
const roll = (n: number) => Math.floor(Math.random() * n)
function setScene(i: number, byHand = true) {
  settings.scene = i
  Object.assign(shot, { pick: roll(100), move: roll(4), beat: 0, wreck: roll(4) })
  const dice = Math.random()
  behind = dice < (crowdCamera() ? 0.45 : 0) ? 'crowd' : dice < 0.75 ? clips.list[roll(clips.list.length)] : 'nothing'
  renderer?.startCut()
  if (byHand) director.touched(i)
  changed()
}

const SCENE_OPTIONS = SCENES.map(({ energy, person }, index) => ({ index, energy, person }))
/** Four inks each: deep, mid, hot, light. */
type Inks = [string, string, string, string]
const PALETTES: Inks[] = [
  ['#0d0509', '#b3122f', '#ff6a2b', '#ffe6c9'], // ember
  ['#030812', '#1546c9', '#7cc9ff', '#f4fbff'], // ice
  ['#060d10', '#2a55d8', '#ff9550', '#ffeeda'], // dusk
  ['#040b08', '#0d6b4c', '#cdf53c', '#fbffe3'], // acid
  ['#100410', '#c51f3f', '#ff9ccd', '#fff0ea'], // rose
  ['#07060d', '#6a1fd0', '#ff3d5a', '#ffd3bf'], // infrared
  ['#02100f', '#0a5f86', '#43e6b8', '#f0fff5'], // sea
  ['#080808', '#5b5a5c', '#d8d2c8', '#ffffff'], // silver
]
let palette = PALETTES[0]
function inks(): Inks {
  if (settings.autoColor && settings.auto) return palette
  const c = rgb(settings.accent)
  const hex = (x: number[]) => '#' + x.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')
  // The same colour in shadow turns a little towards its neighbour, as light does.
  return [hex(c.map((v) => v * 0.05 + 0.012)), hex([c[0] * 0.55 + c[2] * 0.12, c[1] * 0.3, c[2] * 0.6 + c[0] * 0.14]), settings.accent, hex(c.map((v) => v * 0.2 + 0.8))]
}

function toggle(key: 'auto' | 'autoColor' | 'autoCut' | 'tunnel') { settings[key] = !settings[key]; changed() }
function setBlackout() { blackout = !blackout; drawControls() }
function hit() { reactor.hit('kick', 1, settings); reactor.hit('snare', 1, settings) }
function drop() { reactor.drop(1, settings) }
function nudge(by: number) {
  settings.intensity = Math.min(1, Math.max(0, Math.round((settings.intensity + by) * 100) / 100))
  changed()
}
async function toggleFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await stage.requestFullscreen().catch(() => say('Fullscreen was blocked. Click the picture, then press F.'))
}

$('auto').onclick = () => toggle('auto')
$('autocolor').onclick = () => toggle('autoColor')
$('autocut').onclick = () => toggle('autoCut')
$('tunnel').onclick = () => toggle('tunnel')
$('blackout').onclick = setBlackout
$('hit').onclick = hit
$('drop').onclick = drop
$('fullscreen').onclick = () => void toggleFullscreen()
stage.ondblclick = () => void toggleFullscreen()
$('safe').onclick = () => {
  if (settings.safe) $<HTMLDialogElement>('flash-dialog').showModal()
  else { settings.safe = true; changed() }
}
$<HTMLDialogElement>('flash-dialog').onclose = (e) => {
  const dialog = e.target as HTMLDialogElement
  if (dialog.returnValue === 'off') { settings.safe = false; changed() }
  dialog.returnValue = ''
}
$<HTMLInputElement>('intensity').oninput = (e) => { settings.intensity = +(e.target as HTMLInputElement).value; save() }
$<HTMLInputElement>('sensitivity').oninput = (e) => {
  settings.sensitivity = +(e.target as HTMLInputElement).value
  sound.setSensitivity(settings.sensitivity)
  save()
}
$<HTMLInputElement>('accent').oninput = (e) => { settings.accent = (e.target as HTMLInputElement).value
  // Choosing a colour means wanting that colour.
  settings.autoColor = false
  $('autocolor').setAttribute('aria-pressed', 'false')
  save()
}
$<HTMLSelectElement>('quality').onchange = (e) => {
  settings.quality = +(e.target as HTMLSelectElement).value
  shrink = 1
  save()
}

// Give the keys back to the show as soon as a menu or colour has been chosen.
addEventListener('change', (e) => {
  const el = e.target as HTMLElement
  if (el.tagName === 'SELECT' || (el as HTMLInputElement).type === 'color') el.blur()
})

addEventListener('keydown', pressed)
function pressed(e: KeyboardEvent) {
  const el = e.target as HTMLElement
  if (e.metaKey || e.ctrlKey || e.altKey || $<HTMLDialogElement>('flash-dialog').open) return
  if (el.tagName === 'SELECT' || ['color', 'number'].includes((el as HTMLInputElement).type)) return
  const key = e.key.toUpperCase()
  if (key === 'ARROWUP' || key === 'ARROWDOWN') { e.preventDefault(); return nudge(key === 'ARROWUP' ? 0.05 : -0.05) }
  // Space must always mean "hit", not "press whatever was clicked last".
  if (key === ' ' && running) e.preventDefault()
  if (e.repeat || !running) return
  const look = LOOK_KEYS.indexOf(key)
  if (look >= 0) return look === settings.look ? setVariant(settings.variants[look] + 1) : setLook(look)
  if (/^[1-4]$/.test(key)) return switchTo(+key - 1)
  const actions: Record<string, () => void> = {
    ' ': hit, D: drop, B: setBlackout, F: () => void toggleFullscreen(), O: sendOut,
    N: () => setScene((settings.scene + 1 + roll(SCENES.length - 1)) % SCENES.length),
    C: () => showClip(clips.list[((clipOnAir ? clips.list.indexOf(clipOnAir) : roll(clips.list.length)) + 1) % clips.list.length]),
    A: () => toggle('auto'), X: () => toggle('autoCut'), M: () => toggle('tunnel'),
  }
  actions[key]?.()
}
addEventListener('keyup', (e) => { if (e.key === ' ' && running && (e.target as HTMLElement).tagName === 'BUTTON') e.preventDefault() })
for (const e of ['pointerdown', 'click', 'keydown']) addEventListener(e, () => sound.touch())

let idleTimer = 0
stage.onpointermove = () => {
  stage.classList.remove('idle')
  clearTimeout(idleTimer)
  idleTimer = window.setTimeout(() => stage.classList.add('idle'), 1500)
}

// --- Second screen ---------------------------------------------------------

const output = new Output()
output.say = say
output.onKey = pressed
output.onWindow = (doc) => {
  clips.moveTo(doc ?? document)
  if (doc && running) void keepAwake()
}
/** The test picture, while it covers the show. */
let testCard: HTMLCanvasElement | null = null

/** Starts the second screen, or finishes filling it. Never stops it by accident. */
function sendOut() {
  if (output.state === 'waiting') output.fill()
  else if (output.state === 'off') void output.open(settings.output.screen)
}
$('send').onclick = () => (output.state === 'live' || output.state === 'window' ? output.close() : sendOut())
$('send-window').onclick = () => output.openWindow()
$('test-picture').onclick = () => { showTest(!testCard) }
// Any click on the controls is enough to finish filling the screen.
addEventListener('pointerdown', (e) => {
  if (output.state === 'waiting' && !$('send').contains(e.target as Node)) output.fill()
})
addEventListener('beforeunload', (e) => { if (output.state === 'live') e.preventDefault() })
addEventListener('pagehide', () => output.close())

function showTest(on: boolean) {
  testCard?.remove()
  testCard = on ? testPicture(shapeOf(settings.output, output.signal)) : null
  if (testCard) { testCard.className = 'test'; stage.append(testCard) }
  $('test-picture').setAttribute('aria-pressed', String(on))
}

const outScreen = $<HTMLSelectElement>('out-screen')
const outNumber = (id: string) => $<HTMLInputElement>(id)
$<HTMLSelectElement>('wall-panel').append(...PANELS.map((p) => new Option(p.name, String(p.perMetre), false, p.name === 'P3.9')))

function drawOutput() {
  const o = settings.output
  const { state } = output
  $('send').textContent = { off: 'Send to second screen', waiting: 'Fill the screen', live: 'Stop second screen', window: 'Close the window' }[state]
  $('send').classList.toggle('primary', state === 'off' || state === 'waiting')
  $('send-window').hidden = state !== 'off'
  const size = output.signal
  $('out-state').textContent = { off: 'Off', waiting: 'One more click', live: `Live, ${size?.w} × ${size?.h}`, window: 'In a window' }[state]
  $('out-state').classList.toggle('live', state === 'live')
  const { screens } = output
  outScreen.replaceChildren(...screens.map((s) => new Option(`${s.name}, ${s.signal.w} × ${s.signal.h}`, s.id)))
  outScreen.value = screens.find((s) => s.id === o.screen)?.id ?? screens[0]?.id ?? ''
  $('out-screen-field').hidden = screens.length < 2
  $<HTMLSelectElement>('out-kind').value = o.kind
  $('led').hidden = o.kind !== 'led'
  $('led-at').hidden = o.fit !== 'exact'
  $<HTMLSelectElement>('led-fit').value = o.fit
  for (const [id, x] of [['led-w', o.width], ['led-h', o.height], ['led-x', o.x], ['led-y', o.y], ['out-bright', o.brightness]] as const) {
    if (document.activeElement !== $(id)) outNumber(id).value = String(x)
  }
  const signal = size && state !== 'window' ? size : screens.find((s) => s.id === outScreen.value)?.signal
  $('led-problem').textContent = signal ? problemWith(o, signal) : ''
  const shape = shapeOf(o, state === 'window' ? null : signal ?? null)
  stage.style.setProperty('--shape', `${shape.w} / ${shape.h}`)
}
function outputChanged() {
  save()
  drawOutput()
  if (testCard) showTest(true)
}
output.onChange = () => { drawOutput(); if (testCard) showTest(true) }
outScreen.onchange = () => {
  settings.output.screen = outScreen.value
  outputChanged()
  if (output.state !== 'off') void output.open(outScreen.value)
}
$<HTMLSelectElement>('out-kind').onchange = (e) => { settings.output.kind = (e.target as HTMLSelectElement).value as 'screen' | 'led'; outputChanged() }
$<HTMLSelectElement>('led-fit').onchange = (e) => { settings.output.fit = (e.target as HTMLSelectElement).value as 'exact' | 'stretch'; outputChanged() }
for (const [id, key, low, high] of [['led-w', 'width', 16, 16384], ['led-h', 'height', 16, 16384], ['led-x', 'x', 0, 16384], ['led-y', 'y', 0, 16384]] as const) {
  outNumber(id).onchange = () => {
    const n = Math.round(outNumber(id).valueAsNumber)
    if (Number.isFinite(n)) settings.output[key] = Math.min(high, Math.max(low, n))
    outNumber(id).value = String(settings.output[key])
    outputChanged()
  }
}
outNumber('out-bright').oninput = () => { settings.output.brightness = outNumber('out-bright').valueAsNumber; save() }
$('wall-use').onclick = () => {
  const [w, h] = ['wall-w', 'wall-h'].map((id) => outNumber(id).valueAsNumber)
  const per = +$<HTMLSelectElement>('wall-panel').value
  if (!(w > 0 && h > 0)) return
  settings.output.width = wallPixels(w, per)
  settings.output.height = wallPixels(h, per)
  outputChanged()
}

// --- Start -----------------------------------------------------------------

async function start(testBeat: boolean) {
  if (running || !renderer) return
  if (!navigator.mediaDevices) {
    $('welcome-note').textContent = 'The browser only allows cameras on a secure address. Open this page through localhost or https.'
    return
  }
  running = true
  $('welcome').hidden = true
  const saved = settings.cameras
  void keepAwake()
  finder.start()
  void clips.restore().catch(() => {})
  // A track or a tab chosen before the start stays on.
  if (testBeat || sound.source === 'none') await listenTo(testBeat ? 'test' : `device:${settings.micId}`)
  else await fillSources()
  // A remembered mic that is not here tonight should not stop the show.
  if (!testBeat && sound.source === 'none' && settings.micId) await listenTo('device:')
  if (saved.length) for (const c of saved) await cameras.add(c)
  else await cameras.add()
  if (cameras.current?.state !== 'live') {
    const first = cameras.list.findIndex((c) => c.state === 'live')
    if (first >= 0) switchTo(first)
    else if (saved.length) await cameras.add({ role: 'performer' })
  }
  // No camera at all is still a show.
  if (cameras.current?.state !== 'live') showClip(clips.list[0], false)
}
$('start').onclick = () => void start(false)
$('demo').onclick = () => void start(true)

async function keepAwake() {
  // A covered window cannot keep the computer awake, so the second screen does it.
  const w = output.win ?? window
  try { await w.navigator.wakeLock?.request('screen') } catch { /* not allowed on battery saver */ }
}
document.addEventListener('visibilitychange', () => { if (running && !document.hidden) void keepAwake() })

// --- Every frame -----------------------------------------------------------

let last = performance.now()
let shrink = 1
let frames = 0
let since = last
let slowFor = 0

function fitCanvas() {
  const full = document.fullscreenElement === stage && output.state === 'off' && settings.output.kind === 'screen'
  const signal = output.state === 'window' ? null : output.signal
  const shape = full ? { w: stage.clientWidth * devicePixelRatio, h: stage.clientHeight * devicePixelRatio } : shapeOf(settings.output, signal)
  const { w, h } = renderSize(shape, settings.quality, shrink)
  renderer!.resize(w, h)
}

/**
 * The next frame is timed by whichever window can be seen. A covered window gets
 * no frames, and the wall must not freeze when DJ software covers the controls.
 */
let ticket = 0
let lastTick = performance.now()
function schedule() {
  const mine = ++ticket
  const w = output.win && !output.win.closed && output.win.document.visibilityState === 'visible' ? output.win : window
  w.requestAnimationFrame(() => {
    if (mine !== ticket) return
    lastTick = performance.now()
    schedule()
    frame(lastTick)
  })
}
setInterval(() => { if (performance.now() - lastTick > 400) schedule() }, 250)

function measure(now: number) {
  frames++
  if (now - since < 1000) return
  const fps = Math.round((frames * 1000) / (now - since))
  frames = 0
  since = now
  // Too slow for three seconds: draw a smaller picture instead of a late one.
  const target = settings.quality === 540 ? 24 : 45
  slowFor = fps < target && (output.win || !document.hidden) ? slowFor + 1 : 0
  if (slowFor >= 3 && settings.quality * shrink > 360) { shrink *= 0.8; slowFor = 0 }
  $('speed').textContent = `${renderer!.canvas.width} × ${renderer!.canvas.height}, ${fps} fps`
}

function rgb(hex: string): Color {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Color
}

let personSeen = -1e9
/** Brings in new frames. The performer's each come paired with a cut-out. */
function takeFrames(backdrop: Backdrop) {
  const r = renderer!
  if (backdrop && 'video' in backdrop && r.hold(backdrop)) r.take(backdrop, null, false)
  if (clipOnAir) {
    const p = clipOnAir.picture
    if (p && r.hold(p)) r.take(p, null, true)
    return
  }
  const c = cameras.current
  if (!c || c.state !== 'live') return
  if (c.role === 'audience' || finder.state !== 'ready') {
    if (r.hold(c)) r.take(c, null, true)
  } else if (finder.idle && r.hold(c)) {
    finder.find(c.video, (mask) => {
      if (c !== cameras.current || clipOnAir) return
      if (mask && mask.person.area > 0.015) personSeen = performance.now()
      r.take(c, mask, true)
    })
  }
}

function pickBackdrop(): Backdrop {
  if (behind === 'nothing') return null
  if (behind === 'crowd') return crowdCamera() ?? null
  return behind.loop !== null ? { loop: behind.loop } : (behind.picture as Picture)
}

const CLIP_FEED = 100
function feeds(): Feed[] {
  return [
    ...cameras.list.flatMap((c, id) => (c.state === 'live' ? [{ id, kind: c.role }] : [])),
    ...clips.list.map((_, i) => ({ id: CLIP_FEED + i, kind: 'clip' as const })),
  ]
}

/** The audience camera, for scenes that put the crowd behind the performer. */
function crowdCamera() {
  return cameras.list.find((c) => c.role === 'audience' && c.state === 'live' && c !== cameras.current)
}

/** The control panel takes its colour and its glow from the picture. */
const ambient = $<HTMLCanvasElement>('ambient').getContext('2d')!
let ambientAt = 0
function glowBehind() {
  if (document.fullscreenElement || last - ambientAt < 90) return
  ambientAt = last
  // Blurred while tiny, which costs nothing; stretching it does the rest.
  ambient.filter = 'blur(4px) saturate(1.3) brightness(.5)'
  ambient.globalAlpha = 0.16
  ambient.drawImage(renderer!.canvas, -6, -6, 60, 39)
}
let tinted = ''
function tint(c: Inks) {
  if (tinted === c[2]) return
  tinted = c[2]
  document.documentElement.style.setProperty('--hot', c[2])
  hearing.accent = c[2]
}

/** Before the show starts, the welcome screen floats on a quiet clip. */
function idle(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000)
  if (now - last < 30) return
  last = now
  const size = renderSize(shapeOf(settings.output, output.state === 'window' ? null : output.signal), 540, 1)
  renderer!.resize(size.w, size.h)
  const { reaction } = reactor.tick(dt, settings)
  tint(PALETTES[0])
  renderer!.draw(null, reaction, {
    scene: 0, pick: 1, move: 0, beat: 0, wreck: 0, loop: 1, clip: true, look: 1, variant: 1, tunnel: false,
    safe: true, blackout: false, intensity: 0.5, inks: PALETTES[0].map(rgb) as [Color, Color, Color, Color],
  }, dt)
  output.draw(testCard ?? renderer!.canvas, settings.output)
  drawSound(performance.now())
  glowBehind()
}

function frame(now: number) {
  if (!renderer) return
  if (!running) return idle(now)
  if (settings.quality === 540 && now - last < 30) return
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now

  const { reaction, cues } = reactor.tick(dt, settings)
  if (cues.kick) shot.beat++
  const backdrop = pickBackdrop()
  clips.play(clipOnAir, behind === 'crowd' || behind === 'nothing' ? null : behind)
  takeFrames(backdrop)
  const person = now - personSeen < 2500 || (clipOnAir !== null && personSeen > 0)
  const canCut = !clipOnAir && cameras.current?.role === 'performer' && person
  if (settings.auto) {
    const cut = director.next(dt, cues, reactor.section, reaction.tension, {
      feeds: feeds(), onAir: clipOnAir ? CLIP_FEED + clips.list.indexOf(clipOnAir) : cameras.active,
      mayCut: settings.autoCut, person, scenes: SCENE_OPTIONS,
    })
    if (cut) {
      if (cut.look) {
        settings.look = (settings.look + 1 + roll(3)) % 4
        settings.variants[settings.look] = roll(LOOKS[settings.look].variants.length)
      }
      if (cut.colors) palette = PALETTES[(PALETTES.indexOf(palette) + 1 + roll(PALETTES.length - 1)) % PALETTES.length]
      if (cut.feed !== null) {
        if (cut.feed >= CLIP_FEED) showClip(clips.list[cut.feed - CLIP_FEED], false)
        else switchTo(cut.feed, false)
      }
      setScene(cut.scene, false)
    }
  }

  fitCanvas()
  const now4 = inks()
  tint(now4)
  // Nobody to cut out: show the whole camera instead of an empty stage.
  const scene = SCENES[settings.scene].person && !canCut ? 0 : settings.scene
  renderer.draw(backdrop, reaction, {
    scene, ...shot, loop: clipOnAir?.loop ?? null, clip: clipOnAir !== null,
    look: settings.look, variant: settings.variants[settings.look], tunnel: settings.tunnel,
    safe: settings.safe, blackout, intensity: settings.intensity, inks: now4.map(rgb) as [Color, Color, Color, Color],
  }, dt)
  glowBehind()
  output.draw(testCard ?? renderer.canvas, settings.output)
  drawSound(now)
  measure(now)
}

drawControls()
drawClips()
$('surprise').onclick = () => setScene((settings.scene + 1 + roll(SCENES.length - 1)) % SCENES.length)
void fillSources()
drawOutput()
void output.look(false)
schedule()
