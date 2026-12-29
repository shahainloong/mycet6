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
  const arm = (d) => `<path d="${d}" fill="none" stroke="${SKIN}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;
  const pop = (d, x, y, s = 3.2) => k(`s-popin ${s}s cubic-bezier(.3,1.4,.5,1) ${d}s 1 both`, at(x, y));
  const tick = (x, y, c = "var(--acc)", s = 1) => `<path d="M${x - 9 * s} ${y}l${7 * s} ${8 * s} ${13 * s}-${16 * s}" fill="none" stroke="${c}" stroke-width="${5 * s}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const cross = (x, y, s = 9, c = "var(--you)") => `<path d="M${x - s} ${y - s}l${2 * s} ${2 * s}m0-${2 * s}l-${2 * s} ${2 * s}" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`;
  const heart = (x, y, s = 1, c = "var(--you)") => put(x, y, s, `<path d="M0 12q-22-14-11-25 8-6 11 4 3-10 11-4 11 11-11 25z" fill="${c}"/>`);
  const say = (x, y, w, h, tx, c = "var(--panel)") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="${c}" stroke="var(--ink)" stroke-width="3"/><path d="M${tx - 6} ${y + h - 1.5}l-3 13 15-13z" fill="${c}" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/><path d="M${tx - 6} ${y + h - 3}h15" stroke="${c}" stroke-width="4"/>`;
  const tree = (x, y, s = 1, c = "#3E8E5A") => put(x, y, s, `<path d="M0 0v-26" stroke="#8A5A33" stroke-width="7"/><circle cy="-40" r="19" fill="${c}"/><circle cx="-12" cy="-30" r="12" fill="${c}"/><circle cx="12" cy="-30" r="12" fill="${c}"/>`);
  const cloud = (x, y, c = "var(--mute)", s = 1) => put(x, y, s, `<path d="M-44 14q-8-22 14-22 8-20 30-14 20-10 28 10 20 0 16 26z" fill="${c}"/>`);
  const face = (x, y, r, m, c = SKIN) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x - r * 0.36}" cy="${y - r * 0.12}" r="${r * 0.11}" fill="var(--deep)"/><circle cx="${x + r * 0.36}" cy="${y - r * 0.12}" r="${r * 0.11}" fill="var(--deep)"/><path d="M${x - r * 0.36} ${y + r * (m < 0 ? 0.5 : 0.32)}q${r * 0.36} ${r * 0.4 * m} ${r * 0.72} 0" fill="none" stroke="var(--deep)" stroke-width="${Math.max(2, r * 0.09)}" stroke-linecap="round"/>`;
  const notes = (l) => l.map(([x, y, d]) => txt(x, y, 30, "♪", "var(--acc)", k(`s-bubble 1.7s ease-out ${d}s 3 both`, at(x, y)))).join("");
  const paper = (x, y, w, h, n = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="var(--panel)" stroke="var(--ink)" stroke-width="3.5"/>${range(n, (i) => `<path d="M${x + 12} ${y + 18 + i * 15}h${(w - 24) * (i % 3 === 2 ? 0.6 : 1)}" stroke="var(--line)" stroke-width="5" stroke-linecap="round"/>`)}`;
  const hair = (x, y, c, s = 1) => put(x, y - 52 * s, s / 0.85, `<path d="M-11 2q0-14 11-14t11 14l3 14h-6V0q-8 0-12-4-1 4-4 5v15h-6z" fill="${c}"/>`);   // on a person(x, y, …, s)
  const girl = (x, y, c, s = 1, h = "#6B4A2F") => person(x, y, c, s) + hair(x, y, h, s);
  const looks = (x, y, s, m) => put(x, y, s, `<circle cx="-4" cy="-50.5" r="1.4" fill="var(--deep)"/><circle cx="4" cy="-50.5" r="1.4" fill="var(--deep)"/><path d="M-3.5 ${m < 0 ? -44 : -46}q3.5 ${3.5 * m} 7 0" fill="none" stroke="var(--deep)" stroke-width="1.5" stroke-linecap="round"/>`);
  const guy = (x, y, c, s = 1, m = 1, h = "#6B4A2F") => person(x, y, c, s) + put(x, y, s, `<path d="M-11-53q0-12 11-12t11 12q-5-5-11-5t-11 5z" fill="${h}"/>`) + looks(x, y, s, m);   // person with short hair and a face; m: smile 1 … sad -1
  const gal = (x, y, c, s = 1, m = 1, h = "#6B4A2F") => girl(x, y, c, s, h) + looks(x, y, s, m);
  const cop = (x, y, s = 1) => person(x, y, "#1E4A7A", s) + put(x, y, s, '<path d="M-12-54q0-10 12-10t12 10l3 4h-30z" fill="#0F2A3A"/><circle cy="-58" r="2.4" fill="#F0B94F"/>');
  const arrow = (x, y, l = 30, c = "var(--ink)") => `<path d="M${x} ${y}h${l}m-10-10l10 10-10 10" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  const sweat = (x, y, d = 0) => `<path d="M${x} ${y}q8 12 0 17-8-5 0-17z" fill="#5BB7D9" ${k(`s-blink .8s linear ${d}s 6`)}/>`;
  const bolt = (x, y, s = 1, c = "var(--sun)") => put(x, y, s, `<path d="M4-24l-16 28h11L-6 24 14-6H3z" fill="${c}"/>`);
  const rain = (n = 16, d = 1, c = 6) => range(n, (i) => `<path d="M${30 + (i * 330) / n} -10l-4 12" stroke="#5BB7D9" stroke-width="3" stroke-linecap="round" ${k(`s-rain ${d}s linear ${((i * 7) % 10) / 10}s ${c} both`)}/>`);
  const sky = (c) => `<rect width="320" height="150" rx="10" fill="${c}"/>`;
  const bird = (x, y, c, s = 1) => put(x, y, s, `<path d="M-14-4l-20-6 4 14z" fill="${c}"/><ellipse rx="20" ry="13" fill="${c}"/><circle cx="16" cy="-13" r="10" fill="${c}"/><path d="M25-16l11 4-11 4z" fill="var(--sun)"/><path d="M-12-3q12 15 22 0z" fill="var(--deep)" opacity=".35"/><circle cx="19" cy="-15" r="2" fill="var(--deep)"/>`);
  const dog = (x, y, c, s = 1) => put(x, y, s, `<path d="M-27-24q-12-6-10-18" fill="none" stroke="${c}" stroke-width="6" stroke-linecap="round" ${k("s-sway .3s linear 16", at(-27, -24))}/><rect x="-30" y="-33" width="52" height="20" rx="9" fill="${c}"/><path d="M-24-18V-3M-13-18V-3M7-18V-3M16-18V-3" stroke="${c}" stroke-width="7" stroke-linecap="round"/><circle cx="24" cy="-40" r="12" fill="${c}"/><rect x="25" y="-42" width="21" height="11" rx="5" fill="${c}"/><circle cx="45" cy="-40" r="3" fill="var(--deep)"/><circle cx="28" cy="-44" r="2" fill="var(--deep)"/><path d="M20-51q-10 4-8 19 9 2 11-9z" fill="var(--deep)" opacity=".6"/>`);
  const think = (inner) => `<circle cx="84" cy="62" r="4" fill="var(--mark)" stroke="var(--ink)" stroke-width="2"/><circle cx="98" cy="50" r="7" fill="var(--mark)" stroke="var(--ink)" stroke-width="2"/><path d="M120 120q-22-14-10-42-4-36 32-40 14-32 56-26 36-10 54 16 42 4 36 42 14 34-20 46-10 18-40 12H156q-22 10-36-8z" fill="var(--mark)" stroke="var(--ink)" stroke-width="3"/>${inner}`;   // thought of a person at (48, 148) scale 1.5
  const bigFace = (x, y, r, m, h = "#6B4A2F", c = SKIN) => face(x, y, r, m, c) + `<path d="M${x - r} ${y - 4}q${r * 0.04}-${r * 0.95} ${r}-${r * 0.95}t${r} ${r * 0.95}q-${r * 0.4}-${r * 0.42} -${r}-${r * 0.42}t-${r} ${r * 0.42}z" fill="${h}"/>`;
  const crown = (x, y, s = 1) => put(x, y, s, '<path d="M-15 0v-18l8 8 7-12 7 12 8-8V0z" fill="var(--sun)" stroke="var(--deep)" stroke-width="1.5"/>');
  const suit = (x, y, s, tie = "#D93A2B") => person(x, y, "var(--ink)", s) + put(x, y, s, `<path d="M-6-38H6L0-20z" fill="var(--panel)"/><path d="M-2.500-36h5l1 11-3.500 6-3.500-6z" fill="${tie}"/>`);
  const judge = (x, y, s) => person(x, y, "var(--deep)", s) + put(x, y, s, `<path d="M-12-50q-2-16 12-16t12 16q3 6 1 12h-6v-12q-7-4-14 0v12h-6q-2-6 1-12z" fill="#E6ECEE" stroke="var(--deep)" stroke-width="1"/>`);
  const bike = (x, y, s, c) => put(x, y, s, `<g fill="none" stroke-width="4"><circle cx="-24" cy="-16" r="15" stroke="var(--ink)"/><circle cx="24" cy="-16" r="15" stroke="var(--ink)"/><path d="M-24-16l14-24h22l12 24M-10-40l12 24h-26M2-16l10-24-4-10h9M-14-46h10" stroke="${c}" stroke-linecap="round" stroke-linejoin="round"/></g>`);
  const wood = (y) => `<path d="M10 ${y}h300v10H10z" fill="#8A5A33"/>`;
  const steam = (x, y, d = 0) => `<path d="M${x} ${y}q8-8 0-16t0-14" fill="none" stroke="var(--mute)" stroke-width="5" stroke-linecap="round" ${k(`s-steam 1.6s ease-out ${d}s 4 both`, "--dx:4px;")}/>`;
  return { k, at, ground, range, eye, car, SKIN, LINE, eyes, carShape, furn, person, house, star, night, put, txt, flame, bill, coin, cactus, sun, waves, plane, glass, gown,
    arm, pop, tick, cross, heart, say, tree, cloud, face, notes, paper, hair, girl, cop, arrow, sweat, bolt, rain, sky, bird, dog, think, bigFace, crown, suit, judge, bike, wood, steam, guy, gal };
})();
function addScenes(css, make) {
  if (css) { const s = document.createElement("style"); s.textContent = css; document.head.append(s); }
  Object.assign(SCENES, make(SCENE_KIT));
}
