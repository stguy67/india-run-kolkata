import * as THREE from 'three';
import { AnimationController, LOCOMOTION } from './AnimationController.js';
import { CharacterAssets } from './CharacterAssets.js';

export const DEFAULTS = {
  characterId: 'arjun',
  laneWidth: 2.0,        // metres between lane centres
  laneCount: 3,          // set useLanes:false if your game moves the player sideways itself
  useLanes: true,
  jumpHeight: 1.15,      // metres the feet rise
  jumpDuration: .72,     // seconds airborne
  slideDuration: 1.1,    // seconds from start to standing
  fastDropSpeed: 9,      // m/s when sliding out of a jump
  stumbleDuration: .95,
};

const smooth = (t) => t * t * (3 - 2 * t);

/**
 * Drop-in player character: a THREE.Group whose origin is on the ground, facing +Z, Y up, metres.
 * The game owns position/rotation of this group. Jump height and lane offset are applied to an inner
 * group, so they compose with whatever the game does.
 */
export class IndiaRunCharacter extends THREE.Group {
  static async load(options = {}) {
    const c = new IndiaRunCharacter(options);
    await c.setCharacter(c.config.characterId);
    return c;
  }

  constructor({ assets, assetsBase, position, ...config } = {}) {
    super();
    this.name = 'IndiaRunCharacter';
    this.config = { ...DEFAULTS, ...config };
    this.assets = assets || new CharacterAssets({ baseUrl: assetsBase });
    this._ownsAssets = !assets;
    if (position) this.position.copy(position);
    this.body = new THREE.Group();          // local jump / lane offsets
    this.add(this.body);
    this.anim = null;
    this.characterId = null;
    this.locomotion = 'idle';
    this.speed = null;                      // world speed in m/s; null = clip's natural speed
    this.lane = 0;                          // +1 is the character's left (+X)
    this.airborne = false;
    this.height = 0;                        // feet height above the ground
    this._t = 0;                            // time in current action
    this._air = null;
    this._shift = null;
    this._slideQueued = false;
    this._events = new THREE.EventDispatcher();
    this._loadToken = 0;
  }

  get state() { return this.anim?.state ?? 'idle'; }
  on(type, fn) { this._events.addEventListener(type, fn); return () => this._events.removeEventListener(type, fn); }
  _emit(type, data) { this._events.dispatchEvent({ type, ...data }); }

  /** Swap model at any time; state and pose carry over. */
  async setCharacter(id) {
    const token = ++this._loadToken;
    const next = await this.assets.character(id);
    if (token !== this._loadToken || id === this.characterId) return;
    const prev = this.anim;
    const anim = new AnimationController(next.model, next.clips, next.info);
    if (prev) {
      anim.play(prev.state, { fade: 1e-3, time: prev.current.time });
      anim.phase = prev.phase;
      anim.current.time = prev.current.time;
      anim.update(.002, { clipTime: prev.current.time });
      prev.dispose();
      this.body.remove(this._model);
    }
    this.anim = anim;
    this._model = next.model;
    this.body.add(next.model);
    this.characterId = id;
    this._emit('characterchange', { id });
  }

  // ---------------------------------------------------------------- commands
  setLocomotion(name) {
    if (!LOCOMOTION.includes(name)) throw new Error(`Locomotion must be one of ${LOCOMOTION}`);
    this.locomotion = name;
    if (LOCOMOTION.includes(this.state) || this.state === 'victory') this._enter(name);
  }
  idle() { this.setLocomotion('idle'); }
  run() { this.setLocomotion('run'); }
  sprint() { this.setLocomotion('sprint'); }

  /** Optional: feed the game's forward speed so feet match the ground. */
  setSpeed(metresPerSecond) { this.speed = metresPerSecond; }

  jump() {
    if (!this.anim || this.airborne || this.state === 'victory' || this.state === 'stumble') return false;
    this.airborne = true;
    this._air = { t: -(this.anim.info.jump.liftOff ?? 0), y0: 0, dropping: false };
    this._slideQueued = false;
    this._enter('jump');
    this._emit('jump');
    return true;
  }

  slide() {
    if (!this.anim || this.state === 'victory' || this.state === 'stumble') return false;
    if (this.airborne) { this._air.dropping = true; this._slideQueued = true; return true; }
    if (this.state === 'slide') return false;
    this._enter('slide');
    return true;
  }

  dodgeLeft() { return this._dodge(1, 'dodgeLeft'); }
  dodgeRight() { return this._dodge(-1, 'dodgeRight'); }

  _dodge(dir, state) {
    if (!this.anim || this.state === 'victory' || this.state === 'stumble') return false;
    if (this.config.useLanes) {
      const max = Math.floor(this.config.laneCount / 2);
      const lane = THREE.MathUtils.clamp(this.lane + dir, -max, max);
      if (lane === this.lane) return false;
      this.lane = lane;
      const { travelStart, travelEnd } = this.anim.info[state];
      this._shift = { from: this.body.position.x, to: lane * this.config.laneWidth, t: -travelStart, dur: travelEnd - travelStart };
      this._emit('lanechange', { lane });
    }
    // in the air or mid-slide the character keeps its pose and just moves across
    if (!this.airborne && this.state !== 'slide') this._enter(state);
    return true;
  }

