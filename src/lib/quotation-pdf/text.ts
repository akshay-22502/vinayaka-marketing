// The PDF standard fonts (Helvetica) only have the Windows-1252 ("WinAnsi") characters. Anything
// else would print as a blank or a wrong glyph, so it is swapped for a close plain-text spelling
// first (₹ becomes "Rs.", ≥ becomes ">="), and what has no spelling becomes "?".

const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

const REPLACEMENTS: Record<string, string> = {
  "₹": "Rs.",
  "≥": ">=",
  "≤": "<=",
  "≈": "~",
  "≠": "!=",
  "−": "-",
  "‐": "-",
  "‑": "-",
  "‒": "-",
  "⁄": "/",
  "∙": "·",
  "⋅": "·",
  "√": "sqrt",
  "∞": "infinity",
  "Ω": "Ohm",
  "μ": "µ",
  " ": " ",
  " ": " ",
  "​": "",
  "⁠": "",
  "﻿": "",
  "\t": " ",
};

function printable(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || code === 0x0a || WIN_ANSI_EXTRA.has(char);
}

/** Text the PDF's built-in fonts can print. */
export function pdfText(value: string | null | undefined): string {
  if (!value) return "";
  let out = "";
  for (const char of value.normalize("NFC")) {
    if (printable(char)) out += char;
    else if (char in REPLACEMENTS) out += REPLACEMENTS[char];
    else {
      // An accented letter that is not in the set: drop the accent ("ő" -> "o").
      const base = char.normalize("NFKD").replace(/[̀-ͯ]/g, "");
      out += base && [...base].every(printable) ? base : "?";
    }
  }
  return out;
}
