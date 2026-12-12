//#region src/brush.ts
function e(e, t) {
	return (e === null ? void 0 : t.find((t) => t.id === e)) ?? null;
}
function t(e, t, n, r) {
	return {
		radius: e.brushSize,
		erase: r || e.brushErase,
		feather: e.brushFeather,
		opacity: e.brushOpacity,
		flow: e.brushFlow,
		color: [
			t[0],
			t[1],
			t[2]
		],
		...n ? { tip: n.id } : {}
	};
}
function n(e, t, n) {
	let { tip: r, ...i } = t;
	return {
		x: e.x,
		y: e.y,
		...i,
		color: [
			t.color[0],
			t.color[1],
			t.color[2]
		],
		...n ? {
			strokeStart: !0,
			...r === void 0 ? {} : { tip: r }
		} : {}
	};
}
var r = {
	size: "brushSize",
	feather: "brushFeather",
	opacity: "brushOpacity",
	flow: "brushFlow"
};
function i(e) {
	return {
		size: e.brushSize,
		feather: e.brushFeather,
		opacity: e.brushOpacity,
		flow: e.brushFlow
	};
}
function a(e) {
	let t = {};
	for (let n of Object.keys(r)) {
		let i = e[n];
		i !== void 0 && (t[r[n]] = i);
	}
	return t;
}
//#endregion
//#region src/model.ts
var o = [
	"shadows",
	"midtones",
	"highlights"
], s = 2.55, c = [
	.2126,
	.7152,
	.0722
];
function l(e, t) {
	let n = Math.round(Math.min(s, Math.max(0, t)) * 100), r = [
		0,
		0,
		0
	];
	return r[o.indexOf(e)] = n / 255, r;
}
//#endregion
//#region src/params.ts
var u = "dodge-and-burn", d = `${u}.tone`, f = `${u}.panel`, p = `${u}.paint`, m = ["dodge", "burn"], h = "layers", g = "painted", _ = {
	layers: `${d}.${h}`,
	painted: `${d}.${g}`
}, v = {
	min: .05,
	max: 2,
	step: .05,
	default: .5
};
function y(e) {
	if (!Number.isFinite(e)) return v.default;
	let t = Math.min(v.max, Math.max(v.min, e));
	return Math.round(t / v.step) / Math.round(1 / v.step);
}
//#endregion
//#region src/rt.ts
var b, x;
function S(e) {
	x = e, b = e.react;
}
//#endregion
//#region src/persistence.ts
var C = {
	dodge: "Dodge",
	burn: "Burn"
}, w = (e) => typeof e == "number" && Number.isFinite(e);
function T(e) {
	if (typeof e != "object" || !e) return !1;
	let t = e;
	return w(t.x) && w(t.y) && w(t.radius) && w(t.feather) && w(t.opacity) && w(t.flow) && typeof t.erase == "boolean" && Array.isArray(t.color) && t.color.length === 3 && t.color.every(w);
}
function E(e, t) {
	let n = e.find((e) => typeof e == "object" && !!e && "id" in e && e.id === t), r = n && "dabs" in n ? n.dabs : void 0;
	return Array.isArray(r) && r.every(T) ? r : [];
}
function D(e) {
	let t = Array.isArray(e) ? e : [];
	return {
		dodge: E(t, "dodge"),
		burn: E(t, "burn")
	};
}
function O(e) {
	return D(e[_.layers]);
}
var k = (e) => m.some((t) => e[t].some((e) => !e.erase));
function A(e) {
	let t = m.map((t) => ({
		id: t,
		dabs: [...e[t]]
	}));
	return {
		[_.layers]: t,
		[_.painted]: +!!k(e)
	};
}
function j() {
	return x.stores.useDevelopStore.getState();
}
function M(e, t) {
	let n = j(), r = O(n.paramBag);
	n.setDynParams(A({
		...r,
		[e]: [...r[e], ...t]
	}));
}
function N(e, t) {
	return j().commitEdit(t ? `Erase ${C[e]}` : `${C[e]} Stroke`, { detail: `${C[e]} layer` });
}
async function P(e) {
	let t = j();
	t.setDynParams(A({
		...O(t.paramBag),
		[e]: []
	})), await t.commitEdit(`Clear ${C[e]}`, { detail: `${C[e]} layer` });
}
async function F() {
	let e = j();
	e.setDynParams(A({
		dodge: [],
		burn: []
	})), await e.commitEdit("Reset Dodge & Burn", { detail: "Both layers" });
}
//#endregion
//#region src/store.ts
var I = null;
function ee() {
	return I = x.stores.create()((e) => ({
		brushSize: x.develop.brush.defaults.size,
		brushFeather: x.develop.brush.defaults.feather,
		brushOpacity: x.develop.brush.defaults.opacity,
		brushFlow: x.develop.brush.defaults.flow,
		brushErase: !1,
		armed: !1,
		mode: "dodge",
		range: "midtones",
		exposure: v.default,
		tip: null,
		showMask: !1,
		brushPreview: !1,
		setArmed: (t) => e({ armed: t }),
		toggleArmed: () => e((e) => ({ armed: !e.armed })),
		setMode: (t) => e({ mode: t }),
		setRange: (t) => e({ range: t }),
		setExposure: (t) => e({ exposure: y(t) }),
		setTip: (t) => e({ tip: t }),
		setShowMask: (t) => e({ showMask: t }),
		setBrush: (t) => e(t),
		setBrushPreview: (t) => e({ brushPreview: t })
	})), I;
}
function L() {
	if (!I) throw Error("[dodge-and-burn] store used before activate()");
	return I;
}
//#endregion
//#region src/Overlay.tsx
function R(n, r, i) {
	let a = e(n.tip, x.develop.brushTips()), o = l(n.range, n.exposure), s = t(n, o, a, i);
	return {
		stroke: {
			last: r,
			mode: n.mode,
			erase: s.erase,
			colour: o,
			tip: a
		},
		style: s
	};
}
function z() {
	let e = x.stores.useDevelopStore, r = L()((e) => e.armed), i = L()((e) => e.mode), a = L()((e) => e.showMask), o = L()((e) => e.brushSize), s = L()((e) => e.brushFeather), c = L()((e) => e.brushErase), l = L()((e) => e.brushPreview), u = L()((e) => e.tip), d = x.develop.useBrushTips(), f = e((e) => e.photoId), p = e((e) => e.paramBag[_.layers]), { rect: m, toImage: h, toScreen: g, radiusToScreen: v, imageAspect: y } = x.develop.useDevelopOverlay(), S = b.useMemo(() => D(p), [p]), C = !d.some((e) => e.id === u), [w, T] = b.useState(!1), [E, O] = b.useState(null), k = b.useRef(null), A = b.useRef(null), j = r && !!m && !!f && !!h && !!g && !!v;
	b.useEffect(() => {
		if (j) return x.develop.setCanvasCursor("crosshair", { priority: 20 });
	}, [j]), b.useEffect(() => {
		k.current = null, A.current = null;
	}, [f]);
	let P = (e) => {
		if (!j || e.button !== 0 || !h) return;
		let t = x.develop.framePoint(e.currentTarget, e.clientX, e.clientY), r = h(t.x, t.y);
		e.preventDefault(), e.stopPropagation(), e.currentTarget.setPointerCapture(e.pointerId);
		let i = R(L().getState(), r, e.altKey), a = i.stroke.tip?.brush, { lineDabs: o, tipDabs: s, tipSpacing: c } = x.develop.brush, l = A.current, u = e.shiftKey && l ? o(l, r, i.style, y, c(a)).flatMap((e) => s(e, a, {
			x: r.x - l.x,
			y: r.y - l.y
		}, y, Math.random)) : s(n(r, i.style, !0), a, {
			x: 0,
			y: 0
		}, y, Math.random);
		M(i.stroke.mode, u), A.current = r, k.current = i.stroke, O(t);
	}, F = (e) => {
		if (!j || !h) return;
		let r = x.develop.framePoint(e.currentTarget, e.clientX, e.clientY);
		O(r), T(e.altKey);
		let i = k.current;
		if (!i) return;
		let a = h(r.x, r.y), o = L().getState(), s = i.tip?.brush, { shouldStamp: c, tipDabs: l, tipSpacing: u } = x.develop.brush;
		if (!c(i.last, a, o.brushSize, y, u(s))) return;
		let d = {
			x: a.x - i.last.x,
			y: a.y - i.last.y
		};
		M(i.mode, l(n(a, t(o, i.colour, i.tip, i.erase), !1), s, d, y, Math.random)), i.last = a, A.current = a;
	}, I = (e) => {
		let t = k.current;
		t && (k.current = null, e.currentTarget.hasPointerCapture(e.pointerId) && e.currentTarget.releasePointerCapture(e.pointerId), N(t.mode, t.erase));
	};
	return j ? /* @__PURE__ */ b.createElement("div", {
		"data-testid": "dodge-and-burn-overlay",
		onPointerDown: P,
		onPointerMove: F,
		onPointerUp: I,
		onPointerCancel: I,
		onPointerLeave: () => {
			k.current || O(null);
		},
		style: {
			position: "absolute",
			inset: 0,
			touchAction: "none",
			overflow: "hidden"
		}
	}, a ? /* @__PURE__ */ b.createElement(x.develop.BrushMaskTint, { dabs: S[i] }) : null, /* @__PURE__ */ b.createElement(x.develop.BrushCursor, {
		at: l ? "centre" : E,
		size: o,
		feather: C ? s : 0,
		erase: w || c
	})) : null;
}
function B(e, t) {
	let n = x.develop.brush.step(e, i(L().getState()));
	return n ? (t && L().getState().setBrush(a({ [n.key]: n.value })), !0) : !1;
}
var te = {
	overlay: z,
	zoomable: !0,
	onEscape: () => L().getState().setArmed(!1),
	onAction: (e) => B(e, !0),
	wants: (e) => B(e, !1)
}, ne = {
	dodge: {
		value: "dodge",
		label: "Dodge",
		title: "Lighten where you paint"
	},
	burn: {
		value: "burn",
		label: "Burn",
		title: "Darken where you paint"
	}
}, V = {
	shadows: {
		value: "shadows",
		label: "Shadows",
		title: "Strokes act most on the dark tones and fade out toward the light ones"
	},
	midtones: {
		value: "midtones",
		label: "Midtones",
		title: "Strokes act most on the middle tones and leave black and white alone"
	},
	highlights: {
		value: "highlights",
		label: "Highlights",
		title: "Strokes act most on the light tones and fade out toward the dark ones"
	}
}, H = "How far a stroke lightens or darkens its range, in stops. Each stroke keeps the value it was painted with", U = "Round. Install Texture Brushes for fog, cloud and other brushes", W = {
	dodge: "Remove every dodge stroke",
	burn: "Remove every burn stroke"
}, G = (e, t) => ({
	value: e.value,
	label: t(e.label),
	title: t(e.title)
}), K = (e, t) => e.find((e) => e === t);
function q() {
	let { Slider: e } = x.components, { BrushControls: t, BrushTipPicker: n } = x.develop, { Button: r, SegmentedControl: s, Toggle: c, Row: l, Stack: u } = x.ui, d = x.stores.useDevelopStore((e) => e.paramBag), f = L()((e) => e), { armed: h, mode: g, range: _, exposure: y, showMask: S } = f, C = x.develop.useBrushTips(), w = x.develop.useCanvasToolHeld(), T = x.i18n.useT();
	b.useEffect(() => {
		h && !w && L().getState().setArmed(!1);
	}, [h, w]);
	let E = O(d)[g].some((e) => !e.erase), D = x.keybindings.getBinding(p), k = C.find((e) => e.id === f.tip) ?? null;
	return /* @__PURE__ */ b.createElement(u, {
		gap: 6,
		style: { padding: 12 }
	}, /* @__PURE__ */ b.createElement(s, {
		size: "sm",
		value: g,
		options: m.map((e) => G(ne[e], T)),
		onChange: (e) => {
			let t = K(m, e);
			t && L().getState().setMode(t);
		}
	}), /* @__PURE__ */ b.createElement(s, {
		size: "sm",
		value: _,
		options: o.map((e) => G(V[e], T)),
		onChange: (e) => {
			let t = K(o, e);
			t && L().getState().setRange(t);
		}
	}), /* @__PURE__ */ b.createElement(e, {
		label: T("Exposure (EV)"),
		title: T(H),
		value: y,
		min: v.min,
		max: v.max,
		step: v.step,
		defaultValue: v.default,
		onChange: (e) => L().getState().setExposure(e)
	}), /* @__PURE__ */ b.createElement(l, {
		gap: 6,
		style: { marginTop: "4px" }
	}, /* @__PURE__ */ b.createElement(r, {
		size: "sm",
		active: h,
		title: D ? T("Paint onto the photo ({shortcut})", { shortcut: D }) : T("Paint onto the photo"),
		onClick: () => L().getState().toggleArmed()
	}, T(h ? "Done" : "Paint")), /* @__PURE__ */ b.createElement(r, {
		size: "sm",
		variant: "ghost",
		disabled: !E,
		title: T(W[g]),
		onClick: () => void P(g)
	}, T("Clear"))), h ? /* @__PURE__ */ b.createElement(b.Fragment, null, /* @__PURE__ */ b.createElement(n, {
		tips: C,
		value: k?.id ?? null,
		roundTitle: C.length === 0 ? T(U) : T("Round"),
		onChange: (e) => L().getState().setTip(e)
	}), /* @__PURE__ */ b.createElement(t, {
		settings: i(f),
		onChange: (e) => L().getState().setBrush(a(e)),
		onPreview: (e) => L().getState().setBrushPreview(e),
		erase: f.brushErase,
		onEraseChange: (e) => L().getState().setBrush({ brushErase: e }),
		extras: /* @__PURE__ */ b.createElement(c, {
			checked: S,
			onChange: (e) => L().getState().setShowMask(e),
			label: T("Show mask")
		})
	})) : null);
}
var J = (e) => Number.isInteger(e) ? `${e}.0` : `${e}`, Y = `
float dnbEncode(float y) {
  float v = clamp(y, 0.0, 1.0);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1.0 / 2.4) - 0.055;
}
vec3 dnbWeights(vec3 lin) {
  float l = dnbEncode(dot(lin, vec3(${c.map(J).join(", ")})));
  float k = 1.0 - l;
  return vec3(k * k, 4.0 * l * k, l * l);
}
float dnbStops(vec4 paint, vec3 w) { return dot(paint.rgb, w) * paint.a; }`, X = `
if (${g} > 0.5) {
  vec3 dnbW = dnbWeights(lin);
  float dnbEv = ${J(s)} * (dnbStops(${h}(0, srcUv), dnbW) - dnbStops(${h}(1, srcUv), dnbW));
  lin *= exp2(dnbEv);
}`;
function Z() {
	return {
		id: d,
		name: "Dodge & Burn",
		phase: "scene-linear",
		priority: 75,
		presetScope: "per-image",
		dormantWhen: { [g]: 0 },
		uniforms: [{
			key: g,
			glslType: "float",
			default: 0,
			label: "Painted"
		}],
		textures: [{
			key: h,
			kind: "paint"
		}],
		helpers: Y,
		glsl: X
	};
}
//#endregion
//#region src/index.tsx
var Q = null, $ = null;
function re(e) {
	S(e), ee(), Q = e, e.registerProcessingStage(Z()), $ = L().subscribe((t, n) => {
		t.armed !== n.armed && e.develop.setCanvasTool(t.armed ? te : null);
	}), e.registerKeybinding({
		id: p,
		label: "Paint dodge and burn",
		category: "Develop",
		defaultCombo: "Shift+D",
		handler: () => {
			e.navigation.current() === "develop" && e.stores.useDevelopStore.getState().photoId && L().getState().toggleArmed();
		}
	}), e.registerPanel({
		id: f,
		title: "Dodge & Burn",
		component: q,
		defaultDock: {
			module: "develop",
			direction: "right",
			width: 250
		},
		modules: ["develop"],
		onReset: () => void F()
	});
}
function ie() {
	let e = Q;
	if (e) {
		Q = null;
		try {
			L().getState().setArmed(!1), $?.(), $ = null, e.develop.setCanvasTool(null), e.unregisterProcessingStage(d);
		} catch (e) {
			console.warn("[dodge-and-burn] deactivate failed:", e);
		}
	}
}
//#endregion
export { u as EXT_ID, f as PANEL_ID, re as activate, ie as deactivate };

//# sourceMappingURL=index.js.map