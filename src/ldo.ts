// Linear regulator (LDO) thermal calculator (/tools/ldo-thermal/). Pure functions, no DOM.
//
// A linear regulator turns the difference between its input and output voltage into heat, plus the
// ground-pin current it draws from the input:
//   P = (Vin - Vout) · Iout + Vin · Ignd
//   Tj = Ta + P · RthJA
// The load current is Iout and the ground-pin (quiescent) current is Ignd; the input current is
// Iout + Ignd, which is why Vin · Ignd, not (Vin - Vout) · Ignd, is the ground-current heat.
//
// Two corners matter and they are opposite:
// - Heat is worst at the highest input and the LOWEST output: Vin,max and Vout,min = Vout · (1 - tol).
// - Dropout is worst at the lowest input and the HIGHEST output: Vin,min against Vout,max + Vdo,max.
// The nominal result (Vin and Vout as entered) is shown beside the worst case.
//
// Limits are solved from the same equation: the largest power the part can dissipate at an ambient,
// P,max = (Tj,max - Ta) / RthJA; the largest load current at the worst-case corner (counting
// Vin,max · Ignd); the largest RthJA and ambient for the worst-case power. Each is given against the
// rated Tj,max and against a design target Tj,max minus a margin.
//
// Bench check (JEDEC JESD51-12): Tj = Tcase,top + P · ΨJT, with the case thermocouple on the top
// center of the package. ΨJT is much smaller than RthJC (from a few to a few tens of °C/W depending
// on the package) because most heat leaves the part through the board, so the case reads close to Tj.
//
// Test vectors (checked by scripts/test-ldo.ts in the site repository): hand-worked numbers for each
// preset, the opposite corners, the zero-current and zero-dropout edges, the derating curve, and ΨJT.

export type VinMode = 'range' | 'tol';

export interface LdoInputs {
  vinMode: VinMode;
  vinNom: number; // V
  vinMin: number; // V, used when vinMode is 'range'
  vinMax: number; // V, used when vinMode is 'range'
  vinTolPct: number; // ±%, used when vinMode is 'tol'
  voutNom: number; // V
  voutTolPct: number; // ±% output accuracy
  ioutMa: number; // continuous load current, mA
  ioutPeakMa: number; // peak or burst load current, mA (NaN: none)
  igndMa: number; // ground-pin (quiescent) current at the load, mA
  vdoMaxV: number; // maximum dropout voltage at full load and hot, V (NaN: skip the dropout check)
  taC: number; // ambient temperature around the board, °C
  rthJa: number; // junction-to-ambient thermal resistance, °C/W
  tjMaxC: number; // maximum rated junction temperature, °C
  marginC: number; // design margin below Tj,max, °C
  psiJt: number; // junction-to-top-of-case characterization parameter, °C/W (NaN: no bench check)
  tCaseTopC: number; // measured temperature at the top center of the package, °C (NaN: no bench check)
}

/** USB-C 5 V to 3.3 V at 250 mA in a SOT-223. */
export const defaultLdo: LdoInputs = {
  vinMode: 'range',
  vinNom: 5.0,
  vinMin: 4.75,
  vinMax: 5.5,
  vinTolPct: 5,
  voutNom: 3.3,
  voutTolPct: 2,
  ioutMa: 250,
  ioutPeakMa: NaN,
  igndMa: 1,
  vdoMaxV: 0.35,
  taC: 40,
  rthJa: 65,
  tjMaxC: 125,
  marginC: 20,
  psiJt: NaN,
  tCaseTopC: NaN,
};

export interface LdoPreset {
  id: string;
  label: string;
  /** What the preset is there to show. */
  shows: string;
  inputs: LdoInputs;
}

