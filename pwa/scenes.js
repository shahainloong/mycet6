"use strict";
/* Little animated scenes for example sentences (examples.js shows them above the sentence).
 * Hand-drawn SVG, 320 x 150, page colours only (var(--…)), so they follow light and dark mode.
 * Motion is CSS: class "k" + style --a (keyframes, duration, easing, count) runs a few times and stops on a good
 * last frame. Keyframes s-… are in styles.css. Each scene shows what its sentence says. */
const SCENES = (() => {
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

  return {
    // Flip the pancake when the edges turn brown.
    flip: `${range(3, (i) => `<path d="M${125 + i * 24} 142q-7-8 0-16" fill="none" stroke="var(--you)" stroke-width="5" stroke-linecap="round" ${k(`s-flick .5s ease-in-out ${i * 0.1}s 10`, at(125 + i * 24, 140))}/>`)}
      <g ${k("s-toss 1.7s cubic-bezier(.3,0,.5,1) 3", at(150, 100))}><ellipse cx="150" cy="100" rx="44" ry="10" fill="#A9682B"/><ellipse cx="150" cy="97" rx="37" ry="6" fill="#F2C879"/></g>
      <path d="M92 100h116q-4 18-20 18h-76q-16 0-20-18z" fill="var(--ink)"/><path d="M206 104l72-12" stroke="var(--ink)" stroke-width="9" stroke-linecap="round"/>`,
    // Paper boats can float for only a few minutes.
    float: `<g ${k("s-bob 2.4s ease-in-out 3", at(160, 90))}><path d="M160 30l30 48h-60z" fill="var(--panel)" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>
      <path d="M106 78h108l-22 26h-64z" fill="var(--panel)" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/><path d="M160 30v48" stroke="var(--ink)" stroke-width="2"/></g>
      ${[0, 1].map((r) => `<path d="M-40 ${98 + r * 20}q20-12 40 0${"t40 0".repeat(10)}V160H-40z" fill="var(--acc)" opacity="${r ? 0.9 : 0.55}" ${k(`s-sea${r} 3.6s linear 2`)}/>`).join("")}`,
    // Our sales fluctuate a lot from month to month.
    fluctuate: `<path d="M44 16v112h240" fill="none" stroke="var(--line)" stroke-width="3" stroke-linecap="round"/>
      <path d="M50 96l34-42 34 50 34-74 34 60 34-38 34 52 26-60" pathLength="100" fill="none" stroke="var(--acc)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="100" ${k("s-draw 2.6s ease-in-out 2")}/>
      ${range(7, (i) => `<path d="M${84 + i * 34 - (i === 6 ? 8 : 0)} 128v5" stroke="var(--line)" stroke-width="3"/>`)}`,
    // Flags flutter in the wind outside the hotel.
    flutter: `${ground(138)}${[70, 190].map((x, f) => `<path d="M${x} 138V18" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/>
      ${range(9, (i) => `<rect x="${x + 3 + i * 8}" y="22" width="8.6" height="44" fill="var(--${f ? "you" : "acc"})" ${k(`s-ripple .9s ease-in-out ${(-0.1 * i).toFixed(1)}s 8`, `--r:${i}px;`)}/>`)}`).join("")}`,
    // I like coffee with a lot of milk foam on top.
    foam: `<path d="M106 66h96v44q0 26-28 26h-40q-28 0-28-26z" fill="var(--you)"/><path d="M202 78q28-2 28 18t-30 18" fill="none" stroke="var(--you)" stroke-width="9"/>
      <g fill="var(--panel)" stroke="var(--ink)" stroke-width="2.5"><path d="M100 68q-6-16 12-18 4-14 20-10 10-12 24-2 16-8 24 4 20-2 18 14 12 4 8 12z" stroke-linejoin="round" ${k("s-puff 1.6s ease-in-out 3", at(154, 68))}/>
      ${[[122, 44, 6], [146, 38, 8], [170, 42, 5], [186, 48, 7], [134, 34, 4], [160, 32, 5]].map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" ${k(`s-bubble 1.9s ease-out ${i * 0.28}s 3 both`, at(x, y))}/>`).join("")}</g>`,
    // Please fold the letter and put it in the envelope.
    fold: `<path d="M196 58h96v64h-96z" fill="var(--mark)" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>
      <g ${k("s-post 3.4s ease-in-out 2 both")}><rect x="60" y="66" width="76" height="46" fill="var(--panel)" stroke="var(--ink)" stroke-width="3"/>
        <g ${k("s-crease 3.4s ease-in-out 2 both", at(98, 66))}><rect x="60" y="20" width="76" height="46" fill="var(--panel)" stroke="var(--ink)" stroke-width="3"/><path d="M72 34h52M72 46h40" stroke="var(--line)" stroke-width="4"/></g></g>
      <path d="M196 58l48 38 48-38v64h-96z" fill="var(--panel)" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>`,
    // The fragrance of flowers filled the whole room.
    fragrance: `<path d="M136 100h48l-6 38h-36z" fill="var(--ink)"/>${[[142, 62], [160, 46], [178, 62]].map(([x, y], f) => `<path d="M160 102L${x} ${y}" stroke="var(--acc)" stroke-width="4"/>
      <g ${k(`s-sway 2.4s ease-in-out ${f * 0.2}s 3`, at(160, 102))}>${range(5, (i) => `<ellipse cx="${x}" cy="${y - 8}" rx="6" ry="9" fill="var(--you)" transform="rotate(${i * 72} ${x} ${y})"/>`)}<circle cx="${x}" cy="${y}" r="5" fill="var(--sun)"/></g>`).join("")}
      ${[[104, -1], [216, 1], [80, -1], [240, 1]].map(([x, d], i) => `<path d="M${x} 92q${10 * d}-12 0-24t0-24" fill="none" stroke="var(--acc)" stroke-width="4" stroke-linecap="round" ${k(`s-scent 2.6s ease-out ${i * 0.35}s 2 both`, `--dx:${26 * d}px;`)}/>`).join("")}`,
    // They live on the fringe of the city.
    fringe: `${ground(132)}<g fill="var(--acc)">${[[196, 56], [222, 88], [250, 70], [276, 100]].map(([x, h], i) => `<rect x="${x}" y="${132 - h}" width="24" height="${h}" opacity="${0.55 + i * 0.13}"/>`).join("")}</g>
      <path d="M176 24v104" stroke="var(--line)" stroke-width="3" stroke-dasharray="6 7"/>
      <g ${k("s-hop 1.3s ease-in-out 4", at(130, 132))}><path d="M112 104h38v28h-38z" fill="var(--panel)" stroke="var(--ink)" stroke-width="3"/><path d="M106 106l25-22 25 22z" fill="var(--you)"/><path d="M126 116h11v16h-11z" fill="var(--ink)"/></g>`,
    // Rising fuel prices make travel more expensive.
    fuel: `${ground(136)}<rect x="74" y="30" width="62" height="106" rx="7" fill="var(--you)"/><rect x="84" y="42" width="42" height="26" rx="3" fill="var(--panel)"/>
      <path d="M136 62h12q8 0 8 8v36q0 9 8 9t8-9V60l-14-14" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      ${[28, 46, 66, 88].map((h, i) => `<rect x="${200 + i * 24}" y="${134 - h}" width="17" height="${h}" fill="var(--acc)" ${k(`s-rise 2.6s ease-out ${i * 0.3}s 2 both`, at(208, 134))}/>`).join("")}
      <path d="M93 60l8-8 7 5 10-9" fill="none" stroke="var(--ink)" stroke-width="3"/>`,
    // The lights went out because a fuse had blown.
    fuse: `<rect x="0" y="0" width="320" height="150" fill="var(--ink)" ${k("s-dark 3.4s linear 2 both")}/><path d="M160 0v26" stroke="var(--mute)" stroke-width="4"/>
      <circle cx="160" cy="62" r="54" fill="var(--sun)" ${k("s-lit 3.4s linear 2 both")}/><path d="M160 34q26 0 26 27 0 12-10 21v10h-32V82q-10-9-10-21 0-27 26-27z" fill="var(--panel)" stroke="var(--mute)" stroke-width="3"/>
      <path d="M150 74l5-13 5 9 5-9 5 13" fill="none" stroke="var(--you)" stroke-width="3" stroke-linejoin="round"/>
      <g stroke="var(--you)" stroke-width="4" stroke-linecap="round" ${k("s-spark 3.4s linear 2 both", at(250, 100))}><path d="M250 78v-12M250 122v12M228 100h-12M272 100h12M234 84l-8-8M266 116l8 8M266 84l8-8M234 116l-8 8"/></g>
      <rect x="226" y="92" width="48" height="16" rx="4" fill="var(--panel)" stroke="var(--mute)" stroke-width="3"/>`,
    // There are billions of stars in our galaxy.
    galaxy: `<rect width="320" height="150" rx="10" fill="#0F2A3A"/><g transform="translate(160 75) scale(1 .55)"><g ${k("s-spin 9s linear 1", "transform-origin:0 0;")}>
      ${range(84, (i) => { const arm = i % 3, r = 12 + (i / 84) * 112, a = arm * 2.094 + r / 26 + Math.sin(i * 7) * 0.22; return `<circle cx="${(Math.cos(a) * r).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" r="${(1.3 + (i * 13 % 7) / 3).toFixed(1)}" fill="${["#fff", "#7FD6C6", "#F0B94F"][i * 5 % 3]}"/>`; })}
      </g><circle r="15" fill="#FFF3D6"/></g>${range(14, (i) => `<circle cx="${(i * 83) % 312 + 4}" cy="${(i * 47) % 142 + 4}" r="1.4" fill="#fff" ${k(`s-blink 1.4s ease-in-out ${(i % 5) * 0.25}s 6`)}/>`)}`,
    // Could you take out the garbage before you leave?
    garbage: `${ground(136)}<g ${k("s-drop 2s cubic-bezier(.5,0,.8,.6) 3 both")}><path d="M138 20q-6-10 6-8l16 8 16-8q12-2 6 8 20 12 16 34-6 16-38 16t-38-16q-4-22 16-34z" fill="var(--ink)" transform="translate(48 26) scale(.7)"/></g>
      <path d="M122 72h76l-7 64h-62z" fill="var(--acc)"/><path d="M116 66h88v10h-88z" fill="var(--acc)"/><path d="M144 88l3 36M160 88v36M176 88l-3 36" stroke="var(--panel)" stroke-width="4" stroke-linecap="round"/>`,
    // We did a quick survey to gauge customer interest.
    gauge: `<path d="M76 122a84 84 0 0 1 42-73" fill="none" stroke="var(--you)" stroke-width="18"/><path d="M118 49a84 84 0 0 1 84 0" fill="none" stroke="var(--sun)" stroke-width="18"/><path d="M202 49a84 84 0 0 1 42 73" fill="none" stroke="var(--acc)" stroke-width="18"/>
      <g ${k("s-needle 2.8s cubic-bezier(.4,0,.2,1) 2 both", at(160, 122))}><path d="M155 122L160 56l5 66z" fill="var(--ink)"/></g><circle cx="160" cy="122" r="11" fill="var(--ink)"/>`,
    // Don't forget to pack your rain gear for the trip.
    gear: `${range(16, (i) => `<path d="M${14 + (i * 61) % 300} ${-20 - (i * 37) % 60}l-4 14" stroke="var(--acc)" stroke-width="3" stroke-linecap="round" ${k(`s-rain 1s linear ${((i * 7) % 10) / 10}s 7 both`)}/>`)}
      <g ${k("s-tilt 2.2s ease-in-out 3", at(160, 128))}><path d="M160 26v94q0 14 12 14t12-12" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/>
      <path d="M84 84q6-56 76-58 70 2 76 58-12-12-25 0-13-12-26 0-12-12-25 0-13-12-25 0-13-12-26 0-13-12-25 0z" fill="var(--you)"/></g>`,
    // Solar panels generate enough power for the whole building.
    generate: `${ground(136)}<g ${k("s-spin 8s linear 1", at(56, 38))}>${range(8, (i) => `<path d="M56 12v-9" stroke="var(--sun)" stroke-width="5" stroke-linecap="round" transform="rotate(${i * 45} 56 38)"/>`)}</g><circle cx="56" cy="38" r="19" fill="var(--sun)"/>
      <path d="M92 74h56l14 40h-58z" fill="var(--acc)"/><path d="M120 74l8 40M98 94h56" stroke="var(--panel)" stroke-width="3"/><path d="M130 114v22" stroke="var(--ink)" stroke-width="5"/>
      <path d="M134 126h84" stroke="var(--sun)" stroke-width="4" stroke-dasharray="8 8" ${k("s-flow .6s linear 12")}/>
      <rect x="218" y="40" width="64" height="96" fill="var(--ink)"/>${range(9, (i) => `<rect x="${227 + (i % 3) * 18}" y="${50 + Math.floor(i / 3) * 24}" width="11" height="14" fill="var(--sun)" ${k(`s-on 3.4s linear ${(i * 0.14).toFixed(2)}s 2 both`)}/>`)}`,
    // A gigantic tree blocked the road after the storm.
    gigantic: `${ground(138)}<g ${k("s-fall 3s cubic-bezier(.6,0,.9,.6) 2 both", at(84, 136))}><path d="M74 138l5-70h12l5 70z" fill="#8A5A33"/><g fill="var(--acc)"><circle cx="84" cy="44" r="32"/><circle cx="58" cy="62" r="22"/><circle cx="110" cy="62" r="22"/></g></g>
      <g ${k("s-brake 3s ease-out 2 both")}>${car(246, 113)}</g>`,
    // I only had time to glance at your email.
    glance: `${eye(112, 74)}${eye(168, 74)}<g transform="translate(226 54)"><path d="M0 0h62v42H0z" fill="var(--panel)" stroke="var(--you)" stroke-width="3" stroke-linejoin="round"/><path d="M0 0l31 24L62 0" fill="none" stroke="var(--you)" stroke-width="3" stroke-linejoin="round"/></g>`,
    // The glare of the sun made it hard to drive.
    glare: `${ground(136)}<circle cx="226" cy="58" r="84" fill="var(--sun)" opacity=".2" ${k("s-flare 1.8s ease-in-out 3", at(226, 58))}/>
      <g stroke="var(--sun)" stroke-width="6" stroke-linecap="round" ${k("s-flare 1.8s ease-in-out 3", at(226, 58))}>${range(10, (i) => `<path d="M226 20V6" transform="rotate(${i * 36} 226 58)"/>`)}</g><circle cx="226" cy="58" r="28" fill="var(--sun)"/>
      <g ${k("s-wobble 1.2s ease-in-out 4")}>${car(74, 111)}</g>`,
    // Skaters glide across the ice with no effort at all.
    glide: `<path d="M8 128q152-16 304 0v22H8z" fill="var(--mark)"/><path d="M40 132q110-12 236 0" fill="none" stroke="var(--acc)" stroke-width="2.5" pathLength="100" stroke-dasharray="100" ${k("s-draw 3s ease-in-out 2")}/>
      <g ${k("s-skate 3s ease-in-out 2 both")}><g fill="none" stroke="var(--ink)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M162 60l-10 30 16 14-2 18M152 90l-32 10-14-8M160 66l28 2M158 66l-30-6"/></g>
      <circle cx="168" cy="44" r="11" fill="var(--ink)"/><path d="M158 54q8 8 16 2l-24 12-16-6z" fill="var(--you)"/><path d="M154 126h26M98 86l-6 14" stroke="var(--acc)" stroke-width="4" stroke-linecap="round"/></g>`,
    // The city lights glitter on the river at night.
    glitter: `<rect width="320" height="150" rx="10" fill="#0F2A3A"/><g fill="#1E4A5C">${[[10, 40], [44, 62], [80, 34], [112, 70], [150, 48], [184, 76], [222, 42], [252, 64], [288, 36]].map(([x, h]) => `<rect x="${x}" y="${92 - h}" width="26" height="${h}"/>`).join("")}</g>
      ${range(22, (i) => `<rect x="${18 + (i * 53) % 288}" y="${52 + (i * 17) % 36}" width="5" height="6" fill="#F0B94F" ${k(`s-blink 1.1s ease-in-out ${((i * 3) % 10) / 10}s 6`)}/>`)}
      <rect y="92" width="320" height="58" fill="#0B4650"/>${range(20, (i) => `<path d="M${12 + (i * 71) % 290} ${100 + (i * 13) % 44}h${8 + (i * 5) % 12}" stroke="${i % 3 ? "#F0B94F" : "#fff"}" stroke-width="2.6" stroke-linecap="round" ${k(`s-blink .9s ease-in-out ${((i * 7) % 10) / 10}s 7`)}/>`)}`,
    // The candles glow softly on the dinner table.
    glow: `<path d="M50 126h220v12H50z" fill="var(--ink)"/>${[[110, 48], [160, 64], [210, 42]].map(([x, h], i) => `<circle cx="${x}" cy="${112 - h}" r="36" fill="var(--sun)" opacity=".22" ${k(`s-halo 1.8s ease-in-out ${i * 0.3}s 4`, at(x, 112 - h))}/>
      <rect x="${x - 9}" y="${126 - h}" width="18" height="${h}" rx="3" fill="var(--you)"/><path d="M${x} ${122 - h}q-12-10 0-28 12 18 0 28z" fill="var(--sun)" ${k(`s-flick .7s ease-in-out ${i * 0.15}s 10`, at(x, 122 - h))}/>`).join("")}`,
    // His face began to flush when everyone looked at him.
    flush: `${[[48, 50], [272, 50], [40, 112], [280, 112]].map(([x, y]) => `<g><ellipse cx="${x - 10}" cy="${y}" rx="9" ry="11" fill="var(--panel)" stroke="var(--ink)" stroke-width="2.5"/><ellipse cx="${x + 12}" cy="${y}" rx="9" ry="11" fill="var(--panel)" stroke="var(--ink)" stroke-width="2.5"/>
      <g ${k("s-look 3.2s ease-in-out 2 both", `--dx:${x < 160 ? 4 : -4}px;--dy:${y < 80 ? 4 : -4}px;`)}><circle cx="${x - 10}" cy="${y}" r="4" fill="var(--ink)"/><circle cx="${x + 12}" cy="${y}" r="4" fill="var(--ink)"/></g></g>`).join("")}
      <circle cx="160" cy="78" r="52" fill="${SKIN}"/><circle cx="160" cy="78" r="52" fill="#E2453A" ${k("s-redden 3.2s ease-in-out 2 both")}/>
      <g fill="#D5281F" ${k("s-redden2 3.2s ease-in-out 2 both")}><ellipse cx="129" cy="92" rx="13" ry="8"/><ellipse cx="191" cy="92" rx="13" ry="8"/></g>${eyes(160, 72)}<path d="M146 104q7-6 14 0t14 0" ${LINE}/>`,
    // The office has old fluorescent lights that keep blinking.
    fluorescent: `<path d="M110 0v20M210 0v20" stroke="var(--mute)" stroke-width="3"/><path d="M84 36h152l44 92H40z" fill="var(--sun)" fill-opacity=".3" ${k("s-tube 2.4s linear 3")}/><rect x="80" y="18" width="160" height="9" rx="3" fill="var(--mute)"/>
      <rect x="88" y="27" width="144" height="10" rx="5" fill="#FFF6D8" stroke="var(--sun)" stroke-width="2.5" ${k("s-tube 2.4s linear 3")}/><path d="M96 112h128M108 112v28M212 112v28" stroke="var(--ink)" stroke-width="6" stroke-linecap="round"/><path d="M138 82h44v26h-44zM160 108v4" fill="var(--acc)" stroke="var(--ink)" stroke-width="3"/>`,
    // Turn off your phone so you can focus on the report.
    focus: `<g ${k("s-blur 3.4s ease-in-out 2 both")}><rect x="112" y="14" width="96" height="122" rx="4" fill="var(--panel)" stroke="var(--ink)" stroke-width="3"/><path d="M126 34h48" stroke="var(--you)" stroke-width="7"/><path d="M126 52h68M126 64h68M126 76h52" stroke="var(--mute)" stroke-width="4"/><path d="M132 124v-16M148 124V98M164 124v-10M180 124V92" stroke="var(--acc)" stroke-width="10"/></g>
      <g fill="none" stroke="var(--acc)" stroke-width="4" stroke-linecap="round" ${k("s-frame 3.4s ease-in-out 2 both", at(160, 75))}><path d="M92 24V6h22M228 24V6h-22M92 126v18h22M228 126v18h-22"/></g>`,
    // He fell off his bike and fractured his arm.
    fracture: `<g fill="var(--panel)" stroke="var(--ink)" stroke-width="3.5" stroke-linejoin="round"><path d="M156 60H92q-4-18-20-12t-8 20q-14 6-6 18t20 6q10 12 14-2h70l-10-10 12-8z" ${k("s-crackl 2.6s cubic-bezier(.3,1.5,.5,1) 2 both", at(156, 75))}/>
      <path d="M156 60h72q4-18 20-12t8 20q14 6 6 18t-20 6q-10 12-14-2h-66l-10-10 12-8z" ${k("s-crackr 2.6s cubic-bezier(.3,1.5,.5,1) 2 both", at(156, 75))}/></g>
      <path d="M160 40V18M140 44l-12-18M180 44l12-18" stroke="var(--you)" stroke-width="5" stroke-linecap="round" ${k("s-spark2 2.6s linear 2 both", at(160, 50))}/>`,
    // Be careful with that box; the glasses inside are fragile.
    fragile: `${ground(138)}<g ${k("s-teeter 1.5s ease-in-out 4", at(160, 138))}><g fill="var(--mark)" stroke="var(--acc)" stroke-width="3"><path d="M122 30h26l-4 26h-18zM135 56v20M172 30h26l-4 26h-18zM185 56v20"/></g><path d="M98 68h124v70H98z" fill="#D9A066"/><path d="M98 68h124" stroke="var(--ink)" stroke-width="3"/>
      <path d="M150 88h20l-3 16h-14zM160 104v14M151 119h18" fill="none" stroke="var(--you)" stroke-width="4" stroke-linejoin="round"/></g>`,
    // Things got frantic in the last hour before the deadline.
    frantic: `<g ${k("s-tremble .16s linear 26")}><circle cx="160" cy="80" r="54" fill="var(--panel)" stroke="var(--ink)" stroke-width="6"/>${range(12, (i) => `<path d="M160 34v7" stroke="var(--ink)" stroke-width="4" transform="rotate(${i * 30} 160 80)"/>`)}
      <path d="M160 80V44" stroke="var(--you)" stroke-width="5" stroke-linecap="round" ${k("s-spin .5s linear 8", at(160, 80))}/><path d="M160 80V56" stroke="var(--ink)" stroke-width="7" stroke-linecap="round" ${k("s-spin 4s linear 1", at(160, 80))}/><circle cx="160" cy="80" r="6" fill="var(--ink)"/><path d="M112 34l-14-12M208 34l14-12" stroke="var(--you)" stroke-width="9" stroke-linecap="round"/></g>
      ${[[54, 40], [44, 84], [262, 44], [270, 92]].map(([x, y], i) => `<path d="M${x} ${y}l14-5 4 18-14 4z" fill="var(--panel)" stroke="var(--mute)" stroke-width="2.5" ${k(`s-scatter 1.1s ease-in-out ${i * 0.2}s 4`, at(x + 8, y + 8))}/>`).join("")}`,
    // The bank called me about a possible credit card fraud.
    fraud: `<g ${k("s-hop 1.6s ease-in-out 3", at(150, 120))}><rect x="82" y="36" width="136" height="84" rx="10" fill="var(--acc)"/><path d="M82 60h136" stroke="var(--ink)" stroke-width="14"/><path d="M98 98h44M98 108h28" stroke="var(--panel)" stroke-width="4"/></g>
      <g ${k("s-warn 1s ease-in-out 5", at(226, 44))}><path d="M226 10l32 56h-64z" fill="var(--sun)" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/><path d="M226 30v18M226 56v1" stroke="var(--ink)" stroke-width="6" stroke-linecap="round"/></g>`,
    // She makes frequent trips to Singapore for work.
    frequent: `<path d="M56 112Q160 0 264 112" fill="none" stroke="var(--line)" stroke-width="3" stroke-dasharray="7 8"/>${[56, 264].map((x, i) => `<path d="M${x} 134q-17-20-17-30a17 17 0 0 1 34 0q0 10-17 30z" fill="var(--${i ? "you" : "acc"})"/><circle cx="${x}" cy="104" r="6" fill="var(--panel)"/>`).join("")}
      <g ${k("s-flight 1.5s ease-in-out 4 alternate both", "transform-origin:0 0;")}><path d="M22 0q0-4-8-4H4L-8-18h-6l6 14h-10l-6-7h-5l4 11-4 11h5l6-7h10l-6 14h6L4 4h10q8 0 8-4z" fill="var(--ink)"/></g>`,
    // The frequency of extreme weather is increasing.
    frequency: `<path d="M20 75H300" stroke="var(--line)" stroke-width="3"/><path d="M${range(281, (i) => `${i ? "L" : ""}${20 + i} ${(75 - 44 * Math.sin((i / 280) ** 2.1 * 62)).toFixed(1)}`)}" stroke-linejoin="round" pathLength="100" fill="none" stroke="var(--acc)" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="100" ${k("s-draw 3s linear 2")}/>`,
    // Unclear roles often cause friction within a team.
    friction: `<g ${k("s-rubl .6s ease-in-out 8")}><path d="M64 22h170v40q-9 8-17 0t-17 0-17 0-17 0-17 0-17 0-17 0-17 0-17 0-17 0z" fill="var(--acc)"/></g><g ${k("s-rubr .6s ease-in-out 8")}><path d="M86 126h170V74q-9-8-17 0t-17 0-17 0-17 0-17 0-17 0-17 0-17 0-17 0-17 0z" fill="var(--you)"/></g>
      ${[[76, 70, -1], [246, 66, 1], [66, 82, -1], [258, 78, 1]].map(([x, y, d], i) => `<path d="M${x} ${y}l${14 * d} ${i < 2 ? -8 : 6}" stroke="var(--sun)" stroke-width="5" stroke-linecap="round" ${k(`s-blink .3s linear ${i * 0.1}s 14`)}/>`).join("")}`,
    // I understand your frustration with the slow service.
    frustration: `<circle cx="98" cy="78" r="48" fill="${SKIN}"/>${eyes(98, 76)}<path d="M72 58l18 8M124 58l-18 8" ${LINE}/><path d="M82 106q16-12 32 0" ${LINE}/><path d="M66 24q8-12 16 0t16 0 16 0" fill="none" stroke="var(--you)" stroke-width="4" stroke-linecap="round" ${k("s-tremble .2s linear 24")}/>
      <rect x="184" y="34" width="106" height="78" rx="8" fill="var(--panel)" stroke="var(--ink)" stroke-width="4"/><g ${k("s-spin 1.1s steps(8) 5", at(237, 66))}>${range(8, (i) => `<circle cx="237" cy="50" r="3.6" fill="var(--acc)" opacity="${(0.2 + i * 0.1).toFixed(1)}" transform="rotate(${i * 45} 237 66)"/>`)}</g><path d="M204 98h66" stroke="var(--line)" stroke-width="6" stroke-linecap="round"/><path d="M204 98h14" stroke="var(--acc)" stroke-width="6" stroke-linecap="round"/>`,
    // The city will fund a new library next year.
    fund: `${ground(138)}<path d="M176 66l56-34 56 34z" fill="var(--acc)"/><path d="M182 126h100v12H182z" fill="var(--acc)"/><path d="M192 72v50M218 72v50M246 72v50M272 72v50" stroke="var(--acc)" stroke-width="10"/>
      ${range(4, (i) => `<g ${k(`s-coin 2.4s ease-in ${i * 0.35}s 2 both`)}><circle cx="62" cy="70" r="15" fill="var(--sun)" stroke="var(--ink)" stroke-width="3"/><path d="M62 62v16" stroke="var(--ink)" stroke-width="3"/></g>`)}`,
    // My boss was furious when the system crashed again.
    furious: `<g ${k("s-tremble .14s linear 30")}><circle cx="160" cy="84" r="50" fill="${SKIN}"/><circle cx="160" cy="84" r="50" fill="#E2453A" ${k("s-redden 2.2s ease-out 2 both")}/>${eyes(160, 80)}<path d="M130 58l22 12M190 58l-22 12" stroke="var(--deep)" stroke-width="7" stroke-linecap="round"/><path d="M140 114q20-20 40 0z" fill="var(--deep)"/></g>
      ${[[98, -1], [222, 1]].map(([x, d]) => range(3, (i) => `<circle cx="${x}" cy="72" r="${8 + i * 2}" fill="var(--mute)" ${k(`s-steam 1.1s ease-out ${i * 0.22}s 4 both`, `--dx:${46 * d}px;`)}/>`)).join("")}`,
    // She slammed the door in fury.
    fury: `${ground(138)}<path d="M112 12h88v126h-88z" fill="var(--deep)" stroke="var(--ink)" stroke-width="6"/><g ${k("s-slam 2.2s cubic-bezier(.7,0,1,.6) 2 both", at(115, 75))}><path d="M115 15h82v121h-82z" fill="var(--you)"/><path d="M127 28h58v40h-58zM127 80h58v44h-58z" fill="none" stroke="var(--panel)" stroke-width="3" opacity=".6"/><circle cx="188" cy="76" r="5" fill="var(--sun)"/></g>
      <g stroke="var(--you)" stroke-width="5" stroke-linecap="round" ${k("s-bang 2.2s linear 2 both", at(200, 75))}><path d="M216 44l18-12M222 66h24M222 88l22 8M96 44L78 32M90 66H66M90 88l-22 8"/></g>`,
    // It took us a month to furnish the new apartment.
    furnish: `<path d="M50 10h220v128H50z" fill="var(--mark)" stroke="var(--ink)" stroke-width="4"/>${furn((i) => k(`s-popin 3.6s cubic-bezier(.3,1.5,.5,1) ${i * 0.45}s 1 both`))}`,
    // We bought some second-hand furniture online.
    furniture: `${ground(136)}${furn((i) => k(`s-dropin 3s cubic-bezier(.3,1.2,.5,1) ${i * 0.3}s 1 both`))}`,
    // The restaurant serves a fusion of Thai and French food.
    fusion: `<g style="mix-blend-mode:normal"><circle cx="118" cy="75" r="50" fill="var(--acc)" opacity=".85" ${k("s-meetl 2.8s cubic-bezier(.5,0,.2,1) 2 both")}/><circle cx="202" cy="75" r="50" fill="var(--you)" opacity=".75" ${k("s-meetr 2.8s cubic-bezier(.5,0,.2,1) 2 both")}/></g>
      <path d="M160 48l7 18 19 1-15 12 5 19-16-11-16 11 5-19-15-12 19-1z" fill="var(--sun)" ${k("s-star 2.8s ease-out 2 both", at(160, 75))}/>`,
    // Starting a business is always a bit of a gamble.
    gamble: `${ground(136)}<g ${k("s-roll 2.6s cubic-bezier(.2,.7,.4,1) 2 both", at(180, 96))}><rect x="144" y="60" width="72" height="72" rx="12" fill="var(--you)"/>${[[162, 78], [198, 78], [180, 96], [162, 114], [198, 114]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="var(--panel)"/>`).join("")}</g>`,
    // Each garment is checked by hand before it is sold.
    garment: `<path d="M20 16h280" stroke="var(--mute)" stroke-width="5" stroke-linecap="round"/><g ${k("s-tilt 2.2s ease-in-out 3", at(160, 16))}><path d="M160 34q0-8 6-10t4-8-10-4M160 34l-44 20h88z" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
      <path d="M126 48q34 18 68 0l38 20-14 26-20-8v54h-76V86l-20 8-14-26z" fill="var(--acc)"/><path d="M160 60v80" stroke="var(--panel)" stroke-width="2.5"/></g><path d="M212 98l12 12 24-30" fill="none" stroke="var(--you)" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" pathLength="100" stroke-dasharray="100" ${k("s-draw 2.4s ease-out 2")}/>`,
    // The magician's last trick made everyone gasp.
    gasp: `${ground(140)}<path d="M50 96h64v44H50zM36 92h92v8H36z" fill="var(--deep)" stroke="var(--ink)" stroke-width="2"/><g ${k("s-rabbit 2.6s cubic-bezier(.3,1.4,.5,1) 2 both")}><path d="M70 92q-2-30-10-46 14 2 18 28 4-26 18-28-8 16-10 46z" fill="var(--panel)" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/></g><path d="M50 96h64v44H50z" fill="var(--deep)"/><path d="M50 106h64" stroke="var(--you)" stroke-width="7"/>
      ${[[188, 92, 32], [262, 96, 30]].map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${SKIN}"/><g ${k("s-wide 2.6s ease-out 2 both", at(x, y - 6))}>${eyes(x, y - 6, 0.8)}</g><ellipse cx="${x}" cy="${y + 15}" rx="8" ry="10" fill="var(--deep)" ${k(`s-mouth 2.6s ease-out ${i * 0.08}s 2 both`, at(x, y + 15))}/>`).join("")}`,
    // They sat on the beach and gazed at the stars.
    gaze: `<rect width="320" height="150" rx="10" fill="#0F2A3A"/>${range(26, (i) => `<circle cx="${(i * i * 47 + i * 61) % 304 + 8}" cy="${(i * i * 29 + i * 17) % 84 + 8}" r="${1.4 + (i % 3) * 0.8}" fill="#fff" ${k(`s-blink 1.7s ease-in-out ${(i % 7) * 0.24}s 4`)}/>`)}<path d="M40 22l46 18" stroke="#fff" stroke-width="3" stroke-linecap="round" ${k("s-shoot 3.2s ease-in 2 both")}/>
      <path d="M0 122q160-22 320 0v18q0 10-10 10H10q-10 0-10-10z" fill="#C9A66B"/>${[144, 176].map((x) => `<circle cx="${x}" cy="84" r="9" fill="#071016"/><path d="M${x - 12} 124q0-30 12-30t12 30z" fill="#071016"/>`).join("")}`,
    // The kids started to giggle during the serious speech.
    giggle: `${[[92, 0], [160, 0.12], [228, 0.05]].map(([x, d], i) => `<g ${k(`s-giggle .32s ease-in-out ${d}s 14`)}><circle cx="${x}" cy="82" r="31" fill="${SKIN}"/><path d="M${x - 31} 78q2-34 31-32t31 32q-12-18-31-18t-31 18z" fill="${["var(--deep)", "#8A5A33", "var(--you)"][i]}"/><path d="M${x - 17} 82q6-8 12 0M${x + 5} 82q6-8 12 0" ${LINE}/><path d="M${x - 12} 92h24q-2 14-12 14t-12-14z" fill="var(--deep)"/></g>`).join("")}
      ${[[50, 36], [126, 24], [196, 28], [268, 40]].map(([x, y], i) => `<text x="${x}" y="${y}" font-size="20" font-weight="700" fill="var(--you)" text-anchor="middle" ${k(`s-blink .8s ease-in-out ${i * 0.2}s 6`)}>ha</text>`).join("")}`,
    // He polished the car until it began to gleam.
    gleam: `${ground(130)}<g transform="translate(70 46) scale(3.2)">${carShape("var(--acc)")}</g>${[[116, 48], [214, 66], [170, 30]].map(([x, y], i) => `<path d="M${x} ${y - 17}l4 13 13 4-13 4-4 13-4-13-13-4 13-4z" fill="#fff" stroke="var(--sun)" stroke-width="2.5" stroke-linejoin="round" ${k(`s-twinkle 1.5s ease-in-out ${i * 0.45}s 3 both`, at(x, y))}/>`).join("")}`,
    // The bad news filled the office with gloom.
    gloom: `${ground(140)}${[82, 160, 238].map((x) => `<circle cx="${x}" cy="96" r="24" fill="${SKIN}"/>${eyes(x, 94, 0.7)}<path d="M${x - 9} 111q9-9 18 0" ${LINE}/>`).join("")}<g ${k("s-loom 3.4s ease-in-out 2 both")}><path d="M40 62q-22-4-16-22t28-14q8-18 34-14t30 10q14-14 36-8t26 12q16-10 34-2t20 12q22-6 28 10t-14 16z" fill="var(--mute)"/></g><rect width="320" height="150" fill="#0F2A3A" ${k("s-dim 3.4s ease-in-out 2 both")} opacity=".25"/>`,
    // It's hard to get up on a gloomy winter morning.
    gloomy: `<circle cx="196" cy="52" r="28" fill="var(--sun)"/><g ${k("s-cloud 3s ease-out 2 both")}><path d="M118 92q-26 0-26-22t26-22q6-26 36-26t36 22q34-4 36 24t-26 24z" fill="var(--mute)"/></g>${range(10, (i) => `<path d="M${112 + i * 11} ${102 + (i % 3) * 5}l-5 16" stroke="var(--acc)" stroke-width="3.5" stroke-linecap="round" ${k(`s-drip .8s linear ${((i * 3) % 8) / 10}s 7 both`)}/>`)}`,
    // You look gorgeous in that red dress!
    gorgeous: `<g ${k("s-twirl 2.4s ease-in-out 2", at(160, 75))}><path d="M146 24v16M174 24v16" stroke="#C8322B" stroke-width="4"/><path d="M142 38q18 10 36 0l-2 32 34 62q-50 14-100 0l34-62z" fill="#C8322B"/><path d="M144 70h32" stroke="var(--sun)" stroke-width="6"/></g>
      ${[[84, 50], [238, 40], [70, 104], [252, 98]].map(([x, y], i) => `<path d="M${x} ${y - 14}l3 11 11 3-11 3-3 11-3-11-11-3 11-3z" fill="var(--sun)" ${k(`s-twinkle 1.4s ease-in-out ${i * 0.3}s 3 both`, at(x, y))}/>`).join("")}`,
    // Don't believe every bit of office gossip you hear.
    gossip: `<circle cx="66" cy="102" r="30" fill="${SKIN}"/>${eyes(70, 98, 0.75)}<path d="M66 116q9 6 17-1" ${LINE}/><circle cx="254" cy="102" r="30" fill="${SKIN}"/>${eyes(250, 98, 0.75)}<ellipse cx="247" cy="117" rx="6" ry="5" fill="var(--deep)"/>
      ${[[104, 18, "var(--acc)", 0], [150, 54, "var(--you)", 0.6]].map(([x, y, c, d], i) => `<g ${k(`s-popin 3.6s cubic-bezier(.3,1.5,.5,1) ${d}s 2 both`, at(x + (i ? 66 : 0), y + 34))}><path d="M${x + 10} ${y}h${50}q10 0 10 10v14q0 10-10 10H${x + (i ? 60 : 26)}l${i ? 14 : -16} 14 ${i ? "-28" : "2"}-14h${i ? -36 : -2}q-10 0-10-10V${y + 10}q0-10 10-10z" fill="${c}"/>${range(3, (j) => `<circle cx="${x + 20 + j * 15}" cy="${y + 17}" r="4" fill="var(--panel)" ${k(`s-blink .8s ease-in-out ${j * 0.15}s 9`)}/>`)}</g>`).join("")}`,
    // Wrap the fish in foil before you bake it.
    foil: `<path d="M90 76q46-44 104-8l30-24q-4 30 0 56l-30-22q-58 38-104-2z" fill="var(--acc)"/><circle cx="116" cy="70" r="5" fill="var(--panel)"/><path d="M134 58q10 16 0 34" stroke="var(--panel)" stroke-width="3" fill="none"/>
      <g ${k("s-wrapl 3s ease-in-out 2 both")}><path d="M70 32l12 6 14-6 14 6 14-6 14 6 14-6 8 4v84l-14 4-14-6-14 6-14-6-14 6-20-6z" fill="#C9D3D8" stroke="var(--mute)" stroke-width="2.5"/></g><g ${k("s-wrapr 3s ease-in-out 2 both")}><path d="M250 32l-12 6-14-6-14 6-14-6-14 6-14-6-10 4v84l14 4 14-6 14 6 14-6 14 6 14-6z" fill="#DCE4E8" stroke="var(--mute)" stroke-width="2.5"/></g>`,
    // You can't force people to agree with you.
    force: `${ground(136)}<g ${k("s-shove 1.4s ease-in-out 4")}><circle cx="78" cy="56" r="13" fill="var(--ink)"/><path d="M84 70l-16 34-14 30M68 104l24 10 4 20M84 74l32 4M82 82l34 8" fill="none" stroke="var(--ink)" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g><rect x="122" y="34" width="102" height="102" rx="6" fill="var(--you)" ${k("s-strain 1.4s ease-in-out 4", at(224, 136))}/><path d="M150 72h12M184 72h12M154 104h38" stroke="var(--panel)" stroke-width="6" stroke-linecap="round"/>`,
    // Please send me the file in a different format.
    format: `${[["DOC", "var(--acc)", "s-swapa"], ["PDF", "var(--you)", "s-swapb"]].map(([t, c, a]) => `<g ${k(`${a} 2.8s ease-in-out 2 both`, at(160, 75))}><path d="M114 12h62l30 30v96h-92z" fill="var(--panel)" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/><path d="M176 12v30h30" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/><rect x="100" y="76" width="96" height="36" rx="5" fill="${c}"/><text x="148" y="102" font-size="24" font-weight="700" fill="var(--on)" text-anchor="middle">${t}</text></g>`).join("")}`,
    // The old fort was built to protect the harbor.
    fort: `<path d="M-40 132q20-8 40 0${"t40 0".repeat(9)}V160H-40z" fill="var(--acc)" ${k("s-sea0 4s linear 2")}/><path d="M76 128V56h12v10h14V56h14v10h14V56h12v18h36V56h12v10h14V56h14v10h14V56h12v72z" fill="var(--mute)"/><path d="M142 128V100a18 18 0 0 1 36 0v28z" fill="var(--deep)"/><path d="M98 84v14M222 84v14" stroke="var(--deep)" stroke-width="7"/>
      <path d="M160 74V12" stroke="var(--ink)" stroke-width="4"/>${range(6, (i) => `<rect x="${162 + i * 7}" y="13" width="7.6" height="24" fill="var(--you)" ${k(`s-ripple .9s ease-in-out ${(-0.1 * i).toFixed(1)}s 8`, `--r:${i}px;`)}/>`)}`,
    // The children found a small fossil on the beach.
    fossil: `<path d="M0 92q160-16 320 0v48q0 10-10 10H10q-10 0-10-10z" fill="#D9BC84"/><path d="M104 100q-12-54 48-62 62 0 66 46 0 34-28 44H128q-18-6-24-28z" fill="#A98F6A"/><path d="M160 84q8-4 6 6t-18 8-16-20 26-24 36 26-20 42-44-2" fill="none" stroke="#F3E6CC" stroke-width="6" stroke-linecap="round"/>
      ${range(9, (i) => `<ellipse cx="${112 + (i * 37) % 100}" cy="${54 + (i * 23) % 70}" rx="24" ry="17" fill="#D9BC84" ${k(`s-brush 3.2s ease-in ${(i * 0.16).toFixed(2)}s 2 both`)}/>`)}`,
    // There was a foul smell coming from the fridge.
    foul: `${ground(140)}<rect x="96" y="14" width="78" height="126" rx="7" fill="var(--panel)" stroke="var(--ink)" stroke-width="4"/><path d="M96 58h78M108 36v14M108 72v26" stroke="var(--ink)" stroke-width="4" stroke-linecap="round"/>
      ${range(4, (i) => `<path d="M${182 + i * 8} ${54 + i * 20}q14-12 28 0t28 0 28 0" fill="none" stroke="#7C9A2E" stroke-width="6" stroke-linecap="round" ${k(`s-stink 2s ease-out ${i * 0.3}s 3 both`)}/>`)}<circle cx="272" cy="40" r="3.5" fill="var(--ink)" ${k("s-buzz 1.6s linear 4", at(256, 46))}/><circle cx="246" cy="26" r="3.5" fill="var(--ink)" ${k("s-buzz 1.3s linear 5", at(256, 34))}/>`,
    // She is one of the foremost experts on climate change.
    foremost: `${ground(140)}<path d="M60 140V104h66V74h68v40h66v26z" fill="var(--mark)" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>${[["2", 93, 130], ["1", 160, 106], ["3", 227, 134]].map(([n, x, y]) => `<text x="${x}" y="${y}" font-size="22" font-weight="700" fill="var(--ink)" text-anchor="middle">${n}</text>`).join("")}
      <g ${k("s-leap 2.6s cubic-bezier(.3,1.3,.5,1) 2 both")}><path d="M140 74q0-28 20-28t20 28z" fill="var(--you)"/><circle cx="160" cy="34" r="13" fill="${SKIN}"/><path d="M147 34q0-16 13-16t13 16q-6-8-13-8t-13 8z" fill="var(--deep)"/></g>
      <g ${k("s-spin 8s linear 1", at(262, 46))}><circle cx="262" cy="46" r="24" fill="var(--acc)"/><path d="M246 36q10-10 16 0t-4 12-12-2zM266 50q12-4 14 4t-10 8z" fill="#8CC77E"/></g>`,
    // Nobody could foresee how fast the market would change.
    foresee: `<path d="M112 132h96l-14-22h-68z" fill="var(--ink)"/><circle cx="160" cy="68" r="50" fill="var(--mark)" stroke="var(--acc)" stroke-width="4"/><path d="M126 84l18-16 12 10 16-26 20-10" fill="none" stroke="var(--you)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" pathLength="100" stroke-dasharray="100" ${k("s-draw 2.6s ease-in-out 2")}/>
      <path d="M130 42q10-14 24-16" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>${[[84, 40], [240, 36], [72, 88], [250, 90]].map(([x, y], i) => `<path d="M${x} ${y - 12}l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="var(--sun)" ${k(`s-twinkle 1.4s ease-in-out ${i * 0.3}s 3 both`, at(x, y))}/>`).join("")}`,
    // The two companies hope to forge a closer relationship.
    forge: `${[["l", 112, "acc"], ["r", 208, "you"]].map(([d, x, c]) => `<g ${k(`s-meet${d} 2.4s cubic-bezier(.6,0,.3,1) 2 both`)}><rect x="${x - 46}" y="50" width="92" height="50" rx="25" fill="none" stroke="var(--${c})" stroke-width="15"/></g>`).join("")}
      <path d="M160 34V12M136 40l-14-18M184 40l14-18M160 116v22M136 110l-14 18M184 110l14 18" stroke="var(--sun)" stroke-width="5" stroke-linecap="round" ${k("s-star 2.4s ease-out 2 both", at(160, 75))}/>`,
    // Do I need to wear formal clothes to the dinner?
    formal: `<path d="M84 150V74q0-22 28-28l28-10h40l28 10q28 6 28 28v76z" fill="var(--deep)" stroke="var(--mute)" stroke-width="2"/><path d="M138 36h44l-22 92z" fill="#fff"/><path d="M138 36l-14 24 36 70M182 36l14 24-36 70" fill="none" stroke="var(--mute)" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="160" cy="80" r="3.5" fill="var(--deep)"/><circle cx="160" cy="98" r="3.5" fill="var(--deep)"/><path d="M160 48l-26-14v28zM160 48l26-14v28zM153 40h14v16h-14z" fill="var(--you)" ${k("s-spinin 2.4s cubic-bezier(.3,1.4,.5,1) 2 both", at(160, 48))}/>`,
    // The team faces a formidable opponent in the final.
    formidable: `${ground(140)}<g ${k("s-stomp 1.5s ease-in-out 3")}><circle cx="218" cy="34" r="25" fill="var(--you)"/><path d="M200 22l14 8M238 22l-14 8" stroke="var(--deep)" stroke-width="5" stroke-linecap="round"/><circle cx="209" cy="34" r="3.5" fill="var(--deep)"/><circle cx="227" cy="34" r="3.5" fill="var(--deep)"/><path d="M208 46h20" stroke="var(--deep)" stroke-width="4"/>
      <path d="M176 66q42-16 84 0l14 34-16 6-8-18v52h-22v-24h-20v24h-22V88l-8 18-16-6z" fill="var(--you)"/></g><g ${k("s-tremble .18s linear 24")}><circle cx="78" cy="106" r="8" fill="var(--acc)"/><path d="M68 116h20v13h-5v11h-4v-9h-2v9h-4v-11h-5z" fill="var(--acc)"/></g>`,
    // There is no simple formula for success.
    formula: `<rect x="40" y="16" width="240" height="112" rx="6" fill="#1F4D43" stroke="#8A5A33" stroke-width="8"/>${[["a²", 78, 0], ["+", 112, 0.35], ["b", 142, 0.7], ["=", 176, 1.05]].map(([s, x, d]) => `<text x="${x}" y="84" font-size="38" font-weight="600" fill="#fff" text-anchor="middle" ${k(`s-write 3.4s ease-out ${d}s 1 both`)}>${s}</text>`).join("")}
      <text x="226" y="90" font-size="56" font-weight="700" fill="#F0B94F" text-anchor="middle" ${k("s-hop .9s ease-in-out 1.5s 4", at(226, 90))}>?</text>`,
    // We need more data to formulate a clear plan.
    formulate: `${range(9, (i) => `<rect x="${34 + (i % 3) * 22}" y="${46 + Math.floor(i / 3) * 22}" width="13" height="13" rx="2" fill="var(--${["acc", "you", "sun"][(i * 2) % 3]})" ${k(`s-gather 3.2s ease-in ${i * 0.09}s 1 both`)}/>`)}<rect x="178" y="12" width="100" height="126" rx="6" fill="var(--panel)" stroke="var(--ink)" stroke-width="4"/>
      ${range(4, (i) => `<g ${k(`s-write 3.2s ease-out ${0.9 + i * 0.35}s 1 both`)}><path d="M192 ${38 + i * 25}l6 6 10-12" fill="none" stroke="var(--acc)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M218 ${38 + i * 25}h${44 - (i % 2) * 12}" stroke="var(--mute)" stroke-width="5" stroke-linecap="round"/></g>`)}`,
    // Details of the forthcoming meeting will be sent by email.
    forthcoming: `<rect x="92" y="26" width="136" height="112" rx="8" fill="var(--panel)" stroke="var(--ink)" stroke-width="4"/><path d="M92 34q0-8 8-8h120q8 0 8 8v18H92z" fill="var(--you)"/><path d="M122 16v20M198 16v20" stroke="var(--ink)" stroke-width="7" stroke-linecap="round"/>
      ${range(12, (i) => `<rect x="${106 + (i % 4) * 29}" y="${64 + Math.floor(i / 4) * 24}" width="18" height="14" rx="2" fill="var(--line)"/>`)}${range(6, (i) => `<path d="M${108 + (i % 4) * 29} ${65 + Math.floor(i / 4) * 24}l14 12m0-12l-14 12" stroke="var(--mute)" stroke-width="3" stroke-linecap="round" ${k(`s-write 3s linear ${i * 0.28}s 1 both`)}/>`)}
      <ellipse cx="173" cy="95" rx="18" ry="14" fill="none" stroke="var(--you)" stroke-width="4.5" pathLength="100" stroke-dasharray="100" ${k("s-draw 1.4s ease-out 1.8s 1 both")}/>`,
    // I found the answer on an online forum.
    forum: `<rect x="50" y="8" width="220" height="134" rx="8" fill="var(--panel)" stroke="var(--ink)" stroke-width="4"/><path d="M50 28h220" stroke="var(--ink)" stroke-width="3"/><circle cx="64" cy="18" r="3" fill="var(--you)"/><circle cx="75" cy="18" r="3" fill="var(--sun)"/><circle cx="86" cy="18" r="3" fill="var(--acc)"/>
      ${[["you", 40, "?"], ["mute", 73, "…"], ["acc", 106, "✓"]].map(([c, y, s], i) => `<g ${k(`s-popin 4s cubic-bezier(.3,1.4,.5,1) ${i * 0.7}s 1 both`, at(80, y + 14))}><circle cx="78" cy="${y + 13}" r="12" fill="var(--${c})"/><text x="78" y="${y + 19}" font-size="16" font-weight="700" fill="var(--on)" text-anchor="middle">${s}</text><path d="M104 ${y + 7}h${i === 2 ? 142 : 104}M104 ${y + 19}h${70 + i * 22}" stroke="var(--${i === 2 ? "acc" : "line"})" stroke-width="6" stroke-linecap="round"/></g>`).join("")}`,
    // Team lunches help foster trust among coworkers.
    foster: `<path d="M120 112h80l-10 32h-60z" fill="var(--you)"/><path d="M114 102h92v12h-92z" fill="var(--you)"/><g ${k("s-sprout 3.4s cubic-bezier(.3,1,.5,1) 2 both", at(160, 104))}><path d="M160 104V34" stroke="var(--acc)" stroke-width="6" stroke-linecap="round"/><path d="M160 84q-34 2-36-26 34-2 36 26zM160 66q34 2 36-26-34-2-36 26z" fill="var(--acc)"/><path d="M160 40q-18-12-9-22 6-5 9 3 3-8 9-3 9 10-9 22z" fill="var(--you)"/></g>
      <g ${k("s-pour 1.7s ease-in-out 4", at(66, 44))}><path d="M40 30h36v34H40z" fill="var(--mute)"/><path d="M76 40l24-10M40 34q-18 0-18 12t18 12" fill="none" stroke="var(--mute)" stroke-width="6" stroke-linecap="round"/></g>${range(5, (i) => `<path d="M${104 + i * 6} ${38 + (i % 2) * 6}l3 9" stroke="var(--acc)" stroke-width="3.5" stroke-linecap="round" ${k(`s-water .8s linear ${i * 0.15}s 8 both`)}/>`)}`,
    // The new phone costs only a fraction of the price.
    fraction: `<circle cx="118" cy="75" r="56" fill="var(--mark)" stroke="var(--acc)" stroke-width="4"/>${range(4, (i) => `<path d="M118 19v112" stroke="var(--acc)" stroke-width="3" transform="rotate(${i * 45} 118 75)"/>`)}
      <g ${k("s-slice 2.8s cubic-bezier(.4,0,.2,1) 2 both")}><path d="M118 75V19a56 56 0 0 1 39.6 16.4z" fill="var(--you)" stroke="var(--panel)" stroke-width="2"/></g><text x="246" y="62" font-size="34" font-weight="700" fill="var(--you)" text-anchor="middle">1</text><path d="M224 74h44" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/><text x="246" y="112" font-size="34" font-weight="700" fill="var(--ink)" text-anchor="middle">8</text>`,
    // He worked two jobs to fulfil his dream of studying abroad.
    fulfil: `<path d="M40 122h240" stroke="var(--line)" stroke-width="16" stroke-linecap="round"/><path d="M40 122h240" stroke="var(--acc)" stroke-width="16" stroke-linecap="round" pathLength="100" stroke-dasharray="100" ${k("s-draw 2.8s ease-in-out 2")}/>
      <g ${k("s-cap 2.8s cubic-bezier(.3,1.3,.5,1) 2 both", at(160, 60))}><path d="M160 22l70 26-70 26-70-26z" fill="var(--ink)"/><path d="M122 62v22q38 20 76 0V62l-38 14z" fill="var(--ink)" opacity=".85"/><path d="M160 48l58 8v26" fill="none" stroke="var(--sun)" stroke-width="4"/><circle cx="218" cy="86" r="6" fill="var(--sun)"/></g>`,
    // What is the main function of this button?
    function: `<path d="M56 112h84v20H56z" fill="var(--ink)"/><path d="M70 112q0-34 28-34t28 34z" fill="var(--you)" ${k("s-press 2.4s ease-in-out 2 both", at(98, 112))}/><g ${k("s-tap 2.4s ease-in-out 2 both")}><path d="M92 14q0-7 6-7t6 7v34q14 0 14 12 0 14-10 14H92q-8 0-12-10l-4-10q4-6 10 0l6 6z" transform="translate(196 0) scale(-1 1)" fill="${SKIN}" stroke="var(--deep)" stroke-width="2.5"/></g>
      <path d="M140 122h84V104" fill="none" stroke="var(--mute)" stroke-width="4"/><circle cx="224" cy="56" r="46" fill="var(--sun)" ${k("s-lamp 2.4s linear 2 both")}/><path d="M224 26q26 0 26 27 0 12-10 21v12h-32V74q-10-9-10-21 0-27 26-27zM212 92h24v10h-24z" fill="var(--panel)" stroke="var(--ink)" stroke-width="3"/>`,
    // Trust is fundamental to any good relationship.
    fundamental: `${ground(142)}<g ${k("s-popin 3.4s cubic-bezier(.3,1.4,.5,1) 0s 1 both", at(160, 140))}><path d="M66 106h188v34H66z" fill="var(--you)"/><path d="M160 134q-20-13-10-23 7-5 10 3 3-8 10-3 10 10-10 23z" fill="var(--panel)"/></g>
      ${[[92, 76, 60], [168, 76, 60], [130, 46, 60], [130, 16, 60]].map(([x, y, w], i) => `<rect x="${x}" y="${y}" width="${w}" height="28" fill="var(--acc)" opacity="${1 - i * 0.12}" ${k(`s-dropin 3.4s cubic-bezier(.3,1,.5,1) ${0.6 + i * 0.35}s 1 both`)}/>`).join("")}`,
    // The plan is risky; furthermore, it is too expensive.
    furthermore: `${ground(136)}<g ${k("s-popin 3.6s cubic-bezier(.3,1.4,.5,1) 1 both", at(84, 90))}><path d="M84 46l44 78H40z" fill="var(--sun)" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/><path d="M84 74v24M84 109v1" stroke="var(--ink)" stroke-width="7" stroke-linecap="round"/></g>
      <path d="M160 66v44M138 88h44" stroke="var(--ink)" stroke-width="10" stroke-linecap="round" ${k("s-star 2.6s ease-out 1 both", at(160, 88))}/><g ${k("s-popin 3.6s cubic-bezier(.3,1.4,.5,1) 1.7s 1 both", at(236, 90))}>${range(5, (i) => `<ellipse cx="236" cy="${120 - i * 13}" rx="34" ry="11" fill="var(--sun)" stroke="var(--ink)" stroke-width="3"/>`)}<text x="236" y="46" font-size="30" font-weight="700" fill="var(--you)" text-anchor="middle">$$$</text></g>`,
    // It's unfair to generalize from just one example.
    generalize: `${range(12, (i) => { const x = 128 + (i % 4) * 46, y = 30 + Math.floor(i / 4) * 44; return `<g><circle cx="${x}" cy="${y}" r="16" fill="var(--acc)"/><circle cx="${x}" cy="${y}" r="16" fill="var(--you)" ${k(`s-tint 3.4s linear ${((i % 4) * 0.16 + Math.floor(i / 4) * 0.05).toFixed(2)}s 1 both`)}/></g>`; })}
      <circle cx="50" cy="74" r="25" fill="var(--you)" ${k("s-warn 1.1s ease-in-out 2", at(50, 74))}/><path d="M84 74h16m-7-8l8 8-8 8" fill="none" stroke="var(--ink)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><text x="50" y="126" font-size="26" font-weight="700" fill="var(--ink)" text-anchor="middle">1</text><text x="298" y="86" font-size="38" font-weight="700" fill="var(--ink)" text-anchor="middle" ${k("s-hop .9s ease-in-out 1.6s 3", at(298, 86))}>?</text>`,
    // It was generous of you to pay for dinner.
    generous: `${ground(136)}<path d="M36 124h150" stroke="var(--ink)" stroke-width="8" stroke-linecap="round"/><path d="M56 118h110q0-46-55-46t-55 46z" fill="var(--mute)"/><circle cx="111" cy="67" r="7" fill="var(--ink)"/><g ${k("s-pay 2.8s cubic-bezier(.3,0,.2,1) 2 both")}><path d="M208 84h76v46h-76z" fill="var(--acc)"/><path d="M208 96h76" stroke="var(--ink)" stroke-width="8"/></g>
      ${[[206, 50, 0], [236, 30, 0.35], [266, 52, 0.7]].map(([x, y, d]) => `<path d="M${x} ${y + 12}q-22-14-11-26 8-6 11 4 3-10 11-4 11 12-11 26z" fill="var(--you)" ${k(`s-bubble 1.9s ease-out ${d}s 3 both`, at(x, y))}/>`).join("")}`,
    // Some diseases are caused by genetic problems.
    genetic: `${range(15, (i) => { const x = 34 + i * 18, a = i * 0.62; return `<g ${k(`s-helix 3s linear ${(-3 + i * 0.3).toFixed(2)}s 3`, at(x, 75))}><path d="M${x} 33v84" stroke="${i === 9 ? "var(--you)" : "var(--line)"}" stroke-width="4"/><circle cx="${x}" cy="33" r="7.5" fill="${i === 9 ? "var(--you)" : "var(--acc)"}"/><circle cx="${x}" cy="117" r="7.5" fill="${i === 9 ? "var(--you)" : "var(--sun)"}"/></g>`; })}`,
    // Is this a genuine leather bag or a copy?
    genuine: `<path d="M124 56q0-34 36-34t36 34" fill="none" stroke="#8A5A33" stroke-width="8"/><path d="M96 54h128l12 82H84z" fill="#A9682B"/><path d="M96 54h128l5 30q-69 24-138 0z" fill="#8A5A33"/><rect x="149" y="80" width="22" height="20" rx="3" fill="var(--sun)"/>
      <g ${k("s-inspect 3.2s ease-in-out 2 both")}><circle cx="204" cy="92" r="25" fill="var(--mark)" fill-opacity=".55" stroke="var(--ink)" stroke-width="6"/><path d="M222 110l22 24" stroke="var(--ink)" stroke-width="9" stroke-linecap="round"/><path d="M193 92l8 9 14-18" fill="none" stroke="var(--acc)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" ${k("s-late 3.2s linear 2 both")}/></g>`,
    // She studied geology because she loves rocks and mountains.
    geology: `${[["M0 150V84q80-14 100-8l40-46 30 22 54-54 44 50 32-24 20 20V150z", "#8FA39B", 3], ["M0 150V82q80-14 160-4t160 2v70z", "#CDA873", 2], ["M0 150V102q80-12 160-2t160 0v50z", "#A97B4F", 1], ["M0 150V128q80-12 160-2t160 0v24z", "#6B4A2F", 0]].map(([d, c, i]) => `<path d="${d}" fill="${c}" ${k(`s-layer 3s cubic-bezier(.3,1,.5,1) ${i * 0.4}s 1 both`)}/>`).join("")}<path d="M206 16l18-18 16 18-8 7-8-7-8 8z" fill="#fff" ${k("s-late 3.2s linear 1 both")}/>
      <path d="M58 118l6-8 9 4-3 9-9 2zM210 122l8-6 8 6-4 8h-9z" fill="#F3E6CC"/><g ${k("s-dig 1s ease-in-out 1.6s 3", at(262, 74))}><path d="M262 74l26-30" stroke="#8A5A33" stroke-width="6" stroke-linecap="round"/><path d="M246 66q12 2 26 18" fill="none" stroke="var(--ink)" stroke-width="7" stroke-linecap="round"/></g>`,
    // Given the traffic, we should leave an hour early.
    given: `<path d="M0 118h320" stroke="var(--mute)" stroke-width="34" opacity=".35"/><path d="M0 118h320" stroke="var(--panel)" stroke-width="3" stroke-dasharray="16 12"/><g ${k("s-crawl 4s steps(5,end) 2 both")}>${range(6, (i) => `<g transform="translate(${-52 + i * 60} 94)">${carShape(`var(--${["you", "acc", "sun"][i % 3]})`)}</g>`)}</g>
      <circle cx="160" cy="42" r="32" fill="var(--panel)" stroke="var(--ink)" stroke-width="5"/><path d="M160 42V20" stroke="var(--you)" stroke-width="4" stroke-linecap="round" ${k("s-spinback 4s ease-in-out 2 both", at(160, 42))}/><path d="M160 42l14 8" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/>`,
    // He was attracted by the glamor of the film industry.
    glamor: `<rect width="320" height="150" rx="10" fill="#0F2A3A"/>${[[40, 1], [280, -1]].map(([x, d]) => `<path d="M${x} 0L${x + d * 74} 138h${d * 92}z" fill="#F0B94F" opacity=".28" ${k(`s-beam${d > 0 ? "l" : "r"} 2.4s ease-in-out 3`, at(x, 0))}/>`).join("")}<path d="M60 150l54-42h92l54 42z" fill="#C8322B"/>
      <path d="M160 26l13 29 32 3-24 21 7 31-28-17-28 17 7-31-24-21 32-3z" fill="#F0B94F" ${k("s-warn 1.4s ease-in-out 4", at(160, 74))}/>${range(8, (i) => `<circle cx="${26 + i * 38}" cy="${20 + (i * 31) % 66}" r="2.4" fill="#fff" ${k(`s-blink .5s linear ${((i * 5) % 9) / 9}s 12`)}/>`)}`,
    // This gland helps control how your body uses energy.
    gland: `<path d="M104 150q2-44 36-50V84q-14-10-14-34a34 34 0 0 1 68 0q0 24-14 34v16q34 6 36 50z" fill="${SKIN}"/>${range(2, (i) => `<circle cx="160" cy="96" r="20" fill="none" stroke="var(--you)" stroke-width="3" ${k(`s-ping 1.6s ease-out ${i * 0.8}s 4 both`, at(160, 96))}/>`)}
      <path d="M160 100q-6-16-14-14t-2 18 16 4q8 12 16-4t-2-18-14 14z" fill="var(--you)" ${k("s-warn 1.6s ease-in-out 4", at(160, 98))}/>${[[1, 60], [1, 88], [-1, 60], [-1, 88]].map(([d, y], i) => `<path d="M${160 + d * 62} ${y + 30}l${d * 9}-16h${-d * 9}l${d * 11}-16" fill="none" stroke="var(--sun)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" ${k(`s-blink .8s ease-in-out ${i * 0.2}s 8`)}/>`).join("")}`,
  };
})();
