/* Nine workout icons on a 32 grid. One family: the same head, the same limbs, the same bar and the same plate.
   Front views carry the bar across. Side views show the plate from its face. */
const Icons = (() => {
  const L = 2.7, T = 3.5, BAR = 1.9; // limb, trunk, bar
  const s = (d, w = L) => ({ s: d, w }), head = (x, y) => ({ dot: [x, y, 2.55] }), plate = (x, y, r) => ({ ring: [x, y, r], w: 2.2 }), hub = (x, y) => ({ dot: [x, y, 1.05] });
  const bar = (y, a, b, h) => [s(`M${a} ${y}H${b}`, BAR), s(`M${a + 2.1} ${y - h}V${y + h}M${b - 2.1} ${y - h}V${y + h}`, 2.7)];
  const SET = {
    chest: [plate(16.4, 8.6, 4.1), hub(16.4, 8.6), head(25.2, 17.9), s("M20.6 18.9H11.4", T), s("M11.4 18.9L6.8 20.4L6.2 26.4"), s("M19.2 18.2L16.6 13.4", 2.5), s("M10.6 23.6H27M14 23.6V27.2M24 23.6V27.2", BAR)],
    back: [s("M5 6.4H27", 2.1), head(16, 10.2), s("M9.5 7L10.6 12.6L13.6 15.6M22.5 7L21.4 12.6L18.4 15.6"), { f: "M12.2 14.1H19.8Q21 14.1 20.6 15.3L18.9 20.2Q18.6 21.1 17.7 21.1H14.3Q13.4 21.1 13.1 20.2L11.4 15.3Q11 14.1 12.2 14.1Z" }, s("M14.6 20.6L14 27M17.4 20.6L18 27")],
    legs: [head(16, 6.2), ...bar(11, 3.4, 28.6, 3.9), s("M16 12.2V18", 4.6), s("M14.8 18.4L8.9 19.6L10.6 26.9M17.2 18.4L23.1 19.6L21.4 26.9", 2.9)],
    shoulders: [...bar(6, 3.4, 28.6, 3), head(16, 11.4), s("M10 6.9L9.8 12.3L13.4 16M22 6.9L22.2 12.3L18.6 16"), { f: "M12.4 14.7H19.6Q20.7 14.7 20.4 15.8L18.8 20.8Q18.5 21.6 17.7 21.6H14.3Q13.5 21.6 13.2 20.8L11.6 15.8Q11.3 14.7 12.4 14.7Z" }, s("M14.6 21L13.2 27M17.4 21L18.8 27")],
    arms: [head(16, 6.4), { f: "M12.8 10.9H19.2Q20.4 10.9 20.2 12L19 19.2Q18.8 20.2 17.8 20.2H14.2Q13.2 20.2 13 19.2L11.8 12Q11.6 10.9 12.8 10.9Z" }, s("M12.6 12.4L8 17.8L7.4 11.8M19.4 12.4L24 17.8L24.6 11.8", 2.4), s("M5 10.4H9.8M22.2 10.4H27", 1.9), s("M4.6 8.2V12.6M10.2 8.2V12.6M21.8 8.2V12.6M27.4 8.2V12.6", 2.2), s("M14.6 19.8L14 27M17.4 19.8L18 27")],
    core: [head(8.2, 9.2), s("M10 14L15 22.6", T), s("M15 22.6L26 13.4", 3), s("M10.8 14.4L19.4 14.2", 2.5), s("M5 27H27", BAR)],
    full: [head(16, 5.6), { f: "M12.6 9.8H19.4Q20.6 9.8 20.4 11L19.4 16.4H12.6L11.6 11Q11.4 9.8 12.6 9.8Z" }, s("M12.2 11.2L10.4 18.6M19.8 11.2L21.6 18.6", 2.4), ...bar(19.6, 2.8, 29.2, 4.7), s("M14.4 16.4L13.4 27M17.6 16.4L18.6 27")],
    cardio: [head(20.2, 6), s("M17.8 11L15 17.2", T), s("M15 17.4L19.4 20.4L17.6 27", 2.9), s("M14.8 17.6L12.2 22H6.8", 2.8), s("M17.4 11L12.4 11.6L10 15.4M18.2 11.6L21.2 15.2L25.4 14.2", 2.4)],
    rest: [{ f: "M25.9 19A10.4 10.4 0 1 1 13 6.1A8.5 8.5 0 0 0 25.9 19Z" }],
  };
  const NAME = { chest: "Chest", back: "Back", legs: "Legs", shoulders: "Shoulders", arms: "Arms", core: "Core", full: "Full body", cardio: "Cardio", rest: "Rest" };
  /* Each kind runs from a bright top to the same colour a touch deeper. White figures and numbers sit on all of them. */
  const INK = { chest: ["#FC6656", "#E33F31"], back: ["#4A85FF", "#1F5AE4"], legs: ["#F99C1C", "#DF7704"], shoulders: ["#19B198", "#078572"], arms: ["#8F74FF", "#6A45EA"], core: ["#F064A4", "#CF3A7D"], full: ["#BB6BF6", "#9039D8"], cardio: ["#FA556F", "#D62947"], rest: ["#B4B9C0", "#959BA4"] };
  const cache = new Map(), P = d => cache.get(d) || cache.set(d, new Path2D(d)).get(d);
  function glyph(c, k, color) {
    c.fillStyle = c.strokeStyle = color; c.lineCap = c.lineJoin = "round";
    for (const p of SET[k]) {
      if (p.f) c.fill(P(p.f));
      else if (p.s) { c.lineWidth = p.w; c.stroke(P(p.s)); }
      else { const [x, y, r] = p.ring || p.dot; c.beginPath(); c.arc(x, y, r, 0, 6.2832); if (p.ring) { c.lineWidth = p.w; c.stroke(); } else c.fill(); }
    }
  }
  const squircle = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
  /* full: 1 is a finished workout, 0 a planned one. z is the side in px, drawn around 0,0. */
  function chip(c, k, z, full = 1, dark = false) {
    const [a, b] = INK[k], h = z / 2;
    c.save();
    const g = c.createLinearGradient(0, -h, 0, h); g.addColorStop(0, a); g.addColorStop(1, b);
    if (full < 1) {
      squircle(c, -h, -h, z, z, z * .29); c.fillStyle = dark ? "#2C2D31" : "#fff"; c.fill();
      const t = dark ? .26 : .14, al = c.globalAlpha; c.globalAlpha = al * t; c.fillStyle = b; c.fill(); c.globalAlpha = al;
    }
    if (full > 0) { const al = c.globalAlpha; c.globalAlpha = al * full; squircle(c, -h, -h, z, z, z * .29); c.fillStyle = g; c.fill(); c.globalAlpha = al; }
    c.scale(z / 38, z / 38); c.translate(-16, -16);
    if (full < 1) { const al = c.globalAlpha; c.globalAlpha = al * (1 - full); glyph(c, k, dark ? a : b); c.globalAlpha = al; }
    if (full > 0) { const al = c.globalAlpha; c.globalAlpha = al * full; glyph(c, k, "#fff"); c.globalAlpha = al; }
    c.restore();
  }
  return { SET, NAME, INK, glyph, chip, squircle, KINDS: Object.keys(SET) };
})();
if (typeof module !== "undefined") module.exports = Icons;
