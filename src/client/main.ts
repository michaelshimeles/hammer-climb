import { DT, TICK_HZ } from '../shared/config.ts';
import { LEVEL, heightOf, sectionAt } from '../shared/level/index.ts';
import { Sim, wrapAngle } from '../shared/sim.ts';
import type { Pose, SimState } from '../shared/types.ts';
import { Stage } from './art/stage.ts';
import { GameAudio } from './audio/audio.ts';
import { Climber } from './character/climber.ts';
import { Input } from './input.ts';
import { Net } from './net/net.ts';
import { SAVE_VERSION, clearSave, freeSpot, loadSave, loadSettings, storeSave, storeSettings, type Save } from './save.ts';
import { UI, type HudData } from './ui/ui.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const settings = loadSettings();
const saved = loadSave();
const sim = new Sim({ pieces: LEVEL.pieces, spawn: LEVEL.spawn, bellId: LEVEL.bellId });

type Run = Omit<Save, 'state' | 'v' | 'perch' | 'tab'>;
const freshRun = (): Run => ({ time: 0, best: 0, fallen: 0, biggestFall: 0, finished: false, seenLines: [] });
let run = freshRun();

const stage = new Stage(canvas, LEVEL);
const input = new Input(canvas);
const audio = new GameAudio();
const net = new Net();
let me = new Climber({ color: settings.color, wins: settings.wins });
stage.scene.add(me.group);
const friends = new Map<string, { climber: Climber; look: string }>();

let playing = false, started = false, ending = false;
let prev: Pose = sim.pose(), next: Pose = prev;
let acc = 0, last = performance.now(), saveIn = 0, idle = 0, still = 0;
/** Highest place held since the last landing, by the pot at rest or by the hammer. Falls are measured from it. */
let perch = heightOf(prev.y);
let sectionId = '';
const seen = new Set<string>();

/** Marks which tab a save came from. */
const TAB = Math.random().toString(36).slice(2, 12);
/** True while this tab owns the climb. A tab that is only open must never write, or it would put back an old height. */
let mine = false;
/** False if the browser refuses to store the climb. */
let kept = true;

/** Takes the climb over for this tab, first catching up with whatever another tab did to it. */
function claim() {
  if (mine) return;
  const now = loadSave();
  if (now) carryOn(now);
  mine = true;
  write();
}
function store() {
  if (!mine) return;
  const now = loadSave();
  if (now && now.tab !== TAB) {
    // The climb went on in another tab. Let go, and pick it up from there on the next Resume.
    mine = false;
    if (playing) setPaused(true);
  } else write();
}
function write() {
  kept = storeSave({ v: SAVE_VERSION, ...run, seenLines: [...seen], state: sim.getState(), perch, tab: TAB });
}
const identity = () => ({ key: settings.key, name: settings.name, color: settings.color, best: run.best });

function place(s: SimState, from = 0) {
  sim.setState(s);
  prev = next = sim.pose();
  perch = Math.max(from, heightOf(prev.y));
  acc = still = 0;
  input.clear();
  stage.snap(prev.x, prev.y);
}

/** Carries on from a save, or from the bottom if that climb was finished. */
function carryOn(from: Save) {
  const { v: _v, state, perch: top, tab: _tab, ...rest } = from;
  run = from.finished ? freshRun() : rest;
  seen.clear();
  for (const l of run.seenLines) seen.add(l);
  sectionId = '';
  if (from.finished) place(Sim.restState(LEVEL.spawn[0], LEVEL.spawn[1]));
  else place(freeSpot(state, LEVEL), top);
}
if (saved) carryOn(saved);

let complaints = 0;
/** One broken part must not stop the climb. The error still reaches the console and the start-up check. */
function safely(part: () => void) {
  try { part(); } catch (e) { if (complaints++ < 20) reportError(e); }
}