export const presets: LdoPreset[] = [
  {
    id: 'usbc-sot223',
    label: 'USB-C 5 V to 3.3 V, SOT-223',
    shows: '250 mA through a SOT-223 at 65 °C/W: comfortable.',
    inputs: { ...defaultLdo },
  },
  {
    id: 'usbc-sot23-5',
    label: 'USB-C 5 V to 3.3 V, SOT-23-5',
    shows: '200 mA through a SOT-23-5 at 200 °C/W: a tiny package runs hot.',
    inputs: { ...defaultLdo, ioutMa: 200, igndMa: 0.1, vdoMaxV: 0.3, rthJa: 200 },
  },
  {
    id: 'liion-sot23-5',
    label: '1S Li-ion 3.0 to 4.2 V to 3.3 V, SOT-23-5',
    shows: '300 mA from a cell: warm at 4.2 V, and it drops out near 3.0 V.',
    inputs: { ...defaultLdo, vinNom: 3.7, vinMin: 3.0, vinMax: 4.2, ioutMa: 300, igndMa: 0.1, vdoMaxV: 0.3, rthJa: 200 },
  },
  {
    id: 'v12-dpak',
    label: '12 V ±5% to 3.3 V, DPAK',
    shows: '150 mA from 12 V (8.7 V drop nominal, 9.4 V worst case): hot even in a DPAK.',
    inputs: { ...defaultLdo, vinMode: 'tol', vinNom: 12, vinTolPct: 5, ioutMa: 150, igndMa: 5, vdoMaxV: 1.1, rthJa: 45 },
  },
];

/** The input range actually used: as entered, or the nominal with its tolerance. */
export function vinRange(i: LdoInputs): { vinMin: number; vinNom: number; vinMax: number } {
  if (i.vinMode === 'tol') {
    const t = i.vinTolPct / 100;
    return { vinMin: i.vinNom * (1 - t), vinNom: i.vinNom, vinMax: i.vinNom * (1 + t) };
  }
  return { vinMin: i.vinMin, vinNom: i.vinNom, vinMax: i.vinMax };
}

export const voutMinOf = (i: LdoInputs) => i.voutNom * (1 - i.voutTolPct / 100);
export const voutMaxOf = (i: LdoInputs) => i.voutNom * (1 + i.voutTolPct / 100);
/** The design target for the junction, °C. */
export const tjTargetOf = (i: LdoInputs) => i.tjMaxC - i.marginC;

/** Power in W for a load current in mA at an input and output voltage. */
export const powerW = (vin: number, vout: number, ioutMa: number, igndMa: number) =>
  ((vin - vout) * ioutMa + vin * igndMa) / 1000;

/** The largest load current, mA, that keeps the power at or under pMaxW (0 when the ground current alone is too much). */
export const currentFor = (pMaxW: number, vin: number, vout: number, igndMa: number) =>
  Math.max(0, (pMaxW * 1000 - vin * igndMa) / (vin - vout));

// ---- Validation ----------------------------------------------------------------------------------

type NumKey =
  | 'vinNom'
  | 'vinMin'
  | 'vinMax'
  | 'vinTolPct'
  | 'voutNom'
  | 'voutTolPct'
  | 'ioutMa'
  | 'ioutPeakMa'
  | 'igndMa'
  | 'vdoMaxV'
  | 'taC'
  | 'rthJa'
  | 'tjMaxC'
  | 'marginC'
  | 'psiJt'
  | 'tCaseTopC';
type Rule = 'positive' | 'nonNegative' | 'percent' | 'optionalPositive' | 'optionalNonNegative' | 'optionalTemp' | 'temp';
export const inputRules: Record<NumKey, Rule> = {
  vinNom: 'positive',
  vinMin: 'positive',
  vinMax: 'positive',
  vinTolPct: 'percent',
  voutNom: 'positive',
  voutTolPct: 'percent',
  ioutMa: 'nonNegative',
  ioutPeakMa: 'optionalPositive',
  igndMa: 'nonNegative',
  vdoMaxV: 'optionalNonNegative',
  taC: 'temp',
  rthJa: 'positive',
  tjMaxC: 'temp',
  marginC: 'nonNegative',
  psiJt: 'optionalPositive',
  tCaseTopC: 'optionalTemp',
};
/** Tolerances must be below this, %. */
export const MAX_TOL = 50;
/** Temperatures accepted, °C. */
export const TEMP = { min: -80, max: 300 };
/** Voltages accepted, V. */
export const MAX_V = 100;

