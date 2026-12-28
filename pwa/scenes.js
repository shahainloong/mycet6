"use strict";
/* Little animated scenes for example sentences (examples.js shows them above the sentence): the shared drawing kit.
 * The scenes themselves are in scenes/lessonNN.js, loaded with their lesson:
 *   addScenes(`extra keyframes`, ({ k, at, … }) => ({ word: `<svg parts>`, … }))
 * Key = the word in lower case, or a word id ("14-015") when one spelling has two entries.
 * Hand-drawn SVG, 320 x 150, page colours only (var(--…)), so they follow light and dark mode.
 * Motion is CSS: class "k" + style --a (keyframes, duration, easing, count) runs a few times and stops on a good
 * last frame. Shared keyframes s-… are in styles.css. Each scene shows what its sentence says. */
const SCENES = {};
const SCENE_KIT = (() => {
  const k = (anim, extra = "") => `class="k" style="--a:${anim};${extra}"`;
  const at = (x, y) => `transform-origin:${x}px ${y}px;`;
  const ground = (y) => `<path d="M16 ${y}H304" stroke="var(--line)" stroke-width="3" stroke-linecap="round"/>`;
  const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
  const eye = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="24" ry="28" fill="var(--panel)" stroke="var(--ink)" stroke-width="3"/>
    <g ${k("s-dart 2.4s ease-in-out 2")}><circle cx="${x}" cy="${y}" r="10" fill="var(--ink)"/><circle cx="${x + 3}" cy="${y - 4}" r="3" fill="var(--panel)"/></g>`;
  const car = (x, y) => `<g transform="translate(${x} ${y})">${carShape("var(--you)")}</g>`;

  const SKIN = "#F0C39A";
  const LINE = 'fill="none" stroke="var(--deep)" stroke-width="4" stroke-linecap="round"';     // drawn on faces: dark in both modes
  const eyes = (x, y, s = 1) => `<circle cx="${x - 17 * s}" cy="${y}" r="${5 * s}" fill="var(--deep)"/><circle cx="${x + 17 * s}" cy="${y}" r="${5 * s}" fill="var(--deep)"/>`;
  const carShape = (c) => `<path d="M0 14q0-8 8-8l7-8h20l8 8q9 0 9 8v4H0z" fill="${c}"/><path d="M17 0h7v6H12zM27 0h7l5 6H27z" fill="var(--panel)"/><circle cx="12" cy="19" r="6" fill="var(--ink)"/><circle cx="40" cy="19" r="6" fill="var(--ink)"/>`;
  const furn = (m) => `<g ${m(0)}><path d="M112 88h96v44h-96z" fill="var(--acc)"/><path d="M98 96h18v36H98zM204 96h18v36h-18zM112 112h96" fill="var(--acc)" stroke="var(--panel)" stroke-width="2.5"/></g>
    <g ${m(1)}><path d="M76 136V60" stroke="var(--ink)" stroke-width="4"/><path d="M62 62l8-28h14l8 28z" fill="var(--sun)"/></g><g ${m(2)}><path d="M234 104h32M240 104v32M260 104v32" stroke="#8A5A33" stroke-width="6" stroke-linecap="round"/><path d="M243 102h14l-2-13h-10z" fill="var(--you)"/><path d="M250 90q-14-8-10-22 12 6 10 22 0-18 12-22 2 16-12 22z" fill="var(--acc)"/></g>
    <g ${m(3)}><path d="M138 28h44v32h-44z" fill="var(--panel)" stroke="var(--you)" stroke-width="4"/><path d="M142 56l12-14 8 8 6-6 10 12z" fill="var(--acc)"/></g>`;
  const person = (x, y, c, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cy="-52" r="11" fill="${SKIN}"/><path d="M-15 0v-24q0-15 15-15t15 15V0z" fill="${c}"/></g>`;   // feet at (x, y)
  const house = (x, y, wall = "var(--panel)", roof = "var(--you)") => `<path d="M${x} ${y - 34}h46v34h-46z" fill="${wall}" stroke="var(--ink)" stroke-width="3"/><path d="M${x - 7} ${y - 32}l30-26 30 26z" fill="${roof}"/><path d="M${x + 17} ${y - 20}h12v20h-12z" fill="var(--deep)"/>`;
  const star = (x, y, r = 12, d = 0) => `<path d="M${x} ${y - r}l${r / 4} ${r * 0.75} ${r * 0.75} ${r / 4}-${r * 0.75} ${r / 4}-${r / 4} ${r * 0.75}-${r / 4}-${r * 0.75}-${r * 0.75}-${r / 4} ${r * 0.75}-${r / 4}z" fill="var(--sun)" ${k(`s-twinkle 1.4s ease-in-out ${d}s 3 both`, at(x, y))}/>`;
  const night = '<rect width="320" height="150" rx="10" fill="#0F2A3A"/>';
  return { k, at, ground, range, eye, car, SKIN, LINE, eyes, carShape, furn, person, house, star, night };
})();
function addScenes(css, make) {
  if (css) { const s = document.createElement("style"); s.textContent = css; document.head.append(s); }
  Object.assign(SCENES, make(SCENE_KIT));
}