const ui = new UI(document.querySelector<HTMLElement>('#ui')!, {
  play() {
    claim();
    void audio.unlock();
    input.enabled = playing = true;
    input.lock();
    audio.pause(false);
    if (!started) { started = true; audio.story({ type: 'start', returning: run.time > 5 }); }
  },
  pause: () => setPaused(true),
  restart() {
    clearSave();
    mine = true;
    run = freshRun();
    seen.clear();
    sectionId = '';
    ending = false;
    me.dispose();
    me = new Climber({ color: settings.color, wins: settings.wins });
    stage.scene.add(me.group);
    place(Sim.restState(LEVEL.spawn[0], LEVEL.spawn[1]));
    write();
  },
  createRoom() {
    const code = Net.newRoomCode();
    net.join(code, identity());
    history.replaceState(null, '', `?room=${code}`);
    return `${location.origin}${location.pathname}?room=${code}`;
  },
  joinRoom(code) {
    net.join(code, identity());
    history.replaceState(null, '', `?room=${code}`);
  },
  leaveRoom() {
    net.leave();
    history.replaceState(null, '', location.pathname);
  },
  settings(s) {
    const relook = s.color !== settings.color;
    Object.assign(settings, s);
    storeSettings(settings);
    applySettings();
    net.rename(settings.name, settings.color);
    if (relook && !ending) { me.dispose(); me = new Climber({ color: settings.color, wins: settings.wins }); stage.scene.add(me.group); }
  },
}, { save: saved && !saved.finished ? { ...saved, state: sim.getState() } : null, settings, invite: new URLSearchParams(location.search).get('room') });

function applySettings() {
  input.sensitivity = settings.sensitivity;
  stage.setQuality(settings.quality);
  audio.apply(settings);
}
applySettings();
audio.onSubtitle = (t) => ui.subtitle(settings.subtitles ? t : '');
net.onChange = () => ui.players([...net.players.values()], net.status);

function setPaused(p: boolean) {
  if (!started || ending) return;
  playing = input.enabled = !p;
  if (p) { input.unlock(); input.clear(); store(); }
  audio.pause(p);
  ui.paused(p);
}
input.onLockChange = (locked) => {
  // The browser may hand over the mouse late, after a menu has opened. The menu needs it back.
  if (locked && !input.enabled) input.unlock();
  else if (!locked && playing) setPaused(true);
};
window.addEventListener('blur', () => { if (playing) setPaused(true); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  // Phones hide the page without a blur.
  if (playing) setPaused(true);
  store();
});
window.addEventListener('pagehide', store);

function finish() {
  if (ending) return;
  ending = true;
  run.finished = true;
  storeSettings(settings);
  settings.wins++;
  storeSettings(settings);
  store();
  net.sendBest(run.best, true);
  audio.story({ type: 'finish', time: run.time });
  const card = () => {
    input.unlock();
    input.enabled = false;
    ui.ending({ time: run.time, fallen: run.fallen, biggestFall: run.biggestFall, wins: settings.wins });
  };
  // The prize card has the only button left, so it comes up even if the animation never ends.
  let late: ReturnType<typeof setTimeout>;
  const patience = new Promise<void>((ok) => { late = setTimeout(ok, 30_000); });
  void Promise.race([(async () => me.breakPot())(), patience]).catch(reportError).then(() => { clearTimeout(late); card(); });
}

/** One physics tick plus the bookkeeping that depends on it. */
function tick(dx: number, dy: number) {
  sim.step(dx, dy);
  prev = next;
  next = sim.pose();
  for (const e of sim.events) {
    safely(() => stage.react(e));
    safely(() => me.react(e));
    audio.sim(e);
    if (e.type === 'bell') safely(finish);
  }
  if (ending) return;
  // There is no ground past the ends of the mountain, so a fall there ends at the bottom like any other.
  if (next.y < -12) place(Sim.restState(LEVEL.spawn[0], LEVEL.spawn[1]), perch);
  run.time += DT;
  const h = heightOf(next.y), v = sim.velocity();
  if (h > run.best) run.best = h;
  idle = dx === 0 && dy === 0 ? idle + DT : 0;
  if (sim.headTouching()) perch = Math.max(perch, h);
  // The top of a jump and a bounce off a ledge are still for a moment too, so wait until it is a real rest.
  still = Math.hypot(v[0], v[1]) < 0.25 ? still + DT : 0;
  const settled = still > 0.25;
  if (settled) {
    const lost = perch - h;
    if (lost > 2) {
      run.fallen += lost;
      run.biggestFall = Math.max(run.biggestFall, lost);
      audio.story({ type: 'fall', metres: lost, height: h, toStart: h < 1.5 });
    }
    perch = h;
  }
  const s = sectionAt(next.y);
  if (s.id !== sectionId && settled) {
    sectionId = s.id;
    const first = !seen.has(`section:${s.id}`);
    seen.add(`section:${s.id}`);
    if (first) safely(() => ui.announce(s.name));
    audio.story({ type: 'section', id: s.id, first });
  }
}

