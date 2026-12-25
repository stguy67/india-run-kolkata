import * as THREE from 'three';

export const LOCOMOTION = ['idle', 'run', 'sprint'];
export const ACTIONS = ['jump', 'land', 'slide', 'dodgeLeft', 'dodgeRight', 'stumble'];

/** Seconds to blend INTO a state. */
const FADE = { idle: .28, run: .18, sprint: .22, jump: .09, land: .07, slide: .12, dodgeLeft: .09, dodgeRight: .09, stumble: .09, victory: .3 };

/**
 * Owns the AnimationMixer. Clip time and blend weight are set explicitly every frame,
 * so an interrupted crossfade continues from the current mix and never snaps.
 */
export class AnimationController {
  constructor(model, clips, info) {
    this.mixer = new THREE.AnimationMixer(model);
    this.info = info;
    this.slots = {};                                      // state -> two actions, so a state can restart smoothly
    this.duration = {};
    for (const [name, clip] of Object.entries(clips)) {
      this.duration[name] = clip.duration;
      this.slots[name] = [clip, clip.clone()].map((c) => {
        const action = this.mixer.clipAction(c);
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.play();
        action.setEffectiveWeight(0);
        return { action, weight: 0, time: 0, name };
      });
    }
    this.state = 'idle';
    this.current = this.slots.idle[0];
    this.current.weight = 1;
    this.phase = 0;                                       // shared run/sprint cycle so their feet stay in sync
    this.fade = FADE.idle;
    this._apply();
  }

  /** Switch to `name`. `time` is the clip time to start from (one-shots). */
  play(name, { fade = FADE[name], time = 0, restart = true } = {}) {
    if (name === this.state && !restart) return;
    const [a, b] = this.slots[name];
    let slot;
    if (LOCOMOTION.includes(name) || name === 'victory') slot = a;
    else slot = a.weight <= b.weight ? a : b;
    if (name === 'victory' && slot.weight === 0) slot.time = 0;
    else if (!LOCOMOTION.includes(name)) slot.time = time;
    this.current = slot;
    this.state = name;
    this.fade = Math.max(fade, 1e-3);
  }

  /** @param {number} dt  @param {{rate:number, clipTime:(number|null)}} opts */
  update(dt, { rate = 1, clipTime = null } = {}) {
    const name = this.state;
    if (name === 'run' || name === 'sprint') this.phase = (this.phase + dt * rate / this.duration[name]) % 1;
    for (const [n, [s]] of Object.entries(this.slots)) {
      if (n === 'run' || n === 'sprint') s.time = this.phase * this.duration[n];
      else if (n === 'idle' && s.weight > 0) s.time = (s.time + dt) % this.duration.idle;
      else if (n === 'victory' && s.weight > 0) s.time = (s.time + dt) % this.duration.victory;
    }
    if (ACTIONS.includes(name)) {
      const end = this.duration[name];
      this.current.time = Math.min(clipTime ?? this.current.time + dt, end - 1e-4);
    }
    // move weight toward the current slot and keep the total at exactly 1
    const all = Object.values(this.slots).flat();
    const w = Math.min(1, this.current.weight + dt / this.fade);
    const rest = all.reduce((sum, s) => sum + (s === this.current ? 0 : s.weight), 0);
    const scale = rest > 0 ? (1 - w) / rest : 0;
    for (const s of all) s.weight = s === this.current ? (rest > 0 ? w : 1) : s.weight * scale;
    this._apply();
  }

  _apply() {
    for (const s of Object.values(this.slots).flat()) {
      s.action.enabled = s.weight > 1e-4;
      s.action.setEffectiveWeight(s.weight);
      s.action.time = s.time;
    }
    this.mixer.update(0);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}