export function meetsRule(rule: Rule, n: number): boolean {
  if (rule.startsWith('optional') && Number.isNaN(n)) return true;
  if (!Number.isFinite(n)) return false;
  if (rule === 'positive' || rule === 'optionalPositive') return n > 0;
  if (rule === 'nonNegative' || rule === 'optionalNonNegative') return n >= 0;
  if (rule === 'percent') return n >= 0 && n < MAX_TOL;
  return n >= TEMP.min && n <= TEMP.max;
}

/** Whether a numeric input is used by the current choices. */
export function inUse(i: LdoInputs, k: NumKey): boolean {
  if (k === 'vinMin' || k === 'vinMax') return i.vinMode === 'range';
  if (k === 'vinTolPct') return i.vinMode === 'tol';
  return true;
}

const labels: Record<NumKey, string> = {
  vinNom: 'Enter the nominal input voltage, above zero.',
  vinMin: 'Enter the minimum input voltage, above zero.',
  vinMax: 'Enter the maximum input voltage, above zero.',
  vinTolPct: `The input tolerance must be from 0 to under ${MAX_TOL}%.`,
  voutNom: 'Enter the output voltage, above zero.',
  voutTolPct: `The output accuracy must be from 0 to under ${MAX_TOL}%.`,
  ioutMa: 'The load current cannot be negative.',
  ioutPeakMa: 'The peak current must be above zero, or left empty.',
  igndMa: 'The ground-pin current cannot be negative.',
  vdoMaxV: 'The dropout voltage cannot be negative; leave it empty to skip the check.',
  taC: `The ambient temperature must be between ${TEMP.min} and ${TEMP.max} °C.`,
  rthJa: 'The thermal resistance must be above zero.',
  tjMaxC: `The maximum junction temperature must be between ${TEMP.min} and ${TEMP.max} °C.`,
  marginC: 'The margin cannot be negative.',
  psiJt: 'ΨJT must be above zero, or left empty.',
  tCaseTopC: `The case temperature must be between ${TEMP.min} and ${TEMP.max} °C, or left empty.`,
};

export function inputError(i: LdoInputs): string {
  for (const k of Object.keys(inputRules) as NumKey[]) {
    if (inUse(i, k) && !meetsRule(inputRules[k], i[k])) return labels[k];
  }
  for (const k of ['vinNom', 'vinMin', 'vinMax', 'voutNom'] as const) {
    if (inUse(i, k) && i[k] > MAX_V) return `Voltages above ${MAX_V} V are outside what this calculator covers.`;
  }
  if (i.vinMode === 'range') {
    if (i.vinMin > i.vinNom) return 'The minimum input voltage is above the nominal.';
    if (i.vinNom > i.vinMax) return 'The nominal input voltage is above the maximum.';
  }
  if (i.vinNom <= i.voutNom) return 'The nominal input voltage must be above the output voltage; a linear regulator can only step down.';
  if (!(i.taC < i.tjMaxC)) return 'The ambient temperature must be below the maximum junction temperature.';
  if (i.tjMaxC - i.marginC < TEMP.min) return 'The design target is below the temperature range this calculator covers.';
  if (Number.isFinite(i.ioutPeakMa) && i.ioutPeakMa < i.ioutMa) return 'The peak current is below the continuous current.';
  return '';
}

// ---- Calculation ---------------------------------------------------------------------------------

export interface DeratingPoint {
  ta: number; // °C
  iMaxRating: number; // mA, worst-case corner, up to Tj,max
  iMaxTarget: number; // mA, worst-case corner, up to the design target
  pMaxRating: number; // W
  pMaxTarget: number; // W
}

export type Status = 'ok' | 'overTarget' | 'overMax';

