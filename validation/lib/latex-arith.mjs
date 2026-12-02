/* =====================================================================
   LATEX ARITHMETIC — evaluate the numbers a report equation prints
   =====================================================================
   The exported report prints equations as  LHS = symbols = numbers = answer.
   A reader checks it by doing the arithmetic in the "numbers" step and
   comparing with the answer. This module does that arithmetic, so a harness
   can do what the reader would, for every printed equation.

   It understands the subset of LaTeX the report writes: \frac, \sqrt, ^,
   \times, \cdot, \div, \left( \right), \log_{10}, \ln, \exp, \pi, \sin/\cos/
   \tan/\arctan with ^\circ, \lceil \rceil, \operatorname{round}, \max, \min,
   \text{} and \% (dropped: they carry units), and implicit multiplication. Anything else — a symbol, a
   word, a unit the step still carries — makes the step NON-NUMERIC, and the
   caller reports it as such rather than guessing.

   Two entry points:
     steps(latex)     -> the equation's top-level "=" segments, per \quad part
     evalNumeric(s)   -> a number, or null when s is not pure arithmetic */

/* Split at top-level occurrences of `sep` (outside {} () []). */
function splitTop(s, sepRe) {
  const out = [];
  let depth = 0, last = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "{" || c === "(" || c === "[") depth++;
    else if (c === "}" || c === ")" || c === "]") depth--;
    else if (depth === 0) {
      sepRe.lastIndex = i;
      const m = sepRe.exec(s);
      if (m && m.index === i) { out.push(s.slice(last, i)); last = i + m[0].length; i = last - 1; }
    }
  }
  out.push(s.slice(last));
  return out;
}

/* A report equation can hold several relations side by side, joined with
   \quad or ",\quad" or ";\;". Each part is its own chain of "=" steps. */
export function steps(latex) {
  const parts = splitTop(latex, /,?\s*\\q?quad\b|;\\;/y);
  return parts.map((part) => splitTop(part, /(?<![<>\\])=(?!=)/y).map((x) => x.trim()))
    .filter((chain) => chain.length >= 2);
}

/* Matching brace from position i (s[i] === "{"). */
function closeBrace(s, i) {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === "{") d++;
    else if (s[k] === "}") { d--; if (d === 0) return k; }
  }
  return -1;
}

