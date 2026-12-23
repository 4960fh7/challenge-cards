"use strict";

/*
 * Icons from PulsoIcon v7.0.0 (https://pulsoicon.com), ISC License.
 * Full notice: licenses/PulsoIcon-LICENSE.txt
 *
 * Shapes and motion parameters are copied from pulsoicon-core. The motions run on
 * the native Web Animations API, so no framework or build step is needed.
 */
(() => {
  // Each node: [tag, attributes, { r: recipe, a: amount, d: delay in s, o: origin }]
  const ICONS = {
    list: [
      ["path", { d: "M3 5h.01" }, { r: "pop", o: [3.005, 5] }],
      ["path", { d: "M3 12h.01" }, { r: "pop", d: 0.06, o: [3.005, 12] }],
      ["path", { d: "M3 19h.01" }, { r: "pop", d: 0.12, o: [3.005, 19] }],
      ["path", { d: "M8 5h13" }, { r: "growX", d: 0.05, o: [8, 12] }],
      ["path", { d: "M8 12h13" }, { r: "growX", d: 0.11, o: [8, 12] }],
      ["path", { d: "M8 19h13" }, { r: "growX", d: 0.17, o: [8, 12] }],
    ],
    "playing-card": [
      ["path", { d: "M12.832 8.445a1 1 0 00-1.589-.098l-2.075 3.098a1 1 0 000 1.11l2 3a1 1 0 001.664 0l2-3a1 1 0 000-1.11z" }, { r: "pop", d: 0.2, o: [12, 12] }],
      ["rect", { x: 5, y: 2, width: 14, height: 20, rx: 2 }, { r: "flip", o: [12, 12] }],
    ],
    "square-check": [
      ["rect", { width: 18, height: 18, x: 3, y: 3, rx: 2 }, { r: "press", a: 0.05, o: [12, 12] }],
      ["path", { d: "m16 9-5.5 5.5L8 12" }, { r: "drawBack", d: 0.1, o: [12, 11.75] }],
    ],
    play: [
      ["path", { d: "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" }, { r: "pop", a: 0.3, o: [13.001, 12] }],
    ],
    "arrow-left": [
      ["path", { d: "m12 19-7-7 7-7" }, null],
      ["path", { d: "M19 12H5" }, null],
    ],
    ticket: [
      ["path", { d: "M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" }, null],
      ["path", { d: "M13 5v2" }, null],
      ["path", { d: "M13 17v2" }, null],
      ["path", { d: "M13 11v2" }, null],
    ],
    "shopping-bag": [
      ["path", { d: "M16 10a4 4 0 0 1-8 0" }, null],
      ["path", { d: "M3.103 6.034h17.794" }, null],
      ["path", { d: "M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z" }, null],
    ],
    check: [["path", { d: "M20 6 9 17l-5-5" }, { r: "drawBack", o: [12, 11.5] }]],
    x: [
      ["path", { d: "M18 6 6 18" }, { r: "spin", a: 90, o: [12, 12] }],
      ["path", { d: "m6 6 12 12" }, { r: "spin", a: 90, o: [12, 12] }],
    ],
    "locate-fixed": [
      ["line", { x1: 2, x2: 5, y1: 12, y2: 12 }, { r: "pulse", a: 0.1, o: [12, 12] }],
      ["line", { x1: 19, x2: 22, y1: 12, y2: 12 }, { r: "pulse", a: 0.1, o: [12, 12] }],
      ["line", { x1: 12, x2: 12, y1: 2, y2: 5 }, { r: "pulse", a: 0.1, o: [12, 12] }],
      ["line", { x1: 12, x2: 12, y1: 19, y2: 22 }, { r: "pulse", a: 0.1, o: [12, 12] }],
      ["circle", { cx: 12, cy: 12, r: 7 }, { r: "spin", a: 90, o: [12, 12] }],
      ["circle", { cx: 12, cy: 12, r: 3 }, { r: "pop", d: 0.1, o: [12, 12] }],
    ],
    "locate-off": [
      ["path", { d: "M12 19v3" }, null],
      ["path", { d: "M12 2v3" }, null],
      ["path", { d: "M18.89 13.24a7 7 0 0 0-8.13-8.13" }, null],
      ["path", { d: "M19 12h3" }, null],
      ["path", { d: "M2 12h3" }, null],
      ["path", { d: "m2 2 20 20" }, null],
      ["path", { d: "M7.05 7.05a7 7 0 0 0 9.9 9.9" }, null],
    ],
    "rotate-ccw": [
      ["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }, { r: "spin", a: -360, o: [12, 12] }],
      ["path", { d: "M3 3v5h5" }, { r: "spin", a: -360, o: [12, 12] }],
    ],
    "map-pin": [
      ["path", { d: "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" }, null],
      ["circle", { cx: 12, cy: 10, r: 3 }, null],
    ],
  };

  const scale = (...values) => values.map((value) => ({ transform: `scale(${value})` }));
  const RECIPES = {
    pop: ({ a = 0.25 }) => [450, scale(0, 1 + a, 1).map((frame, i) => ({ ...frame, opacity: i ? 1 : 0 }))],
    press: ({ a = 0.15 }) => [400, scale(1, 1 - a, 1.05, 1)],
    pulse: ({ a = 0.08 }) => [600, scale(1, 1 + a, 1)],
    flip: () => [600, [1, -1, 1].map((x) => ({ transform: `scaleX(${x})` }))],
    growX: () => [450, [0, 1].map((x) => ({ transform: `scaleX(${x})` }))],
    spin: ({ a = 360 }) => [800, [0, a].map((deg) => ({ transform: `rotate(${deg}deg)` }))],
    // With pathLength normalised to 1, moving the dash from -1 to 0 draws from the end backwards.
    drawBack: () => [
      550,
      [
        { strokeDasharray: "1 2", strokeDashoffset: -1, opacity: 0 },
        { opacity: 1, offset: 0.15 },
        { strokeDasharray: "1 2", strokeDashoffset: 0, opacity: 1 },
      ],
    ],
  };

  const SVG = "http://www.w3.org/2000/svg";
  const motions = new WeakMap();

  /** Return a new decorative <svg>; label the button around it, not the icon. */
  function icon(name) {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", `icon icon-${name}`);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    for (const [tag, attributes, motion] of ICONS[name]) {
      const node = document.createElementNS(SVG, tag);
      for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
      if (motion) {
        if (motion.r === "drawBack") node.setAttribute("pathLength", "1");
        node.style.transformBox = "view-box";
        node.style.transformOrigin = `${motion.o[0]}px ${motion.o[1]}px`;
        motions.set(node, motion);
      }
      svg.append(node);
    }
    return svg;
  }

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function play(svg) {
    if (reducedMotion.matches) return;
    for (const node of svg.children) {
      const motion = motions.get(node);
      if (!motion || node.getAnimations().length) continue;
      const [duration, keyframes] = RECIPES[motion.r](motion);
      node.animate(keyframes, { duration, delay: (motion.d ?? 0) * 1000, easing: "ease-in-out", fill: "backwards" });
    }
  }

  // Play on tap only: phones have no hover.
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    event.target.closest("a, button")?.querySelectorAll(".icon").forEach(play);
  });

  // Fill <span data-icon="name"> placeholders in the static HTML.
  for (const slot of document.querySelectorAll("[data-icon]")) slot.replaceWith(icon(slot.dataset.icon));

  window.icon = icon;
})();