  stumble() {
    if (!this.anim || this.state === 'victory') return false;
    this._slideQueued = false;
    this._enter('stumble');
    this._emit('stumble');
    return true;
  }

  victory() {
    if (!this.anim) return false;
    if (this.airborne) { this._air.dropping = true; this._air.victory = true; return true; }
    this._enter('victory');
    return true;
  }

  /** Back to lane 0, grounded, idle. Use on restart. */
  reset() {
    this.lane = 0; this.airborne = false; this.height = 0; this._air = null; this._shift = null; this._slideQueued = false;
    this.speed = null;
    this.body.position.set(0, 0, 0);
    this.locomotion = 'idle';
    if (this.anim) this._enter('idle');
  }

  /** Approximate collision box in this group's local space. */
  getHitbox(target = new THREE.Box3()) {
    let h = 1.78;
    if (this.state === 'slide') {
      const { holdStart, holdEnd } = this.anim.info.slide;
      const u = this._t / this.config.slideDuration * this.anim.duration.slide;
      if (u > holdStart * .6 && u < holdEnd + .08) h = 1.0;
    }
    const { x } = this.body.position;
    const tuck = this.airborne ? .3 : 0;          // knees are tucked while airborne
    target.min.set(x - .3, this.height + tuck, -.3);
    target.max.set(x + .3, this.height + h, .3);
    return target;
  }

  // ---------------------------------------------------------------- frame update
  _enter(state) {
    const from = this.state;
    this._t = 0;
    const loco = LOCOMOTION.includes(state);
    // one-shot clips finish on the first frame of the run cycle
    if ((state === 'run' || state === 'sprint') && ['land', 'slide', 'dodgeLeft', 'dodgeRight', 'stumble'].includes(from)) this.anim.phase = 0;
    this.anim.play(state, { restart: !loco });
    if (from !== state) this._emit('statechange', { from, to: state });
  }

  _clipTime() {
    const s = this.state, info = this.anim.info, d = this.anim.duration;
    if (s === 'slide') {
      // stretch only the held part of the clip to whatever slideDuration is
      const { holdStart, holdEnd } = info.slide;
      const outro = d.slide - holdEnd, total = Math.max(this.config.slideDuration, holdStart + outro);
      if (this._t < holdStart) return this._t;
      if (this._t > total - outro) return holdEnd + (this._t - (total - outro));
      return holdStart + (this._t - holdStart) / (total - holdStart - outro) * (holdEnd - holdStart);
    }
    if (s === 'stumble') return this._t * d.stumble / this.config.stumbleDuration;
    return this._t;
  }

  _finished() {
    const s = this.state;
    if (s === 'slide') return this._t >= Math.max(this.config.slideDuration, .7) - .06;
    if (s === 'stumble') return this._t >= this.config.stumbleDuration - .08;
    if (s === 'land' || s === 'dodgeLeft' || s === 'dodgeRight') return this._t >= this.anim.duration[s] - .08;
    return false;
  }

  _touchDown() {
    const { victory } = this._air;
    this.airborne = false; this.height = 0; this._air = null;
    this._emit('land');
    if (victory) return this._enter('victory');
    if (this.state === 'stumble') return;
    if (this._slideQueued) { this._slideQueued = false; return this._enter('slide'); }
    this._enter(this.locomotion === 'idle' ? 'idle' : 'land');
  }

  update(dt) {
    if (!this.anim) return;
    dt = Math.min(dt, 1 / 20);              // survive tab switches and hitches
    this._t += dt;

    if (this._air) {
      const a = this._air, { jumpHeight: h, jumpDuration: T, fastDropSpeed } = this.config;
      a.t += dt;
      if (a.dropping) this.height = Math.max(0, this.height - fastDropSpeed * dt);
      else if (a.t > 0) this.height = 4 * h * Math.min(a.t / T, 1) * (1 - Math.min(a.t / T, 1));
      if ((a.dropping && this.height <= 0) || a.t >= T) this._touchDown();
    }
    if (this._shift) {
      const s = this._shift;
      s.t += dt;
      const u = THREE.MathUtils.clamp(s.t / s.dur, 0, 1);
      this.body.position.x = s.from + (s.to - s.from) * smooth(u);
      if (u >= 1) this._shift = null;
    }
    this.body.position.y = this.height;

    if (this._finished()) this._enter(this.locomotion);

    const native = this.anim.info[this.state]?.speed;
    const rate = native && this.speed != null ? THREE.MathUtils.clamp(this.speed / native, .7, 1.5) : 1;
    this.anim.update(dt, { rate, clipTime: this.anim.state === 'idle' ? null : this._clipTime() });
  }

  dispose() {
    this._loadToken++;
    this.anim?.dispose();
    this.anim = null;
    this.body.clear();
    if (this._ownsAssets) this.assets.dispose();
    this.removeFromParent();
  }
}
