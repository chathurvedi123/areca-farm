// Small dependency-free LSTM for one-step log-price forecasting.
// Kept deliberately compact so the model can train in the Node service.
const LOOKBACK = 12;
const HIDDEN = 4;
const EPOCHS = 6;
const MAX_SAMPLES = 80;

const sigmoid = (x) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, x))));
const clamp = (x, min = -3, max = 3) => Math.max(min, Math.min(max, x));

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function createModel(values) {
  const mean = values.reduce((sum, x) => sum + x, 0) / values.length;
  const variance = values.reduce((sum, x) => sum + (x - mean) ** 2, 0) / values.length;
  const scale = Math.sqrt(variance) || 1;
  const random = rng(values.length * 7919 + Math.round(mean * 100000));
  const W = Array.from({ length: 4 }, () => new Float64Array(HIDDEN));
  const U = Array.from({ length: 4 }, () => Array.from({ length: HIDDEN }, () => new Float64Array(HIDDEN)));
  const b = Array.from({ length: 4 }, () => new Float64Array(HIDDEN));
  for (let gate = 0; gate < 4; gate++) {
    for (let j = 0; j < HIDDEN; j++) {
      W[gate][j] = (random() - 0.5) * 0.3;
      b[gate][j] = gate === 1 ? 1 : 0; // retain memory at the start of training
      for (let k = 0; k < HIDDEN; k++) U[gate][j][k] = (random() - 0.5) * 0.3;
    }
  }
  return {
    mean,
    scale,
    W,
    U,
    b,
    outW: Float64Array.from({ length: HIDDEN }, () => (random() - 0.5) * 0.1),
    outB: 0,
  };
}

function forwardStep(model, x, hPrev, cPrev) {
  const gates = Array.from({ length: 4 }, () => new Float64Array(HIDDEN));
  for (let gate = 0; gate < 4; gate++) {
    for (let j = 0; j < HIDDEN; j++) {
      let a = model.b[gate][j] + model.W[gate][j] * x;
      for (let k = 0; k < HIDDEN; k++) a += model.U[gate][j][k] * hPrev[k];
      gates[gate][j] = gate === 2 ? Math.tanh(a) : sigmoid(a);
    }
  }
  const c = new Float64Array(HIDDEN);
  const h = new Float64Array(HIDDEN);
  let y = model.outB;
  for (let j = 0; j < HIDDEN; j++) {
    c[j] = gates[1][j] * cPrev[j] + gates[0][j] * gates[2][j];
    h[j] = gates[3][j] * Math.tanh(c[j]);
    y += model.outW[j] * h[j];
  }
  return { h, c, y, gates, hPrev, cPrev, x };
}

