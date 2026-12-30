/* ============================================================================
   feel.js · sound and celebration, shared by lessons, exams, review and packs.
   Sounds are synthesized, so there is nothing to download. Load it before
   site.js, which draws the mute button.
   ============================================================================ */
window.PEfeel = (function () {
  "use strict";
  const KEY = "pe-sound";
  let on = true;
  try { on = localStorage.getItem(KEY) !== "off"; } catch {}
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ------------------------------------------------------------- sound -- */
  let ctx;
  function audio() {
    // Before the first click, browsers hold sounds and then play them all at once.
    if (!on || navigator.userActivation?.hasBeenActive === false) return null;
    try {
      ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume();
      return ctx;
    } catch { return null; }
  }
  function note(ac, freq, delay, length, { type = "sine", gain = .07, to = freq } = {}) {
    const at = ac.currentTime + delay;
    const osc = ac.createOscillator(), amp = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(gain, at + .012);
    amp.gain.exponentialRampToValueAtTime(.0001, at + length);
    osc.connect(amp).connect(ac.destination);
    osc.start(at);
    osc.stop(at + length + .02);
  }
  // C major pentatonic, so any two notes in a run sound right together.
  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
  const chord = (ac, notes, gap, length) => notes.forEach((n, i) => note(ac, n, i * gap, length));
  const SOUNDS = {
    // `run` is how many were right in a row. Each one starts a step higher.
    right(ac, run = 1) {
      const i = Math.min(Math.max(run, 1), 6) - 1;
      note(ac, SCALE[i], 0, .14);
      note(ac, SCALE[i + 2], .08, .26);
    },
    wrong(ac) { note(ac, 233, 0, .24, { type: "triangle", to: 175 }); },
    finish(ac) { chord(ac, [523.25, 659.25, 783.99, 1046.5], .1, .5); },
    tear(ac) {
      const size = ac.sampleRate * .32, buffer = ac.createBuffer(1, size, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / size);
      const src = ac.createBufferSource(), band = ac.createBiquadFilter(), amp = ac.createGain();
      src.buffer = buffer;
      band.type = "bandpass";
      band.frequency.setValueAtTime(1400, ac.currentTime);
      band.frequency.linearRampToValueAtTime(4200, ac.currentTime + .3);
      amp.gain.value = .09;
      src.connect(band).connect(amp).connect(ac.destination);
      src.start();
    },
    Common(ac) { chord(ac, [523.25, 783.99], .08, .3); },
    Uncommon(ac) { chord(ac, [523.25, 659.25, 880], .08, .4); },
    Rare(ac) { chord(ac, [523.25, 659.25, 783.99, 1046.5, 1318.5], .08, .7); },
  };
  function sound(name, detail) {
    const ac = audio();
    if (ac) SOUNDS[name]?.(ac, detail);
  }

  /* ---------------------------------------------------------- confetti -- */
  // One short burst. A popover puts it above open dialogs without blocking them.
  const COLORS = ["#00aed6", "#7fdcee", "#64af4c", "#eec448", "#ffffff"];
  let clearing;
  function confetti(count = 90) {
    if (calm() || !HTMLElement.prototype.showPopover) return;
    clearing?.();
    const canvas = document.createElement("canvas");
    canvas.className = "confetti";
    canvas.popover = "manual";
    canvas.setAttribute("aria-hidden", "true");
    document.body.append(canvas);
    canvas.showPopover();
    const scale = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight;
    canvas.width = w * scale;
    canvas.height = h * scale;
    const g = canvas.getContext("2d");
    g.scale(scale, scale);
    const bits = Array.from({ length: count }, (_, i) => {
      const left = i % 2, angle = (left ? -60 : -120) * Math.PI / 180 + (Math.random() - .5) * .8;
      const speed = (.55 + Math.random() * .6) * Math.min(h, 900) * 1.15;
      return { x: left ? -10 : w + 10, y: h * .72, vx: Math.cos(angle) * speed * (w < 600 ? .5 : 1), vy: Math.sin(angle) * speed,
        spin: Math.random() * 9, size: 5 + Math.random() * 5, color: COLORS[i % COLORS.length] };
    });
    let frame, last = performance.now();
    const end = last + 2200;
    clearing = () => { cancelAnimationFrame(frame); canvas.remove(); clearing = null; };
    const draw = (now) => {
      // A background tab resumes with one huge step. Cap it.
      const dt = Math.min(.04, (now - last) / 1000);
      last = now;
      if (now > end) return clearing();
      g.clearRect(0, 0, w, h);
      g.globalAlpha = Math.min(1, (end - now) / 500);
      for (const b of bits) {
        b.vy += 900 * dt;
        b.vx *= 1 - .9 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        g.save();
        g.translate(b.x, b.y);
        g.rotate(b.spin + now / 260);
        g.fillStyle = b.color;
        g.fillRect(-b.size / 2, -b.size / 4 * Math.abs(Math.cos(now / 140 + b.spin)), b.size, b.size / 2);
        g.restore();
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
  }

  /* -------------------------------------------------------------- mute -- */
  function paint() {
    document.querySelectorAll(".sound-toggle").forEach((b) => {
      b.setAttribute("aria-pressed", String(on));
      b.title = on ? "Turn sound off" : "Turn sound on";
    });
  }
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".sound-toggle")) return;
    on = !on;
    try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {}
    paint();
    if (on) sound("right");
  });

  return { sound, confetti, paint, calm };
})();
