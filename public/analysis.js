// Spin or Stay — shared design + analysis code (used by the game and the results page)
// All wheels are described in 20ths: {top, mid, none} with top+mid+none = 20.

const SOS = (() => {
  const CONTEXTS = ["plain", "nothing", "middle", "top"];
  const CONTEXT_LABEL = {
    plain: "Plain",
    nothing: "+ Nothing mixed in",
    middle: "+ Middle prize mixed in",
    top: "+ Top prize mixed in",
  };
  const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9]; // k: top-prize chance in the plain risky wheel, in tenths

  // The plain pair is: SAFE = middle prize for sure, RISKY = k/10 top prize, rest nothing.
  // Every other context is a 50-50 mixture of the plain pair with the same extra prize
  // (Herstein-Milnor Axiom 3 setup): 1/2·SAFE + 1/2·c  vs  1/2·RISKY + 1/2·c.
  function pair(context, k) {
    const safe = { top: 0, mid: 20, none: 0 };
    const risky = { top: 2 * k, mid: 0, none: 20 - 2 * k };
    if (context === "plain") return { safe, risky };
    const half = (w) => ({ top: w.top / 2, mid: w.mid / 2, none: w.none / 2 });
    const extra = context === "nothing" ? { none: 10 } : context === "middle" ? { mid: 10 } : { top: 10 };
    const add = (w) => ({ top: w.top + (extra.top || 0), mid: w.mid + (extra.mid || 0), none: w.none + (extra.none || 0) });
    return { safe: add(half(safe)), risky: add(half(risky)) };
  }

  // Attention / theory checks. "a" is the option the theory says to pick.
  const CHECKS = [
    { id: "more-top-chance", theorem: "Theorem 4", a: { top: 12, mid: 0, none: 8 }, b: { top: 8, mid: 0, none: 12 } },
    { id: "mix-beats-middle", theorem: "Theorem 3", a: { top: 10, mid: 10, none: 0 }, b: { top: 0, mid: 20, none: 0 } },
    { id: "middle-beats-mix", theorem: "Theorem 3", a: { top: 0, mid: 20, none: 0 }, b: { top: 0, mid: 10, none: 10 } },
    { id: "top-beats-mix", theorem: "Theorem 3", a: { top: 20, mid: 0, none: 0 }, b: { top: 14, mid: 6, none: 0 } },
  ];

  function shuffle(a, rnd = Math.random) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Build the 76-round sequence: block 1 = 36 main + 2 checks, block 2 = same 36 with sides swapped + 2 checks.
  function buildTrials(rnd = Math.random) {
    const main = [];
    for (const c of CONTEXTS) for (const k of LEVELS) main.push({ context: c, k, riskySide1: rnd() < 0.5 ? "left" : "right" });
    const mk = (m, block) => {
      const { safe, risky } = pair(m.context, m.k);
      const riskySide = block === 1 ? m.riskySide1 : m.riskySide1 === "left" ? "right" : "left";
      return {
        type: "main", block, context: m.context, k: m.k, riskySide,
        left: riskySide === "left" ? risky : safe,
        right: riskySide === "left" ? safe : risky,
      };
    };
    const mkCheck = (ch, block) => {
      const aLeft = rnd() < 0.5;
      return { type: "check", block, checkId: ch.id, theorem: ch.theorem, correctSide: aLeft ? "left" : "right", left: aLeft ? ch.a : ch.b, right: aLeft ? ch.b : ch.a };
    };
    const b1 = shuffle([...main.map((m) => mk(m, 1)), mkCheck(CHECKS[0], 1), mkCheck(CHECKS[1], 1)], rnd);
    const b2 = shuffle([...main.map((m) => mk(m, 2)), mkCheck(CHECKS[2], 2), mkCheck(CHECKS[3], 2)], rnd);
    return [...b1, ...b2].map((t, i) => ({ ...t, trialNumber: i + 1 }));
  }

  // ---------- analysis ----------
  // Fit a switch point to (k, choseRisky) data: predicted "risky" iff k > t, for t = 0..9.
  // Returns the switch point in % (midpoint between levels), errors, and whether it is censored.
  function fitSwitch(points) {
    let best = Infinity, bestTs = [];
    for (let t = 0; t <= 9; t++) {
      let err = 0;
      for (const p of points) if ((p.k > t) !== p.choseRisky) err++;
      if (err < best) { best = err; bestTs = [t]; } else if (err === best) bestTs.push(t);
    }
    const t = bestTs.reduce((a, b) => a + b, 0) / bestTs.length;
    return {
      switchPct: (t + 0.5) * 10,
      errors: best,
      n: points.length,
      accuracy: points.length ? 1 - best / points.length : NaN,
      censored: bestTs.every((x) => x === 0) ? "always-risky" : bestTs.every((x) => x === 9) ? "always-safe" : null,
    };
  }

  function analyseParticipant(s) {
    const main = (s.trials || []).filter((t) => t.type === "main");
    const checks = (s.trials || []).filter((t) => t.type === "check");
    const byCtx = {};
    for (const c of CONTEXTS) byCtx[c] = fitSwitch(main.filter((t) => t.context === c).map((t) => ({ k: t.k, choseRisky: t.choseRisky })));
    const single = fitSwitch(main.map((t) => ({ k: t.k, choseRisky: t.choseRisky })));
    const perCtxErrors = CONTEXTS.reduce((a, c) => a + byCtx[c].errors, 0);

    // Out-of-sample: predict the three mixed contexts using only the plain switch point.
    const tPlain = byCtx.plain.switchPct / 10 - 0.5;
    const others = main.filter((t) => t.context !== "plain");
    const oosHits = others.filter((t) => (t.k > tPlain) === t.choseRisky).length;

    // Self-consistency: same pair seen twice.
    const key = (t) => t.context + ":" + t.k;
    const first = new Map();
    let agree = 0, pairs = 0;
    for (const t of main) {
      if (first.has(key(t))) { pairs++; if (first.get(key(t)) === t.choseRisky) agree++; }
      else first.set(key(t), t.choseRisky);
    }

    // Response time vs distance from own switch point (plain-context switch).
    const rtByDist = main.map((t) => ({ dist: Math.abs(t.k * 10 - byCtx[t.context].switchPct), rt: t.rt }));

    return {
      id: s.participantId,
      nickname: s.nickname || "",
      topPrize: s.topPrize, middlePrize: s.middlePrize,
      utilityMiddle: byCtx.plain.switchPct / 100,
      byCtx,
      shift: Object.fromEntries(CONTEXTS.map((c) => [c, byCtx[c].switchPct - byCtx.plain.switchPct])),
      oneNumberFit: single.accuracy,
      perContextFit: main.length ? 1 - perCtxErrors / main.length : NaN,
      plainPredictsOthers: others.length ? oosHits / others.length : NaN,
      consistency: pairs ? agree / pairs : NaN,
      checksPassed: checks.filter((t) => t.correct).length,
      checksTotal: checks.length,
      rtByDist,
      usable: !byCtx.plain.censored,
    };
  }

  // Class-level: % choosing the risky wheel at each level, per context.
  function choiceCurves(subs) {
    const out = {};
    for (const c of CONTEXTS) {
      out[c] = LEVELS.map((k) => {
        let n = 0, r = 0;
        for (const s of subs) for (const t of s.trials || []) if (t.type === "main" && t.context === c && t.k === k) { n++; if (t.choseRisky) r++; }
        return { k, pct: n ? (100 * r) / n : null, n };
      });
    }
    return out;
  }

  // Two-sided sign test (binomial, p = 0.5)
  function signTest(down, up) {
    const n = down + up;
    if (!n) return 1;
    const m = Math.min(down, up);
    const logC = (n, k) => { let s = 0; for (let i = 1; i <= k; i++) s += Math.log((n - k + i) / i); return s; };
    let p = 0;
    for (let i = 0; i <= m; i++) p += Math.exp(logC(n, i) - n * Math.LN2);
    return Math.min(1, 2 * p);
  }

  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
  const sd = (a) => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  const median = (a) => { if (!a.length) return NaN; const b = [...a].sort((x, y) => x - y); const h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; };

  // ---------- simulation (for rehearsing the results page; clearly labelled as demo) ----------
  function simulate(n = 24, seed = 7) {
    let s = seed;
    const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const subs = [];
    for (let i = 0; i < n; i++) {
      const v = 0.2 + 0.6 * rnd(); // utility of middle prize
      const certainty = rnd() < 0.55 ? 0.08 + 0.1 * rnd() : 0; // some people get a certainty bonus
      const noise = 0.03 + 0.05 * rnd();
      const trials = buildTrials(rnd).map((t) => {
        const val = (w) => (w.top + v * w.mid) / 20 + (w.mid === 20 || w.top === 20 ? certainty : 0);
        const dl = val(t.left) - val(t.right);
        const pLeft = 1 / (1 + Math.exp(-dl / noise));
        const chosenSide = rnd() < pLeft ? "left" : "right";
        const rt = Math.round(900 + 2200 * Math.exp(-Math.abs(dl) / 0.08) + 500 * rnd());
        return t.type === "main"
          ? { ...t, chosenSide, choseRisky: chosenSide === t.riskySide, rt }
          : { ...t, chosenSide, correct: chosenSide === t.correctSide, rt };
      });
      subs.push({ participantId: "demo-" + i, nickname: "Demo " + (i + 1), topPrize: "Weekend trip away", middlePrize: "Fancy dinner", trials });
    }
    return subs;
  }

  return { CONTEXTS, CONTEXT_LABEL, LEVELS, pair, CHECKS, buildTrials, fitSwitch, analyseParticipant, choiceCurves, signTest, mean, sd, median, simulate };
})();

if (typeof module !== "undefined") module.exports = SOS;
