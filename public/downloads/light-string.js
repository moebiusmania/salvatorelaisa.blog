/**
 * <light-string> — a dependency-free string of twinkling fairy lights.
 *
 * The web component version of the lights hanging from the header of
 * https://salvatorelaisa.blog during the Christmas season. A wire droops in
 * scallops across the full width of the element and glass bulbs hang from it,
 * tilted along the curve. The element measures itself and re-hangs the bulbs
 * when it is resized; the twinkling is all CSS opacity, so it stays cheap.
 *
 * Free to use, copy and change however you like; no credit needed.
 *
 * USAGE
 *
 *   <script type="module" src="light-string.js"></script>
 *   <light-string></light-string>
 *
 * ATTRIBUTES
 *
 *   spacing  Pixels between two bulbs (default 40, minimum 16).
 *   sag      How far the wire droops between two hooks, in pixels
 *            (default 12, 0 to 60).
 *   colors   Comma-separated bulb colours, repeated in order
 *            (default red, green, gold, ice blue).
 *   mode     twinkle (default): every bulb flickers on its own rhythm.
 *            chase: the bulbs light up in a running sequence.
 *            steady: always on.
 *   fixed    Pin the string to the top of the viewport instead of laying it
 *            out in the page flow.
 *
 * CSS CUSTOM PROPERTIES (set them on the element or any ancestor)
 *
 *   --light-wire     Colour of the wire and the sockets (default #4a5a52).
 *   --light-glow     Size of the halo around each lit bulb (default 8px;
 *                    0 turns it off, which suits light pages).
 *   --light-z-index  Stacking order with `fixed` (default 9999).
 *
 *   light-string { --light-wire: #222; --light-glow: 12px; }
 *
 * The lights never intercept clicks or taps and are hidden from assistive
 * technologies. Users who ask for reduced motion get the lights switched on
 * but still.
 */

const DEFAULT_SPACING = 40;
const MIN_SPACING = 16;
const DEFAULT_SAG = 12;
const MAX_SAG = 60;
const DEFAULT_COLORS = ["#e5383b", "#2fa866", "#f4b400", "#3aa0e8"];
const MODES = ["twinkle", "chase", "steady"];

// Bulbs per scallop of wire, and the room a hanging bulb (socket, glass and a
// little swing) needs below the lowest point of the wire.
const BULBS_PER_LOOP = 3;
const BULB_DROP = 22;
const TOP = 2;
const MAX_BULBS = 400;

const STYLES = `
:host {
	position: relative;
	display: block;
	width: 100%;
	height: calc(var(--sag, ${DEFAULT_SAG}px) + ${TOP + BULB_DROP}px);
	pointer-events: none;
	user-select: none;
	contain: layout style;
}

:host([fixed]) {
	position: fixed;
	top: 0;
	left: 0;
	right: 0;
	z-index: var(--light-z-index, 9999);
}

:host([hidden]) {
	display: none;
}

svg {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	overflow: visible;
}

path {
	fill: none;
	stroke: var(--light-wire, #4a5a52);
	stroke-width: 1.5;
	stroke-linecap: round;
}

.bulb {
	position: absolute;
	top: 0;
	left: 0;
	width: 8px;
	margin-left: -4px;
	transform: translate(var(--x), var(--y)) rotate(var(--tilt));
	transform-origin: 50% 0;
}

.bulb::before {
	content: "";
	display: block;
	width: 5px;
	height: 5px;
	margin: 0 auto;
	border-radius: 1px 1px 2px 2px;
	background-color: var(--light-wire, #4a5a52);
}

.glass {
	display: block;
	width: 8px;
	height: 13px;
	margin-top: -1px;
	border-radius: 50% 50% 50% 50% / 40% 40% 60% 60%;
	color: var(--color);
	background: radial-gradient(circle at 35% 30%, rgba(255, 255, 255, 0.75), currentColor 45%);
	box-shadow: 0 0 var(--light-glow, 8px) calc(var(--light-glow, 8px) / 4) currentColor;
}

.twinkle .glass {
	animation: twinkle var(--time) ease-in-out var(--delay) infinite;
}

.chase .glass {
	animation: chase 1.5s linear var(--delay) infinite;
}

@keyframes twinkle {
	0%,
	100% {
		opacity: 1;
	}

	50% {
		opacity: 0.3;
	}
}

/* Lit for a third of the cycle, then dark: three bulbs in a row take turns. */
@keyframes chase {
	0%,
	33.3% {
		opacity: 1;
	}

	33.4%,
	100% {
		opacity: 0.25;
	}
}

@media (prefers-reduced-motion: reduce) {
	.glass {
		animation: none !important;
	}
}
`;

const SVG_NS = "http://www.w3.org/2000/svg";

const rand = (min, max) => min + Math.random() * (max - min);

const clampedInt = (raw, fallback, min, max) => {
	const value = Number.parseInt(raw ?? "", 10);
	if (Number.isNaN(value)) return fallback;
	return Math.min(Math.max(value, min), max);
};

class LightString extends HTMLElement {
	static observedAttributes = ["spacing", "sag", "colors", "mode"];

