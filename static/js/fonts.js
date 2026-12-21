// Web fonts for the canvas (preview and export draw with them). Loaded from jsDelivr; if a font cannot be
// loaded the system fonts named after it in the CSS stacks are used instead.
const BASE = "https://cdn.jsdelivr.net/npm/@fontsource";
const face = (pkg, file, family, weight, style = "normal") => [family, String(weight), style, `${BASE}/${pkg}@5/files/${file}.woff2`];

const GROUPS = {
  urdu: [
    face("noto-nastaliq-urdu", "noto-nastaliq-urdu-arabic-400-normal", "Noto Nastaliq Urdu", 400),
    face("noto-nastaliq-urdu", "noto-nastaliq-urdu-arabic-700-normal", "Noto Nastaliq Urdu", 700),
    face("noto-naskh-arabic", "noto-naskh-arabic-arabic-400-normal", "Noto Naskh Arabic", 400),
    face("noto-naskh-arabic", "noto-naskh-arabic-arabic-700-normal", "Noto Naskh Arabic", 700),
  ],
  display: [
    face("anton", "anton-latin-400-normal", "Anton", 400),
    face("bebas-neue", "bebas-neue-latin-400-normal", "Bebas Neue", 400),
    face("montserrat", "montserrat-latin-800-normal", "Montserrat", 800),
    face("montserrat", "montserrat-latin-900-normal", "Montserrat", 900),
    face("poppins", "poppins-latin-800-normal", "Poppins", 800),
    face("pacifico", "pacifico-latin-400-normal", "Pacifico", 400),
    face("press-start-2p", "press-start-2p-latin-400-normal", "Press Start 2P", 400),
    face("playfair-display", "playfair-display-latin-700-italic", "Playfair Display", 700, "italic"),
    face("bangers", "bangers-latin-400-normal", "Bangers", 400),
    face("bungee", "bungee-latin-400-normal", "Bungee", 400),
    face("permanent-marker", "permanent-marker-latin-400-normal", "Permanent Marker", 400),
    face("playfair-display", "playfair-display-latin-700-normal", "Playfair Display", 700),
  ],
};
const loading = {};

/** Load a group of fonts ("urdu" or "display"). Resolves true when all of them are ready. */
export function ensureFonts(group) {
  if (!loading[group]) {
    loading[group] = Promise.all(GROUPS[group].map(async ([family, weight, style, url]) => {
      try {
        const f = new FontFace(family, `url(${url})`, { weight, style });
        await f.load();
        document.fonts.add(f);
        return true;
      } catch { return false; }
    })).then((r) => r.every(Boolean));
  }
  return loading[group];
}
export const ensureUrduFonts = () => ensureFonts("urdu");
export const ensureDisplayFonts = () => ensureFonts("display");
