// Worked example: WCAG 2.x contrast ratio, including text over a translucent "glass" layer.
// Run: node knowledge/accessibility-tester/examples/contrast.mjs
const hex = (h) => h.replace("#", "").match(/../g).map((x) => parseInt(x, 16) / 255);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const L = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
export const ratio = (a, b) => { const [x, y] = [L(hex(a)), L(hex(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Composite a translucent fill over a background (alpha blend in sRGB, as browsers paint).
export const over = (fill, alpha, bg) => "#" + hex(fill).map((f, i) => Math.round((f * alpha + hex(bg)[i] * (1 - alpha)) * 255)
  .toString(16).padStart(2, "0")).join("");
// WCAG: 4.5:1 normal text, 3:1 large text; "4.499:1 would not meet the 4.5:1 threshold" (no rounding).
export const passAA = (r, large = false) => r >= (large ? 3 : 4.5);

if (import.meta.url === `file://${process.argv[1]}`) {
  const pairs = [
    ["label on dark bg", "#f5f5f7", "#0b0d12"],
    ["up green on dark", "#30d158", "#0b0d12"],
    ["down red on dark", "#ff6961", "#0b0d12"],
    ["up green on white", "#1a7f37", "#ffffff"],
    ["bright system green on white", "#34c759", "#ffffff"],
  ];
  for (const [n, fg, bg] of pairs) { const r = ratio(fg, bg); console.log(n.padEnd(30), r.toFixed(2), passAA(r) ? "PASS" : "FAIL"); }
  // Worst case for glass: 55% dark glass over a WHITE photo behind it.
  const glass = over("#1c1c1e", 0.55, "#ffffff");
  const r = ratio("#f5f5f7", glass);
  console.log(`white text on 55% glass over white (${glass})`.padEnd(30), r.toFixed(2), passAA(r) ? "PASS" : "FAIL -> add 35% dim layer or thicker material");
}