function trainSample(model, inputs, target) {
  let h = new Float64Array(HIDDEN);
  let c = new Float64Array(HIDDEN);
  const steps = [];
  for (const x of inputs) {
    const step = forwardStep(model, x, h, c);
    steps.push(step);
    h = step.h;
    c = step.c;
  }

  const output = steps[steps.length - 1].y;
  let dh = new Float64Array(HIDDEN);
  const gradOut = new Float64Array(HIDDEN);
  const dy = clamp(output - target, -2, 2);
  for (let j = 0; j < HIDDEN; j++) {
    gradOut[j] = dy * h[j];
    dh[j] = dy * model.outW[j];
  }

  const gradW = Array.from({ length: 4 }, () => new Float64Array(HIDDEN));
  const gradU = Array.from({ length: 4 }, () => Array.from({ length: HIDDEN }, () => new Float64Array(HIDDEN)));
  const gradB = Array.from({ length: 4 }, () => new Float64Array(HIDDEN));
  let dcNext = new Float64Array(HIDDEN);

  for (let t = steps.length - 1; t >= 0; t--) {
    const step = steps[t];
    const [iGate, fGate, gGate, oGate] = step.gates;
    const da = Array.from({ length: 4 }, () => new Float64Array(HIDDEN));
    const dhPrev = new Float64Array(HIDDEN);
    const dcPrev = new Float64Array(HIDDEN);
    for (let j = 0; j < HIDDEN; j++) {
      const tanhC = Math.tanh(step.c[j]);
      const dO = dh[j] * tanhC;
      const dC = dh[j] * oGate[j] * (1 - tanhC * tanhC) + dcNext[j];
      const dI = dC * gGate[j];
      const dF = dC * step.cPrev[j];
      const dG = dC * iGate[j];
      dcPrev[j] = dC * fGate[j];
      da[0][j] = dI * iGate[j] * (1 - iGate[j]);
      da[1][j] = dF * fGate[j] * (1 - fGate[j]);
      da[2][j] = dG * (1 - gGate[j] * gGate[j]);
      da[3][j] = dO * oGate[j] * (1 - oGate[j]);
    }
    for (let gate = 0; gate < 4; gate++) {
      for (let j = 0; j < HIDDEN; j++) {
        gradW[gate][j] += da[gate][j] * step.x;
        gradB[gate][j] += da[gate][j];
        for (let k = 0; k < HIDDEN; k++) {
          gradU[gate][j][k] += da[gate][j] * step.hPrev[k];
          dhPrev[k] += model.U[gate][j][k] * da[gate][j];
        }
      }
    }
    dh = dhPrev;
    dcNext = dcPrev;
  }

  const rate = 0.008;
  model.outB -= rate * dy;
  for (let j = 0; j < HIDDEN; j++) model.outW[j] -= rate * clamp(gradOut[j]);
  for (let gate = 0; gate < 4; gate++) {
    for (let j = 0; j < HIDDEN; j++) {
      model.W[gate][j] -= rate * clamp(gradW[gate][j]);
      model.b[gate][j] -= rate * clamp(gradB[gate][j]);
      for (let k = 0; k < HIDDEN; k++) model.U[gate][j][k] -= rate * clamp(gradU[gate][j][k]);
    }
  }
}

function train(logPrices) {
  if (!Array.isArray(logPrices) && !ArrayBuffer.isView(logPrices)) return null;
  if (logPrices.length < LOOKBACK + 80) return null;
  const model = createModel(logPrices);
  const normalized = Array.from(logPrices, (value) => clamp((value - model.mean) / model.scale, -3, 3));
  const available = normalized.length - LOOKBACK;
  const count = Math.min(MAX_SAMPLES, available);
  const targets = Array.from({ length: count }, (_, i) => LOOKBACK + Math.floor((available - 1) * i / Math.max(1, count - 1)));
  const random = rng(normalized.length * 3571 + Math.round(model.mean * 10000));

  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    for (let i = targets.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [targets[i], targets[j]] = [targets[j], targets[i]];
    }
    for (const t of targets) trainSample(model, normalized.slice(t - LOOKBACK, t), normalized[t]);
  }
  return model;
}

function predictLog(model, history, horizon) {
  if (!model || !history?.length || horizon < 1) return null;
  let h = new Float64Array(HIDDEN);
  let c = new Float64Array(HIDDEN);
  const normalized = Array.from(history, (value) => clamp((value - model.mean) / model.scale, -3, 3));
  const recent = normalized.slice(-LOOKBACK);
  let next = 0;
  for (const x of recent) {
    const step = forwardStep(model, x, h, c);
    h = step.h;
    c = step.c;
    next = step.y;
  }
  for (let i = 1; i < horizon; i++) {
    const step = forwardStep(model, clamp(next), h, c);
    h = step.h;
    c = step.c;
    next = step.y;
  }
  return model.mean + model.scale * clamp(next);
}

function serialize(model) {
  if (!model) return null;
  return {
    mean: model.mean,
    scale: model.scale,
    W: model.W.map((row) => Array.from(row)),
    U: model.U.map((gate) => gate.map((row) => Array.from(row))),
    b: model.b.map((row) => Array.from(row)),
    outW: Array.from(model.outW),
    outB: model.outB,
  };
}

function deserialize(data) {
  if (!data) return null;
  return {
    mean: data.mean,
    scale: data.scale,
    W: data.W.map((row) => Float64Array.from(row)),
    U: data.U.map((gate) => gate.map((row) => Float64Array.from(row))),
    b: data.b.map((row) => Float64Array.from(row)),
    outW: Float64Array.from(data.outW),
    outB: data.outB,
  };
}

module.exports = { train, predictLog, serialize, deserialize };