const mix = (a: Pose, b: Pose, t: number): Pose => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, a: a.a + (b.a - a.a) * t, h: a.h + wrapAngle(b.h - a.h) * t, r: a.r + (b.r - a.r) * t,
});

function drawFriends(now: number, dt: number) {
  for (const [id, f] of friends) if (!net.players.has(id) || id === net.myId) { f.climber.dispose(); friends.delete(id); }
  for (const p of net.players.values()) {
    if (p.id === net.myId) continue;
    const look = `${p.name}|${p.color}`;
    let f = friends.get(p.id);
    if (f && f.look !== look) { f.climber.dispose(); f = undefined; }
    if (!f) {
      f = { look, climber: new Climber({ color: p.color, name: p.name, remote: true }) };
      friends.set(p.id, f);
      stage.scene.add(f.climber.group);
    }
    const pose = net.poseOf(p.id, now);
    f.climber.group.visible = !!pose && p.online;
    if (pose) f.climber.setPose(pose, dt);
  }
}

function hud(now: number): HudData {
  const climbers = [...net.players.values()].map((p) => {
    const mine = p.id === net.myId, pose = mine ? next : net.poseOf(p.id, now);
    return { id: p.id, name: p.name, color: p.color, height: pose ? heightOf(pose.y) : 0, me: mine, online: p.online, finished: p.finished };
  });
  climbers.sort((a, b) => b.height - a.height);
  return { height: heightOf(next.y), best: run.best, time: run.time, climbers, net: net.status, room: net.room, notice: net.notice, kept };
}

/** When a test drives the clock, the frame loop stops ticking physics itself. */
let manual = false;

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  // Until there is a mountain to see, nobody can aim. Hold the climb and forget the mouse.
  if (!stage.ready) input.clear();
  if (playing && !manual && stage.ready) safely(() => {
    acc += dt;
    const n = Math.floor(acc * TICK_HZ + 1e-6);
    acc -= n / TICK_HZ;
    for (let i = 0; i < n; i++) { const [dx, dy] = input.take(1 / (n - i)); tick(dx, dy); }
    // Save often during a fall, so killing the page never gives the height back.
    const every = perch - heightOf(next.y) > 1 ? 0.2 : 2;
    if ((saveIn = Math.min(saveIn, every) - dt) < 0) { saveIn = every; store(); net.sendBest(run.best, run.finished); }
  });
  const pose = manual ? next : mix(prev, next, Math.min(1, acc * TICK_HZ));
  safely(() => me.setPose(pose, dt));
  safely(() => drawFriends(now, dt));
  safely(() => net.sendPose(next, now));
  const v = sim.velocity(), h = heightOf(next.y), speed = Math.hypot(v[0], v[1]);
  audio.update(dt, { height: h, best: run.best, dropped: perch - h, airborne: speed > 1 && !sim.headTouching(), speed, sectionId, time: run.time, resting: speed < 0.25 });
  if (idle > 45) { audio.story({ type: 'idle', seconds: idle }); idle = 0; }
  safely(() => stage.update(dt, pose, run.time));
  safely(() => stage.render());
  safely(() => ui.hud(hud(now)));
}
requestAnimationFrame(frame);

/** Test and debugging handle. It can read state and drive the clock, but movement still has to arrive as pointer events. */
export interface TestHandle {
  state(): SimState;
  run(): typeof run;
  /** Stops the real-time clock so a recording can be fed one tick at a time. */
  manual(on: boolean): void;
  /** Dispatches one real pointer event per entry and advances one tick for each. */
  feed(tape: [number, number][]): SimState;
  /** Moves the climber. For screenshots only; the climb proof never uses it. */
  teleport(x: number, y: number): void;
  net: Net;
  stage: Stage;
  ui: UI;
}
const handle: TestHandle = {
  state: () => sim.getState(),
  run: () => run,
  manual: (on) => { manual = on; acc = 0; },
  feed(tape) {
    for (const [movementX, movementY] of tape) {
      if (movementX || movementY) canvas.dispatchEvent(new PointerEvent('pointermove', { movementX, movementY, pointerType: 'mouse', bubbles: true }));
      const [dx, dy] = input.take(1);
      tick(dx, dy);
    }
    return sim.getState();
  },
  teleport: (x, y) => place(Sim.restState(x, y)),
  net, stage, ui,
};
(window as unknown as { __climb: TestHandle }).__climb = handle;
