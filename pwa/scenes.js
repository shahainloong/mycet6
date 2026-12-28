"use strict";
/* Little animated scenes for example sentences (examples.js shows them above the sentence): the shared drawing kit.
 * The scenes themselves are in scenes/lessonNN.js, loaded with their lesson:
 *   addScenes(`extra keyframes`, ({ k, at, … }) => ({ word: `<svg parts>`, … }))
 * Key = the word in lower case, or a word id ("14-015") when one spelling has two entries.
 * Hand-drawn SVG, 320 x 150, page colours only (var(--…)), so they follow light and dark mode.
 * Motion is CSS: class "k" + style --a (keyframes, duration, easing, count) runs a few times and stops on a good
 * last frame. Shared keyframes s-… and t-… are in styles.css. Each scene shows what its sentence says. */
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
  const put = (x, y, s, inner) => `<g transform="translate(${x} ${y}) scale(${s})">${inner}</g>`;
  const txt = (x, y, size, s, fill = "var(--ink)", extra = "") => `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" fill="${fill}" text-anchor="middle" ${extra}>${s}</text>`;
  const flame = (x, y, s = 1) => put(x, y, s, `<path d="M0 0q-22 0-22-22 0-14 12-24 0 10 6 12-2-18 10-30 0 16 10 24 8 8 8 18 0 22-24 22z" fill="var(--you)"/><path d="M0 0q-11 0-11-11 0-8 9-17 0 7 6 10 7 5 7 9 0 9-11 9z" fill="var(--sun)"/>`);
  const bill = (x, y) => `<rect x="${x}" y="${y}" width="40" height="22" rx="2" fill="var(--acc)"/><circle cx="${x + 20}" cy="${y + 11}" r="6" fill="var(--panel)"/>`;
  const coin = (x, y, r = 11) => `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--sun)" stroke="var(--deep)" stroke-width="2"/>${txt(x, y + r * 0.45, r * 1.3, "$", "var(--deep)")}`;
  const cactus = (x, y) => `<path d="M${x} ${y}v-56M${x - 18} ${y - 40}v10q0 8 18 8M${x + 18} ${y - 48}v12q0 8-18 8" fill="none" stroke="#3E8E5A" stroke-width="11" stroke-linecap="round"/>`;
  const sun = (x, y, r = 18) => `<g ${k("s-spin 9s linear 1", at(x, y))}><circle cx="${x}" cy="${y}" r="${r}" fill="var(--sun)"/>${range(8, (i) => `<path d="M${x} ${y - r - 5}v-9" stroke="var(--sun)" stroke-width="5" stroke-linecap="round" transform="rotate(${i * 45} ${x} ${y})"/>`)}</g>`;
  const waves = (y) => [0, 1].map((r) => `<path d="M-40 ${y + r * 15}q20-10 40 0${"t40 0".repeat(10)}V170H-40z" fill="var(--acc)" opacity="${r ? 0.9 : 0.55}" ${k(`s-sea${r} 3.6s linear 2`)}/>`).join("");
  const plane = (c) => `<path d="M0 0q34-8 62-6 12 2 12 7t-12 6H8L-6-12h8zM30 4L14 26h10L46 5z" fill="${c}"/>`;
  const glass = (x, y) => `<circle cx="${x}" cy="${y}" r="23" fill="var(--mark)" fill-opacity=".45" stroke="var(--ink)" stroke-width="6"/><path d="M${x + 17} ${y + 17}l22 23" stroke="var(--ink)" stroke-width="9" stroke-linecap="round"/>`;
  const gown = (x, y, c, s = 1) => person(x, y, c, s) + put(x, y - 52 * s, s, '<path d="M0-20l20 8-20 8-20-8z" fill="var(--ink)"/><path d="M16-11v12" stroke="var(--sun)" stroke-width="2.5"/>');
  return { k, at, ground, range, eye, car, SKIN, LINE, eyes, carShape, furn, person, house, star, night, put, txt, flame, bill, coin, cactus, sun, waves, plane, glass, gown };
})();
function addScenes(css, make) {
  if (css) { const s = document.createElement("style"); s.textContent = css; document.head.append(s); }
  Object.assign(SCENES, make(SCENE_KIT));
}