/* LaTeX -> JS expression string, or null on anything unknown. */
function toJS(src) {
  let s = src
    .replace(/−/g, "-")
    .replace(/(\d)\s*\/\s*\\text\{[^{}]*\}\s*$/, "$1")   // 125.66/\text{flight}: a per-unit label
    .replace(/\\\$/g, " ")                                // a dollar sign is a unit label
    .replace(/\\text\{[^{}]*\}(?:\^\{?-?\d\}?)?/g, " ")   // a unit, with its exponent (m^2, s^{-1})
    .replace(/\\operatorname\{round\}/g, "ROUND")
    .replace(/\\mathrm\{[^{}]*\}/g, " ")
    .replace(/\\%/g, " ")                                 // a percent sign is a unit label
    .replace(/\\(?:checkmark|displaystyle)\b/g, " ")
    .replace(/\\[,;:!]|\\ /g, " ")
    .replace(/\\left|\\right|\\big|\\Big|\\bigg/g, "")
    .replace(/\\lceil/g, "CEIL(").replace(/\\rceil/g, ")")
    .replace(/\\lfloor/g, "FLOOR(").replace(/\\rfloor/g, ")")
    .replace(/\^\s*\\circ/g, " ")                        // degrees: the trig below works in degrees
    .replace(/\\times|\\cdot/g, "*")
    .replace(/\\div/g, "/")
    .replace(/\\pi\b/g, "PI")
    .replace(/\\log_\{10\}|\\log_10|\\log/g, "LOG10")
    .replace(/\\ln\b/g, "LN").replace(/\\exp\b/g, "EXP")
    .replace(/\\arctan\b/g, "ATAN").replace(/\\sin\b/g, "SIN").replace(/\\cos\b/g, "COS").replace(/\\tan\b/g, "TAN")
    .replace(/\\max\b/g, "MAX").replace(/\\min\b/g, "MIN");
  /* \frac{a}{b} and \sqrt{a} / \sqrt[n]{a}, innermost-safe by brace matching. */
  for (let guard = 0; guard < 200; guard++) {
    const f = s.search(/\\[dt]?frac\{|\\sqrt[\[{]/);
    if (f < 0) break;
    if (/^\\[dt]?frac/.test(s.slice(f))) {
      const a0 = s.indexOf("{", f), a1 = closeBrace(s, a0);
      if (a1 < 0 || s[a1 + 1] !== "{") return null;
      const b1 = closeBrace(s, a1 + 1);
      if (b1 < 0) return null;
      s = s.slice(0, f) + "((" + s.slice(a0 + 1, a1) + ")/(" + s.slice(a1 + 2, b1) + "))" + s.slice(b1 + 1);
    } else {
      let root = "2", p0 = s.indexOf("[", f) === f + 5 ? f + 5 : -1, a0;
      if (p0 > 0) { const p1 = s.indexOf("]", p0); root = s.slice(p0 + 1, p1); a0 = p1 + 1; }
      else a0 = f + 5;
      if (s[a0] !== "{") return null;
      const a1 = closeBrace(s, a0);
      if (a1 < 0) return null;
      s = s.slice(0, f) + "ROOT(" + root + ",(" + s.slice(a0 + 1, a1) + "))" + s.slice(a1 + 1);
    }
  }
  s = s.replace(/\^\{/g, "**{").replace(/\^/g, "**").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\[/g, "(").replace(/\]/g, ")");
  s = s.replace(/\s+/g, " ").trim();
  if (!s) return null;
  /* Only arithmetic may remain. Any other letter is a symbol: not numeric. */
  const words = s.match(/LOG10|[A-Za-z_]+/g) || [];
  const KNOWN = new Set(["CEIL", "FLOOR", "ROUND", "PI", "LOG10", "LN", "EXP", "ATAN", "SIN", "COS", "TAN", "MAX", "MIN", "ROOT", "e"]);
  if (words.some((w) => !KNOWN.has(w))) return null;
  if (/\\/.test(s)) return null;
  /* Implicit multiplication: 2(…), )(…), 2PI, )PI, 2ROOT … */
  /* A digit inside a function name (LOG10) is not a number: skip those. */
  s = s.replace(/((?<![A-Za-z_]\d*)\d|\))\s*(?=\(|PI|ROOT|LOG10|LN|EXP|ATAN|SIN|COS|TAN|CEIL|FLOOR|ROUND|MAX|MIN)/g, "$1*");
  s = s.replace(/PI\s*(?=\(|\d)/g, "PI*");                 // \pi(D/2)^2, \pi 2
  s = s.replace(/\)\s*(?=\d)/g, ")*");
  /* A bare number followed by "e" + digits is an exponent; elsewhere "e" is a symbol. */
  if (/(?<![\d.])e|e(?![+\-]?\d)/.test(s)) return null;
  return s;
}

const ENV = {
  CEIL: Math.ceil, FLOOR: Math.floor, ROUND: Math.round, PI: Math.PI, LOG10: Math.log10, LN: Math.log, EXP: Math.exp,
  /* The report writes every angle in degrees (^\circ), so trig works in degrees. */
  ATAN: (x) => Math.atan(x) * 180 / Math.PI, SIN: (d) => Math.sin(d * Math.PI / 180),
  COS: (d) => Math.cos(d * Math.PI / 180), TAN: (d) => Math.tan(d * Math.PI / 180),
  MAX: Math.max, MIN: Math.min, ROOT: (n, x) => Math.pow(x, 1 / n),
};

export function evalNumeric(latex) {
  const js = toJS(latex);
  if (js == null) return null;
  try {
    const v = Function(...Object.keys(ENV), `"use strict"; return (${js});`)(...Object.values(ENV));
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  } catch { return null; }
}

/* Does the step do arithmetic, or is it just a number? */
export const isArithmetic = (latex) => {
  const js = toJS(latex);
  return js != null && /[*/+]|\*\*|Math|ROOT|LOG10|SIN|COS|TAN|ATAN|EXP|LN|CEIL|FLOOR|ROUND|MAX|MIN|(?<=[\d)])\s*-/.test(js);
};

/* Decimal places a printed number carries, for a rounding bound. */
export const decimals = (numStr) => {
  const m = String(numStr).match(/\.(\d+)/);
  return m ? m[1].length : 0;
};
