// Browser-Attrappe zum Laden der Client-Module in Node: genug, damit Importe und reine HTML-Funktionen laufen (kein DOM).
const any = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : any), apply: () => any, construct: () => any, set: () => true });
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
class Watch { observe() {} disconnect() {} unobserve() {} }
export function stubDom() {
  Object.assign(globalThis, { window: globalThis, document: any, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), HTMLElement: class {}, customElements: { define() {}, get() {} },
    MutationObserver: Watch, ResizeObserver: Watch, IntersectionObserver: Watch, requestAnimationFrame: () => 0, localStorage: store(), sessionStorage: store(), CSS: { escape: (x) => x },
    location: { hash: '', pathname: '/', search: '', href: 'http://spiel.example/', host: 'spiel.example', hostname: 'spiel.example', protocol: 'http:', origin: 'http://spiel.example' }, history: { state: null } });
}
