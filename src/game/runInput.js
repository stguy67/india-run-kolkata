// Keyboard, swipe and on-screen button input for the run.
// Input is only live while a run is active, so it never fights the city explorer.

const SWIPE_PX = 40;

export class RunInput {
  constructor(canvas, actions) {
    this.canvas = canvas;
    this.actions = actions;           // { left, right, jump, slide }
    this.enabled = false;
    this.start = null;

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      this.start = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!this.enabled || !this.start || e.pointerId !== this.start.id) return;
      const dx = e.clientX - this.start.x;
      const dy = e.clientY - this.start.y;
      this.start = null;
      this._swipe(dx, dy);
    });
    canvas.addEventListener('pointercancel', () => { this.start = null; });

    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.repeat) return;
      const map = {
        arrowleft: 'left', a: 'left',
        arrowright: 'right', d: 'right',
        arrowup: 'jump', w: 'jump', ' ': 'jump',
        arrowdown: 'slide', s: 'slide',
      };
      const action = map[e.key.toLowerCase()];
      if (!action) return;
      e.preventDefault();
      this.actions[action]();
    });
  }

  _swipe(dx, dy) {
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (Math.max(ax, ay) < SWIPE_PX) return;
    if (ax > ay) this.actions[dx < 0 ? 'left' : 'right']();
    else this.actions[dy < 0 ? 'jump' : 'slide']();
  }

  /** Bind on-screen buttons. Each fires on press, so it is responsive. */
  bindButtons(buttons) {
    for (const [el, action] of buttons) {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.enabled) this.actions[action]();
      });
    }
  }

  enable() { this.enabled = true; }
  disable() { this.enabled = false; this.start = null; }
}