	#vars;
	#wire;
	#path;
	#bulbs;
	#observer;
	#width = 0;
	// Per-bulb random tilt and rhythm, kept across re-renders so a resize
	// re-hangs the bulbs without making them all jump at once.
	#jitter = [];

	constructor() {
		super();
		const root = this.attachShadow({ mode: "open" });
		const style = document.createElement("style");
		style.textContent = STYLES;
		// Values computed from the attributes, kept in the shadow root rather than
		// in the host's own style attribute.
		this.#vars = document.createElement("style");
		this.#wire = document.createElementNS(SVG_NS, "svg");
		this.#path = document.createElementNS(SVG_NS, "path");
		this.#wire.append(this.#path);
		this.#bulbs = document.createElement("div");
		root.append(style, this.#vars, this.#wire, this.#bulbs);
	}

	get spacing() {
		return clampedInt(this.getAttribute("spacing"), DEFAULT_SPACING, MIN_SPACING, 1000);
	}

	set spacing(value) {
		this.setAttribute("spacing", String(value));
	}

	get sag() {
		return clampedInt(this.getAttribute("sag"), DEFAULT_SAG, 0, MAX_SAG);
	}

	set sag(value) {
		this.setAttribute("sag", String(value));
	}

	get colors() {
		const list = (this.getAttribute("colors") ?? "")
			.split(",")
			.map((color) => color.trim())
			.filter(Boolean);
		return list.length > 0 ? list : DEFAULT_COLORS;
	}

	set colors(value) {
		this.setAttribute("colors", Array.isArray(value) ? value.join(",") : String(value));
	}

	get mode() {
		const mode = this.getAttribute("mode");
		return MODES.includes(mode) ? mode : "twinkle";
	}

	set mode(value) {
		this.setAttribute("mode", String(value));
	}

	connectedCallback() {
		this.setAttribute("aria-hidden", "true");
		this.#observer = new ResizeObserver(([entry]) => {
			const width = Math.round(entry.contentRect.width);
			if (width === this.#width) return;
			this.#width = width;
			this.#render();
		});
		this.#observer.observe(this);
	}

	disconnectedCallback() {
		this.#observer?.disconnect();
		this.#observer = undefined;
		this.#width = 0;
	}

	attributeChangedCallback() {
		if (this.isConnected && this.#width > 0) this.#render();
	}

	#render() {
		const width = this.#width;
		const sag = this.sag;
		const colors = this.colors;
		const mode = this.mode;

		this.#vars.textContent = `:host { --sag: ${sag}px; }`;
		this.#bulbs.className = mode;

		// Whole scallops only, so the wire meets both edges at a hook.
		const loops = Math.max(1, Math.round(width / (this.spacing * BULBS_PER_LOOP)));
		const span = width / loops;
		const count = Math.min(loops * BULBS_PER_LOOP, MAX_BULBS);

		// Each scallop is a quadratic curve whose control point sits at twice the
		// sag, so the wire's lowest point is exactly `sag` below the hooks.
		let d = `M0 ${TOP}`;
		for (let loop = 0; loop < loops; loop++) {
			const x = loop * span;
			d += ` Q${(x + span / 2).toFixed(1)} ${TOP + 2 * sag} ${(x + span).toFixed(1)} ${TOP}`;
		}
		this.#path.setAttribute("d", d);

		while (this.#jitter.length < count) {
			const time = rand(1.6, 3.4);
			this.#jitter.push({ tilt: rand(-6, 6), time, delay: -rand(0, time) });
		}

		const bulbs = Array.from({ length: count }, (_, index) => {
			const loop = Math.floor(index / BULBS_PER_LOOP);
			const t = ((index % BULBS_PER_LOOP) + 0.5) / BULBS_PER_LOOP;
			const x = (loop + t) * span;
			const y = TOP + 4 * sag * t * (1 - t);
			// The slope of the wire at this point, so each bulb leans with it.
			const slope = (4 * sag * (1 - 2 * t)) / span;
			const tilt = (Math.atan(slope) * 180) / Math.PI + this.#jitter[index].tilt;

			const bulb = document.createElement("span");
			bulb.className = "bulb";
			bulb.style.setProperty("--x", `${x.toFixed(1)}px`);
			bulb.style.setProperty("--y", `${(y - 1).toFixed(1)}px`);
			bulb.style.setProperty("--tilt", `${tilt.toFixed(1)}deg`);
			bulb.style.setProperty("--color", colors[index % colors.length]);
			if (mode === "twinkle") {
				bulb.style.setProperty("--time", `${this.#jitter[index].time.toFixed(1)}s`);
				bulb.style.setProperty("--delay", `${this.#jitter[index].delay.toFixed(1)}s`);
			} else if (mode === "chase") {
				// Bulb 0 is lit first, then 1, then 2, so the light runs left to right.
				bulb.style.setProperty("--delay", `${(-((3 - (index % 3)) % 3) * 0.5).toFixed(1)}s`);
			}

			const glass = document.createElement("span");
			glass.className = "glass";
			bulb.append(glass);
			return bulb;
		});
		this.#bulbs.replaceChildren(...bulbs);
	}
}

if (!customElements.get("light-string")) {
	customElements.define("light-string", LightString);
}

export { LightString };