export interface LdoResult {
  ok: true;
  vinMin: number;
  vinNom: number;
  vinMax: number;
  voutMin: number;
  voutMax: number;
  tjTarget: number;
  // Nominal Vin and Vout.
  pNom: number; // W
  dTNom: number; // °C
  tjNom: number; // °C
  effNom: number; // 0 to 1
  // Worst-case thermal corner: Vin,max and Vout,min.
  pWc: number; // W
  pWcPass: number; // W, (Vin - Vout) · Iout
  pWcGnd: number; // W, Vin · Ignd
  dTWc: number; // °C
  tjWc: number; // °C
  marginToMax: number; // °C below Tj,max (negative: over)
  marginToTarget: number; // °C below the target
  status: Status;
  // Limits.
  pMaxRating: number; // W
  pMaxTarget: number; // W
  iMaxRatingNom: number; // mA
  iMaxTargetNom: number;
  iMaxRatingWc: number;
  iMaxTargetWc: number;
  rthJaMaxRating: number; // °C/W for the worst-case power at this ambient (Infinity: no power)
  rthJaMaxTarget: number;
  taMaxRating: number; // °C for the worst-case power at this RthJA
  taMaxTarget: number;
  // Dropout.
  dropoutChecked: boolean;
  vInRequired: number; // V, Vout,max + Vdo,max (NaN when not checked)
  dropoutHeadroom: number; // V, Vin,min - vInRequired (NaN when not checked); negative: drops out
  dropsOut: boolean; // checked and negative
  vinBelowVout: boolean; // Vin,min is at or below Vout,max, with or without a dropout figure
  // Peak load.
  peak: boolean;
  pPeakWc: number; // W (NaN when no peak)
  tjPeakSustainedWc: number; // °C if the peak were held until the temperature settled (NaN when no peak)
  // Bench check.
  bench: boolean;
  benchPartial: boolean; // only one of tCaseTopC or psiJt was entered
  tjBenchNom: number; // °C (NaN when no bench check)
  tjBenchWc: number;
  caseBelowAmbient: boolean;
}

export type Result = { ok: false; error: string } | LdoResult;

export function calculate(i: LdoInputs): Result {
  const error = inputError(i);
  if (error) return { ok: false, error };
  const { vinMin, vinNom, vinMax } = vinRange(i);
  const voutMin = voutMinOf(i);
  const voutMax = voutMaxOf(i);
  const tjTarget = tjTargetOf(i);

  const pWcPass = ((vinMax - voutMin) * i.ioutMa) / 1000;
  const pWcGnd = (vinMax * i.igndMa) / 1000;
  const pWc = pWcPass + pWcGnd;
  const pNom = powerW(vinNom, i.voutNom, i.ioutMa, i.igndMa);
  const inNom = vinNom * (i.ioutMa + i.igndMa);
  const effNom = inNom > 0 ? (i.voutNom * i.ioutMa) / inNom : 0;
  const dTWc = pWc * i.rthJa;
  const tjWc = i.taC + dTWc;
  const marginToMax = i.tjMaxC - tjWc;
  const marginToTarget = tjTarget - tjWc;

  const pMaxRating = (i.tjMaxC - i.taC) / i.rthJa;
  const pMaxTarget = Math.max(0, (tjTarget - i.taC) / i.rthJa);
  const rthMax = (tj: number) => (pWc > 0 ? Math.max(0, tj - i.taC) / pWc : Infinity);

  const dropoutChecked = Number.isFinite(i.vdoMaxV);
  const vInRequired = dropoutChecked ? voutMax + i.vdoMaxV : NaN;
  const dropoutHeadroom = dropoutChecked ? vinMin - vInRequired : NaN;

  const peak = Number.isFinite(i.ioutPeakMa) && i.ioutPeakMa > i.ioutMa;
  const pPeakWc = peak ? powerW(vinMax, voutMin, i.ioutPeakMa, i.igndMa) : NaN;

  const hasPsi = Number.isFinite(i.psiJt);
  const hasCase = Number.isFinite(i.tCaseTopC);
  const bench = hasPsi && hasCase;
  const benchPartial = hasPsi !== hasCase;

  return {
    ok: true,
    vinMin,
    vinNom,
    vinMax,
    voutMin,
    voutMax,
    tjTarget,
    pNom,
    dTNom: pNom * i.rthJa,
    tjNom: i.taC + pNom * i.rthJa,
    effNom,
    pWc,
    pWcPass,
    pWcGnd,
    dTWc,
    tjWc,
    marginToMax,
    marginToTarget,
    status: marginToMax < 0 ? 'overMax' : marginToTarget < 0 ? 'overTarget' : 'ok',
    pMaxRating,
    pMaxTarget,
    iMaxRatingNom: currentFor(pMaxRating, vinNom, i.voutNom, i.igndMa),
    iMaxTargetNom: currentFor(pMaxTarget, vinNom, i.voutNom, i.igndMa),
    iMaxRatingWc: currentFor(pMaxRating, vinMax, voutMin, i.igndMa),
    iMaxTargetWc: currentFor(pMaxTarget, vinMax, voutMin, i.igndMa),
    rthJaMaxRating: rthMax(i.tjMaxC),
    rthJaMaxTarget: rthMax(tjTarget),
    taMaxRating: i.tjMaxC - dTWc,
    taMaxTarget: tjTarget - dTWc,
    dropoutChecked,
    vInRequired,
    dropoutHeadroom,
    dropsOut: dropoutChecked && dropoutHeadroom < 0,
    vinBelowVout: vinMin <= voutMax,
    peak,
    pPeakWc,
    tjPeakSustainedWc: peak ? i.taC + pPeakWc * i.rthJa : NaN,
    bench,
    benchPartial,
    tjBenchNom: bench ? i.tCaseTopC + pNom * i.psiJt : NaN,
    tjBenchWc: bench ? i.tCaseTopC + pWc * i.psiJt : NaN,
    caseBelowAmbient: bench && i.tCaseTopC < i.taC,
  };
}

