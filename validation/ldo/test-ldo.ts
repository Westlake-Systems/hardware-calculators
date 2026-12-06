// Checks src/lib/ldo.ts: hand-worked numbers for every preset, the effect of ground-pin current
// (CMOS against bipolar), the opposite corners (Vout,min for heat, Vout,max for dropout), the
// zero-current, zero-dropout and invalid-input edges, the derating curve (no power at Ta = Tj,max),
// the ΨJT bench check (JEDEC JESD51-12), and round trips: running the solved limit back through the
// forward calculation lands exactly on the temperature it was solved for.
// Usage: node scripts/test-ldo.ts
import { calculate, celsius, deratingCurve, defaultLdo, presets, inputError, vinRange, type LdoInputs, type LdoResult } from '../../src/ldo.ts';

let failures = 0;
const near = (name: string, got: number, want: number, tol: number) => {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${got.toPrecision(6)} (want ${want} ± ${tol})`);
};
const truth = (name: string, ok: boolean) => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
};
const inputs = (over: Partial<LdoInputs>): LdoInputs => ({ ...defaultLdo, ...over });
const run = (over: Partial<LdoInputs>): LdoResult => {
  const r = calculate(inputs(over));
  if (!r.ok) throw new Error(r.error);
  return r;
};
const preset = (id: string) => presets.find((p) => p.id === id)!.inputs;
const runPreset = (id: string): LdoResult => {
  const r = calculate(preset(id));
  if (!r.ok) throw new Error(r.error);
  return r;
};
const rejects = (name: string, over: Partial<LdoInputs>, text?: string) => {
  const r = calculate(inputs(over));
  truth(`Rejects ${name}`, !r.ok && (text === undefined || r.error.includes(text)));
};

// ---- Preset 1: USB-C 5 V to 3.3 V, 250 mA, SOT-223, 65 °C/W (the default) ------------------------
// Nominal: (5 - 3.3) · 0.25 + 5 · 0.001 = 0.430 W; × 65 = 27.95 °C; Tj = 67.95 °C.
// eff = 3.3 · 250 / (5 · 251) = 0.65737.
// Worst: Vin 5.5, Vout,min 3.3 · 0.98 = 3.234: 2.266 · 0.25 + 5.5 · 0.001 = 0.572 W; × 65 = 37.18; Tj 77.18.
const p1 = runPreset('usbc-sot223');
near('P1 nominal power', p1.pNom, 0.43, 1e-9);
near('P1 nominal rise', p1.dTNom, 27.95, 1e-9);
near('P1 nominal Tj', p1.tjNom, 67.95, 1e-9);
near('P1 efficiency', p1.effNom, 825 / 1255, 1e-12);
near('P1 Vout,min', p1.voutMin, 3.234, 1e-12);
near('P1 worst-case power', p1.pWc, 0.572, 1e-9);
near('P1 … pass element part', p1.pWcPass, 0.5665, 1e-9);
near('P1 … ground-pin part', p1.pWcGnd, 0.0055, 1e-9);
near('P1 worst-case Tj', p1.tjWc, 77.18, 1e-9);
near('P1 design target', p1.tjTarget, 105, 0);
near('P1 margin to Tj,max', p1.marginToMax, 125 - 77.18, 1e-9);
near('P1 margin to target', p1.marginToTarget, 105 - 77.18, 1e-9);
truth('P1 is ok', p1.status === 'ok');
// Limits at 40 °C and 65 °C/W: 85 / 65 = 1.30769 W to 125 °C, 65 / 65 = 1 W to 105 °C.
near('P1 Pmax to rating', p1.pMaxRating, 85 / 65, 1e-12);
near('P1 Pmax to target', p1.pMaxTarget, 1, 1e-12);
// I = (P · 1000 - Vin · Ignd) / (Vin - Vout): worst (1307.692 - 5.5) / 2.266 = 574.67 mA; target (1000 - 5.5) / 2.266 = 438.88.
near('P1 Imax worst case to rating', p1.iMaxRatingWc, (1000 * 85 / 65 - 5.5) / 2.266, 1e-9);
near('P1 Imax worst case to rating (hand)', p1.iMaxRatingWc, 574.67, 0.01);
near('P1 Imax worst case to target (hand)', p1.iMaxTargetWc, 438.88, 0.01);
// Nominal: (1307.692 - 5) / 1.7 = 766.28 mA; target (1000 - 5) / 1.7 = 585.29.
near('P1 Imax nominal to rating (hand)', p1.iMaxRatingNom, 766.28, 0.01);
near('P1 Imax nominal to target (hand)', p1.iMaxTargetNom, 585.29, 0.01);
// RthJA that would just reach each limit: 85 / 0.572 = 148.6, 65 / 0.572 = 113.6 °C/W. Ta: 125 - 37.18 = 87.82, 105 - 37.18 = 67.82.
near('P1 RthJA max to rating', p1.rthJaMaxRating, 85 / 0.572, 1e-9);
near('P1 RthJA max to target', p1.rthJaMaxTarget, 65 / 0.572, 1e-9);
near('P1 Ta max to rating', p1.taMaxRating, 87.82, 1e-9);
near('P1 Ta max to target', p1.taMaxTarget, 67.82, 1e-9);
// Dropout: Vout,max = 3.366; plus 0.35 V = 3.716 V; Vin,min 4.75: headroom 1.034 V.
near('P1 Vout,max', p1.voutMax, 3.366, 1e-12);
near('P1 Vin required', p1.vInRequired, 3.716, 1e-12);
near('P1 dropout headroom', p1.dropoutHeadroom, 1.034, 1e-12);
truth('P1 regulates at Vin,min', !p1.dropsOut && !p1.vinBelowVout && p1.dropoutChecked);
truth('P1 has no peak or bench', !p1.peak && !p1.bench && Number.isNaN(p1.pPeakWc) && Number.isNaN(p1.tjBenchWc));

// ---- Preset 2: USB-C 5 V to 3.3 V, 200 mA, SOT-23-5, 200 °C/W ------------------------------------
// Worst: 2.266 · 0.2 + 5.5 · 0.0001 = 0.4532 + 0.00055 = 0.45375 W; × 200 = 90.75; Tj = 130.75 °C: over 125.
const p2 = runPreset('usbc-sot23-5');
near('P2 worst-case power', p2.pWc, 0.45375, 1e-9);
near('P2 worst-case Tj', p2.tjWc, 130.75, 1e-9);
near('P2 margin to Tj,max', p2.marginToMax, -5.75, 1e-9);
truth('P2 is over the rating', p2.status === 'overMax');
// Nominal: 1.7 · 0.2 + 5 · 0.0001 = 0.3405 W; × 200 = 68.1; Tj = 108.1 °C: over the 105 target at nominal too.
near('P2 nominal Tj', p2.tjNom, 108.1, 1e-9);
// Imax: Pmax 85 / 200 = 0.425 W: (425 - 0.55) / 2.266 = 187.32 mA.
near('P2 Imax worst case to rating (hand)', p2.iMaxRatingWc, 187.32, 0.01);
truth('P2 load is above its own limit', 200 > p2.iMaxRatingWc);
near('P2 Ta max to rating', p2.taMaxRating, 125 - 90.75, 1e-9);

// ---- Preset 3: 1S Li-ion 3.0 to 4.2 V to 3.3 V, 300 mA, SOT-23-5 ----------------------------------
// Worst (4.2 V): (4.2 - 3.234) · 0.3 + 4.2 · 0.0001 = 0.2898 + 0.00042 = 0.29022 W; × 200 = 58.044; Tj 98.044 °C.
// Dropout: 3.366 + 0.3 = 3.666 V needed, 3.0 V available: headroom -0.666 V.
const p3 = runPreset('liion-sot23-5');
near('P3 worst-case power', p3.pWc, 0.29022, 1e-9);
near('P3 worst-case Tj', p3.tjWc, 98.044, 1e-9);
truth('P3 thermally ok to the target', p3.status === 'ok');
near('P3 Vin required', p3.vInRequired, 3.666, 1e-12);
near('P3 dropout headroom', p3.dropoutHeadroom, -0.666, 1e-12);
truth('P3 drops out at the bottom of the cell', p3.dropsOut);
truth('P3 Vin,min (3.0 V) is below Vout,max (3.366 V) itself', p3.vinBelowVout);
// Nominal 3.7 V: 0.4 · 0.3 + 3.7 · 0.0001 = 0.12037 W.
near('P3 nominal power', p3.pNom, 0.12037, 1e-9);

// ---- Preset 4: 12 V ±5% to 3.3 V, 150 mA, DPAK, 45 °C/W -------------------------------------------
// Vin,max 12.6: (12.6 - 3.234) · 0.15 + 12.6 · 0.005 = 1.4049 + 0.063 = 1.4679 W; × 45 = 66.0555; Tj 106.0555.
// Under the 125 °C rating, over the 105 °C target by 1.0555 °C.
const p4 = runPreset('v12-dpak');
near('P4 Vin,min', p4.vinMin, 11.4, 1e-12);
near('P4 Vin,max', p4.vinMax, 12.6, 1e-12);
near('P4 worst-case power', p4.pWc, 1.4679, 1e-9);
near('P4 worst-case Tj', p4.tjWc, 106.0555, 1e-9);
near('P4 margin to target', p4.marginToTarget, -1.0555, 1e-9);
truth('P4 is over the target, under the rating', p4.status === 'overTarget' && p4.marginToMax > 0);
// Nominal: (12 - 3.3) · 0.15 + 12 · 0.005 = 1.305 + 0.06 = 1.365 W; efficiency 3.3 · 150 / (12 · 155) = 0.26613.
near('P4 nominal power', p4.pNom, 1.365, 1e-9);
near('P4 efficiency', p4.effNom, 495 / 1860, 1e-12);
near('P4 dropout headroom', p4.dropoutHeadroom, 11.4 - 4.466, 1e-12);

// ---- Input as a tolerance, or as a range -----------------------------------------------------------
const tolRange = vinRange(inputs({ vinMode: 'tol', vinNom: 5, vinTolPct: 10 }));
near('Tolerance mode Vin,min', tolRange.vinMin, 4.5, 1e-12);
near('Tolerance mode Vin,max', tolRange.vinMax, 5.5, 1e-12);
const asTol = run({ vinMode: 'tol', vinNom: 5, vinTolPct: 10 });
const asRange = run({ vinMode: 'range', vinNom: 5, vinMin: 4.5, vinMax: 5.5 });
near('A tolerance and the same range agree on power', asTol.pWc, asRange.pWc, 1e-12);
near('… and on headroom', asTol.dropoutHeadroom, asRange.dropoutHeadroom, 1e-12);
// In tolerance mode the range fields are ignored, even if nonsense.
truth('Tolerance mode ignores Vin min and max', calculate(inputs({ vinMode: 'tol', vinMin: 9, vinMax: 1 })).ok);
// USB-C 4.75 to 5.5 V and Li-ion 3.0 to 4.2 V enter as ranges.
truth('Range mode keeps the entered minimum', vinRange(inputs({ vinMin: 3.0, vinMax: 4.2, vinNom: 3.7 })).vinMin === 3.0);

// ---- Ground-pin current: CMOS against bipolar -------------------------------------------------------
// Same 5.5 V in, 3.234 V out, 100 mA: 50 µA of CMOS ground current adds 5.5 · 0.00005 = 0.275 mW;
// 10 mA of bipolar ground current adds 5.5 · 0.01 = 55 mW. The extra 54.725 mW costs 3.56 °C at 65 °C/W.
const cmos = run({ ioutMa: 100, igndMa: 0.05 });
const bipolar = run({ ioutMa: 100, igndMa: 10 });
near('CMOS ground-pin heat', cmos.pWcGnd, 0.000275, 1e-12);
near('Bipolar ground-pin heat', bipolar.pWcGnd, 0.055, 1e-12);
near('Bipolar costs the difference in power', bipolar.pWc - cmos.pWc, 0.054725, 1e-9);
near('… which is a rise in Tj', bipolar.tjWc - cmos.tjWc, 0.054725 * 65, 1e-9);
// The ground current is Vin · Ignd, not (Vin - Vout) · Ignd: the input current is Iout + Ignd.
near('Efficiency counts the ground current', bipolar.effNom, (3.3 * 100) / (5 * 110), 1e-12);
// It also lowers the current the part can carry: (1307.69 - 5.5 · 10) / 2.266 against (1307.69 - 5.5 · 0.05) / 2.266.
truth('More ground current, less load current at the limit', bipolar.iMaxRatingWc < cmos.iMaxRatingWc);
near('… by Vin · ΔIgnd / (Vin - Vout)', cmos.iMaxRatingWc - bipolar.iMaxRatingWc, (5.5 * 9.95) / 2.266, 1e-9);
// A ground current large enough to use the whole budget leaves no load current, never a negative one.
const hogs = run({ ioutMa: 10, igndMa: 400, rthJa: 65 });
near('Ground current alone over the limit: Imax is 0', hogs.iMaxRatingWc, 0, 0);

// ---- Opposite corners --------------------------------------------------------------------------------
// Heat takes Vout,min; dropout takes Vout,max. Widening the output accuracy raises the worst-case heat
// and lowers the dropout headroom at once.
const tight = run({ voutTolPct: 0 });
const loose = run({ voutTolPct: 5 });
near('0% output accuracy: heat uses Vout', tight.pWc, (5.5 - 3.3) * 0.25 + 5.5 * 0.001, 1e-9);
near('5% output accuracy: heat uses Vout,min (3.135 V)', loose.pWc, (5.5 - 3.135) * 0.25 + 5.5 * 0.001, 1e-9);
near('0% output accuracy: dropout uses Vout', tight.dropoutHeadroom, 4.75 - 3.3 - 0.35, 1e-12);
near('5% output accuracy: dropout uses Vout,max (3.465 V)', loose.dropoutHeadroom, 4.75 - 3.465 - 0.35, 1e-12);
truth('Looser output: hotter', loose.pWc > tight.pWc);
truth('Looser output: less headroom', loose.dropoutHeadroom < tight.dropoutHeadroom);
// The worst-case thermal corner is never below the nominal.
truth('Worst-case power is at least nominal (all presets)', presets.every((p) => { const r = calculate(p.inputs); return r.ok && r.pWc >= r.pNom; }));

// ---- Dropout edges -----------------------------------------------------------------------------------
// A zero dropout figure: the headroom is Vin,min - Vout,max.
const zeroVdo = run({ vdoMaxV: 0 });
near('Zero dropout voltage: Vin required is Vout,max', zeroVdo.vInRequired, 3.366, 1e-12);
near('Zero dropout voltage: headroom', zeroVdo.dropoutHeadroom, 4.75 - 3.366, 1e-12);
// No dropout figure skips the check but not the Vin,min <= Vout,max test.
const noVdo = run({ vdoMaxV: NaN });
truth('No dropout figure: not checked', !noVdo.dropoutChecked && Number.isNaN(noVdo.dropoutHeadroom) && Number.isNaN(noVdo.vInRequired) && !noVdo.dropsOut);
const belowOut = run({ vdoMaxV: NaN, vinMin: 3.3, vinNom: 5, vinMax: 5.5 });
truth('No dropout figure, Vin,min = 3.3 V against Vout,max 3.366 V: flagged', belowOut.vinBelowVout && !belowOut.dropsOut);
truth('Vin,min exactly at Vout,max: flagged', run({ vdoMaxV: NaN, voutTolPct: 0, vinMin: 3.3 }).vinBelowVout);
// Headroom of exactly zero regulates (it is the datasheet maximum, so no margin, but not negative).
near('Headroom exactly zero', run({ vinMin: 3.716 }).dropoutHeadroom, 0, 1e-12);
truth('… does not drop out', !run({ vinMin: 3.716 }).dropsOut);
truth('Just under: drops out', run({ vinMin: 3.7 }).dropsOut);

// ---- Peak load ---------------------------------------------------------------------------------------
// 600 mA bursts at the worst corner: 2.266 · 0.6 + 5.5 · 0.001 = 1.3596 + 0.0055 = 1.3651 W if held; Tj 40 + 88.73 = 128.73 °C.
const burst = run({ ioutPeakMa: 600 });
truth('Peak flagged', burst.peak);
near('Peak power (hand)', burst.pPeakWc, 1.3651, 1e-9);
near('Peak sustained Tj', burst.tjPeakSustainedWc, 40 + 1.3651 * 65, 1e-9);
near('The continuous result does not change with a peak', burst.tjWc, p1.tjWc, 0);
truth('A peak at or below the continuous current is not a peak', !run({ ioutPeakMa: 250 }).peak);
rejects('a peak below the continuous current', { ioutPeakMa: 100 }, 'peak');

// ---- Zero current ------------------------------------------------------------------------------------
const idle = run({ ioutMa: 0, igndMa: 0 });
near('No current: no power', idle.pWc, 0, 0);
near('No current: Tj is ambient', idle.tjWc, 40, 0);
near('No current: efficiency 0, not NaN', idle.effNom, 0, 0);
truth('No current: RthJA limit is unbounded', idle.rthJaMaxRating === Infinity && idle.rthJaMaxTarget === Infinity);
near('No current: Ta limit is Tj,max', idle.taMaxRating, 125, 0);
const quiescentOnly = run({ ioutMa: 0, igndMa: 0.1 });
near('Quiescent only: 5.5 V · 0.1 mA = 0.55 mW', quiescentOnly.pWc, 0.00055, 1e-12);
near('Quiescent only: efficiency 0', quiescentOnly.effNom, 0, 0);

// ---- Derating curve ----------------------------------------------------------------------------------
const curve = deratingCurve(defaultLdo);
near('Curve starts at 0 °C', curve[0].ta, 0, 0);
near('Curve ends at Tj,max', curve[curve.length - 1].ta, 125, 0);
truth('Curve includes every 5 °C step plus exact zero-current knees', curve.length >= 26 && curve.some((p) => p.ta === 40) && curve.some((p) => p.ta === 105));
const coldCurve = deratingCurve(inputs({ taC: -25 }));
near('Cold ambient (-25 °C): curve starts at -25 °C', coldCurve[0].ta, -25, 0);
truth('Cold ambient curve includes 0 °C and Tj,max', coldCurve.some((p) => p.ta === 0) && coldCurve[coldCurve.length - 1].ta === 125);
const kneeCurve = deratingCurve(inputs({ vinMode: 'tol', vinNom: 12, vinTolPct: 0, igndMa: 10, rthJa: 50, tjMaxC: 125, marginC: 20 }));
// Ground power = 12 V * 10 mA = 0.12 W -> dT = 6 °C, so rating current hits 0 at Ta = 119 °C exactly.
const kneePt = kneeCurve.find((p) => Math.abs(p.ta - 119) < 1e-6);
truth('Exact zero-current knee at Ta = 119 °C is present and gives 0 mA', !!kneePt && kneePt.iMaxRating === 0);
truth('celsius() keeps 0.1 °C near limits (124.7 °C stays 124.7 °C)', celsius(124.7) === '124.7 °C' && celsius(125.0) === '125 °C');
const end = curve[curve.length - 1];
near('At Ta = Tj,max the power limit is 0', end.pMaxRating, 0, 0);
near('… and the current limit is 0', end.iMaxRating, 0, 0);
const atTarget = curve.find((p) => p.ta === 105)!;
near('At Ta = the target the target power limit is 0', atTarget.pMaxTarget, 0, 0);
near('… and the target current limit is 0', atTarget.iMaxTarget, 0, 0);
truth('Past the target the target limit stays at 0, not negative', curve.filter((p) => p.ta > 105).every((p) => p.iMaxTarget === 0 && p.pMaxTarget === 0));
near('At 0 °C: 125 / 65 W', curve[0].pMaxRating, 125 / 65, 1e-12);
truth('The rating limit never falls below the target limit', curve.every((p) => p.iMaxRating >= p.iMaxTarget && p.pMaxRating >= p.pMaxTarget));
truth('Both current limits fall as it gets hotter', curve.every((p, n) => n === 0 || (p.iMaxRating <= curve[n - 1].iMaxRating && p.iMaxTarget <= curve[n - 1].iMaxTarget)));
const at40 = curve.find((p) => p.ta === 40)!;
near('The curve at the ambient agrees with the result (rating)', at40.iMaxRating, p1.iMaxRatingWc, 1e-9);
near('… and the target', at40.iMaxTarget, p1.iMaxTargetWc, 1e-9);
// A Tj,max that is not a multiple of the step still ends on Tj,max.
const odd = deratingCurve(inputs({ tjMaxC: 112, marginC: 12 }));
near('Odd Tj,max: last point', odd[odd.length - 1].ta, 112, 0);
near('Odd Tj,max: nothing past it', odd.filter((p) => p.ta > 112).length, 0, 0);
truth('Invalid inputs give an empty curve', deratingCurve(inputs({ rthJa: 0 })).length === 0);

// ---- Round trips: the solved limit, run forward, lands on the temperature it was solved for ------------
const tjAt = (over: Partial<LdoInputs>) => run(over).tjWc;
near('Imax to the rating gives Tj,max', tjAt({ ioutMa: p1.iMaxRatingWc }), 125, 1e-9);
near('Imax to the target gives the target', tjAt({ ioutMa: p1.iMaxTargetWc }), 105, 1e-9);
near('RthJA max to the rating gives Tj,max', tjAt({ rthJa: p1.rthJaMaxRating }), 125, 1e-9);
near('RthJA max to the target gives the target', tjAt({ rthJa: p1.rthJaMaxTarget }), 105, 1e-9);
near('Ta max to the rating gives Tj,max', tjAt({ taC: p1.taMaxRating }), 125, 1e-9);
near('Ta max to the target gives the target', tjAt({ taC: p1.taMaxTarget }), 105, 1e-9);
// The nominal current limit, run at nominal voltages, lands on Tj,max too.
near('Nominal Imax at nominal voltages gives Tj,max', run({ ioutMa: p1.iMaxRatingNom }).tjNom, 125, 1e-9);
// Brute force: the limits are consistent over a spread of inputs.
{
  let bad = 0;
  let n = 0;
  for (const vin of [3.6, 5, 9, 12, 24]) for (const vout of [1.2, 1.8, 3.3]) for (const rth of [20, 65, 200]) for (const ign of [0.05, 1, 10]) for (const ta of [-20, 25, 85]) {
    const base: Partial<LdoInputs> = { vinMode: 'tol', vinNom: vin, vinTolPct: 10, voutNom: vout, rthJa: rth, igndMa: ign, taC: ta, vdoMaxV: NaN, ioutMa: 10 };
    const r = run(base);
    n++;
    const back = run({ ...base, ioutMa: r.iMaxRatingWc || 1e-9 });
    const lowest = r.iMaxRatingWc === 0;
    if (!lowest && Math.abs(back.tjWc - 125) > 1e-6) bad++;
    if (r.iMaxTargetWc > r.iMaxRatingWc + 1e-9) bad++;
    if (r.iMaxRatingWc > r.iMaxRatingNom + 1e-9) bad++; // worst case never carries more than nominal
  }
  truth(`${n} combinations: limits round-trip and order correctly`, bad === 0);
}

// ---- Bench check: Tj = Tcase,top + P · ΨJT -------------------------------------------------------------
// ΨJT 3 °C/W, case 70 °C: nominal 70 + 0.43 · 3 = 71.29 °C; worst case 70 + 0.572 · 3 = 71.716 °C.
const bench = run({ psiJt: 3, tCaseTopC: 70 });
truth('Bench check on', bench.bench);
near('Bench Tj at nominal power', bench.tjBenchNom, 71.29, 1e-9);
near('Bench Tj at worst-case power', bench.tjBenchWc, 71.716, 1e-9);
truth('Case above ambient: no warning', !bench.caseBelowAmbient);
truth('Case below ambient: warns', run({ psiJt: 3, tCaseTopC: 30 }).caseBelowAmbient);
truth('Only ΨJT: no bench check, benchPartial flagged', !run({ psiJt: 3 }).bench && run({ psiJt: 3 }).benchPartial);
truth('Only the case temperature: no bench check, benchPartial flagged', !run({ tCaseTopC: 70 }).bench && run({ tCaseTopC: 70 }).benchPartial);
truth('Neither bench input: benchPartial false', !p1.benchPartial);
truth('A bench check does not change the calculated Tj', run({ psiJt: 3, tCaseTopC: 70 }).tjWc === p1.tjWc);
// The bench Tj uses the same power, so it shifts one for one with the case temperature.
near('Ten degrees on the case is ten on Tj', run({ psiJt: 3, tCaseTopC: 80 }).tjBenchNom - bench.tjBenchNom, 10, 1e-9);

// ---- Invalid input -----------------------------------------------------------------------------------
truth('The default inputs are valid', inputError(defaultLdo) === '');
truth('Every preset is valid', presets.every((p) => inputError(p.inputs) === ''));
rejects('a negative load current', { ioutMa: -1 });
rejects('a negative ground-pin current', { igndMa: -0.1 });
rejects('a negative peak current', { ioutPeakMa: -5 });
rejects('zero RthJA', { rthJa: 0 });
rejects('negative RthJA', { rthJa: -10 });
rejects('Vin,min above nominal', { vinMin: 5.2 }, 'minimum');
rejects('Vin,nom above maximum', { vinMax: 4.9 }, 'maximum');
rejects('Vin nominal equal to Vout', { vinNom: 3.3, vinMin: 3.0, vinMax: 3.6 }, 'above the output');
rejects('Vin nominal below Vout', { vinNom: 3.0, vinMin: 2.8, vinMax: 3.2 });
rejects('ambient at Tj,max', { taC: 125 }, 'ambient');
rejects('ambient above Tj,max', { taC: 130 });
rejects('a negative margin', { marginC: -5 }, 'margin');
rejects('a margin pushing target below -80 °C', { marginC: 210 }, 'target');
rejects('NaN load current', { ioutMa: NaN });
rejects('NaN ambient', { taC: NaN });
rejects('Infinite RthJA', { rthJa: Infinity });
rejects('a negative dropout voltage', { vdoMaxV: -0.2 }, 'dropout');
rejects('a negative output tolerance', { voutTolPct: -1 });
rejects('a 60% output tolerance', { voutTolPct: 60 });
rejects('a negative input tolerance (tolerance mode)', { vinMode: 'tol', vinTolPct: -2 });
rejects('a zero ΨJT', { psiJt: 0 });
rejects('Vin over 100 V', { vinMin: 5, vinNom: 120, vinMax: 130 });
truth('A zero margin is allowed: the target is Tj,max', run({ marginC: 0 }).tjTarget === 125 && run({ marginC: 0 }).marginToMax === run({ marginC: 0 }).marginToTarget);
truth('An ambient above the target is allowed: target limits are 0', run({ taC: 110 }).pMaxTarget === 0 && run({ taC: 110 }).iMaxTargetWc === 0);
truth('Range mode: tolerance field is not checked', calculate(inputs({ vinTolPct: -5 })).ok);
truth('Tolerance mode: range fields are not checked', calculate(inputs({ vinMode: 'tol', vinMin: NaN, vinMax: NaN })).ok);
truth('Errors come back as { ok: false, error } and never throw', (() => { try { const r = calculate(inputs({ ioutMa: NaN, rthJa: NaN })); return !r.ok && typeof r.error === 'string' && r.error.length > 0; } catch { return false; } })());

if (failures) {
  console.log(`\n${failures} FAILED`);
  process.exit(1);
}
console.log('\nall checks passed');
