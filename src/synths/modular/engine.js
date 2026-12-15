// The audio side of /synths/modular: an AudioContext with every rack module built as a Web Audio subgraph, and cables
// as connections between their jacks. A cable that closes a loop goes through a DelayNode, as Web Audio needs.
import workletUrl from './modular.worklet.js?worker&url';
import { MODULES } from './modules.js';
import { RACK_MODULES, closesLoop, cableId, jackSpec } from './rack.js';
import { noiseBuffer } from './dsp.js';

export class ModularEngine {
  /** onState(moduleId, state): lights from the worklets. */
  constructor({ onState = () => {} } = {}) { this.onState = onState; this.mods = new Map(); this.links = new Map(); this.ready = null; }

  /**
   * Starts audio (call from a user gesture) and builds the rack with `patch` ({params, cables}). `context` may be an
   * OfflineAudioContext, to render a patch without playing it (the patch checks in tools and tests).
   */
  start(patch, context) {
    if (this.ready) return this.ready;
    const ctx = this.ctx = context ?? new AudioContext({ latencyHint: 'interactive' });
    this.ready = (async () => {
      await Promise.all([context ? null : ctx.resume(), ctx.audioWorklet.addModule(workletUrl)]);
      const limiter = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.1 });
      this.master = new GainNode(ctx, { gain: 1 }); this.master.connect(limiter).connect(ctx.destination);
      this.noise = [false, true].map(pink => { const b = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate); b.copyToChannel(noiseBuffer(b.length, pink), 0); return b; });
      for (const { id, type } of RACK_MODULES) this.build(id, type, patch.params[id]);
      for (const c of patch.cables) this.connect(c, patch.cables);
    })();
    return this.ready;
  }

  build(id, type, params) {
    const ctx = this.ctx, nodes = [], ins = {}, outs = {}, onState = this.onState;
    const keep = n => { nodes.push(n); return n; };
    const h = {
      ctx, master: this.master,
      gain: g => keep(new GainNode(ctx, { gain: g, channelCount: 1, channelCountMode: 'explicit' })),
      constant: v => { const c = keep(new ConstantSourceNode(ctx, { offset: v })); c.start(); return c; },
      biquad: (type, frequency, Q) => keep(new BiquadFilterNode(ctx, { type, frequency, Q })),
      merger: () => keep(new ChannelMergerNode(ctx, { numberOfInputs: 2 })),
      noise: pink => { const s = keep(new AudioBufferSourceNode(ctx, { buffer: this.noise[pink ? 1 : 0], loop: true })); s.start(0, Math.random() * 4); return s; },
      worklet: (name, nIn, nOut, processorOptions) => {
        const n = keep(new AudioWorkletNode(ctx, name, { numberOfInputs: nIn, numberOfOutputs: nOut, outputChannelCount: Array(nOut).fill(1), channelCount: 1, channelCountMode: 'explicit', processorOptions }));
        n.port.onmessage = e => { if (e.data.state) onState(id, e.data.state); };
        return n;
      },
      // an input jack: its own gain node (so each cable can be undone on its own), feeding `into` at `index`
      inlet: (jack, into, index = 0) => { const g = h.gain(1); if (into) g.connect(into, 0, index); ins[jack] = g; return g; },
      outlet: (jack, from, index = 0) => { const g = h.gain(1); from.connect(g, index, 0); outs[jack] = g; return g; },
      mult: (jack, node) => { ins[jack] = node; outs[jack] = node; },
      param: (p, v) => p.setTargetAtTime(v, ctx.currentTime, 0.005),
      state: s => onState(id, s),
    };
    const api = MODULES[type].build(h, params ?? {}) ?? {};
    this.mods.set(id, { type, ins, outs, nodes, api });
  }

  set(id, params) { this.mods.get(id)?.api.set?.(params); }
  action(id, a) { this.mods.get(id)?.api.action?.(a); }
  keys(id = 'kbd') { return this.mods.get(id)?.api.keys; }

  /** Joins a cable; `all` is the full cable list including it (to tell whether it closes a loop). */
  connect(c, all) {
    const from = this.mods.get(c.from.m)?.outs[c.from.j], to = this.mods.get(c.to.m)?.ins[c.to.j];
    if (!from || !to || this.links.has(cableId(c))) return;
    const others = all.filter(x => cableId(x) !== cableId(c));
    let delay = null;
    if (closesLoop(others, c.from.m, c.to.m)) { delay = new DelayNode(this.ctx, { delayTime: 0, maxDelayTime: 0.01 }); from.connect(delay).connect(to); }
    else from.connect(to);
    this.links.set(cableId(c), { from, to, delay });
    this.patched(c.to, true);
  }

  disconnect(c, remaining) {
    const l = this.links.get(cableId(c)); if (!l) return;
    if (l.delay) { l.from.disconnect(l.delay); l.delay.disconnect(); } else l.from.disconnect(l.to);
    this.links.delete(cableId(c));
    if (!remaining.some(x => x.to.m === c.to.m && x.to.j === c.to.j)) this.patched(c.to, false);
  }

  patched(end, on) { if (jackSpec(end.m, end.j)?.dir === 'in') this.mods.get(end.m)?.api.patched?.(end.j, on); }

  /** Brings the cables in line with `cables`. */
  sync(cables) {
    if (!this.ctx) return;
    const want = new Set(cables.map(cableId));
    for (const [idKey] of [...this.links]) if (!want.has(idKey)) {
      const [f, t] = idKey.split('>'), [fm, fj] = f.split('.'), [tm, tj] = t.split('.');
      this.disconnect({ from: { m: fm, j: fj }, to: { m: tm, j: tj } }, cables);
    }
    for (const c of cables) this.connect(c, cables);
  }

  suspend() { return this.ctx?.suspend(); }
  resume() { return this.ctx?.resume(); }
  close() { this.ctx?.close(); this.ctx = null; this.ready = null; this.mods.clear(); this.links.clear(); }
}