/**
 * Maximum load current against ambient temperature at the worst-case corner (Vin,max, Vout,min),
 * from min(0, taC rounded down) to Tj,max, including exact zero-current knee points. Empty when invalid.
 */
export function deratingCurve(i: LdoInputs, stepC = 5): DeratingPoint[] {
  if (inputError(i)) return [];
  const { vinMax } = vinRange(i);
  const voutMin = voutMinOf(i);
  const tjTarget = tjTargetOf(i);
  const dTGnd = ((vinMax * i.igndMa) / 1000) * i.rthJa;
  const at = (ta: number): DeratingPoint => {
    const pMaxRating = Math.max(0, (i.tjMaxC - ta) / i.rthJa);
    const pMaxTarget = Math.max(0, (tjTarget - ta) / i.rthJa);
    return {
      ta,
      pMaxRating,
      pMaxTarget,
      iMaxRating: currentFor(pMaxRating, vinMax, voutMin, i.igndMa),
      iMaxTarget: currentFor(pMaxTarget, vinMax, voutMin, i.igndMa),
    };
  };
  const start = Math.min(0, Math.floor(i.taC / stepC) * stepC);
  const temps = new Set<number>();
  for (let ta = start; ta < i.tjMaxC; ta += stepC) temps.add(ta);
  temps.add(i.tjMaxC);
  for (const knee of [tjTarget, i.tjMaxC - dTGnd, tjTarget - dTGnd]) {
    if (knee >= start && knee <= i.tjMaxC) temps.add(Number(knee.toFixed(4)));
  }
  return [...temps].sort((a, b) => a - b).map(at);
}

// ---- Formatting, shared with the page ------------------------------------------------------------

export function num(n: number, trim = false, p = 3): string {
  if (!Number.isFinite(n)) return '–';
  const r = Number(n.toPrecision(p));
  if (r === 0) return '0';
  const decimals = Math.max(0, p - 1 - Math.floor(Math.log10(Math.abs(r))));
  const s = r.toFixed(Math.min(decimals, 20));
  return !trim || !s.includes('.') ? s : s.replace(/\.?0+$/, '');
}
/** Watts, written in mW below 1 W. */
export const watts = (w: number) => (!Number.isFinite(w) ? '–' : Math.abs(w) < 1 ? `${num(w * 1000, true)} mW` : `${num(w, true)} W`);
/** Milliamps, written in A from 1000 mA. */
export const amps = (ma: number) => (!Number.isFinite(ma) ? '–' : ma >= 1000 ? `${num(ma / 1000, true)} A` : `${num(ma, true)} mA`);
/** Temperature to 0.1 °C (trimmed) so values near a limit like 124.7 °C do not round into 125 °C. */
export const celsius = (t: number) => {
  if (!Number.isFinite(t)) return '–';
  const r = Math.round(t * 10) / 10;
  return `${r === 0 ? '0' : r.toFixed(1).replace(/\.0$/, '')} °C`;
};
