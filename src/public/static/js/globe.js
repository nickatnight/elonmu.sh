/**
 * @typedef {{ autoRotate: boolean, autoRotateSpeed: number,
 *   addEventListener(type: string, listener: () => void): void }} Controls
 */

const hasWebGL = () => {
  try {
    const canvas = document.createElement('canvas');

    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

/**
 * @param {HTMLElement} pane
 * @param {{ className: string, text: string }} fallback
 */
const showFallback = (pane, { className, text }) => {
  const note = document.createElement('p');

  note.className = className;
  note.textContent = text;
  pane.append(note);
};

const afterLoad = () =>
  document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise((resolve) =>
        window.addEventListener('load', resolve, { once: true })
      );

/** @param {string} src */
const loadScript = (src) =>
  new Promise((resolve, reject) => {
    const script = document.createElement('script');

    script.src = src;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`globe: could not load ${src}`));
    document.head.append(script);
  });

/**
 * @template T
 * @param {HTMLElement} pane
 * @param {{
 *   request: () => Promise<Response>,
 *   parse: (body: unknown) => T,
 *   fallback: { className: string, text: string }
 * }} options
 * @returns {Promise<{ Globe: Function, texture: string, data: T } | null>}
 */
export const loadGlobe = async (pane, { request, parse, fallback }) => {
  const globeSrc = pane.dataset.globeSrc;
  const small = matchMedia('(max-width: 56rem)').matches;
  const texture = (small && pane.dataset.textureSmall) || pane.dataset.texture;

  if (!globeSrc || !texture) return null;

  if (!hasWebGL()) {
    showFallback(pane, fallback);

    return null;
  }

  await afterLoad();
  new Image().src = texture;
  /** @type {T} */
  let data;

  try {
    const [, res] = await Promise.all([loadScript(globeSrc), request()]);

    data = parse(await res.json());
  } catch {
    return null;
  }

  const Globe = /** @type {{ Globe?: unknown }} */ (
    /** @type {unknown} */ (window)
  ).Globe;

  if (typeof Globe !== 'function') {
    showFallback(pane, fallback);

    return null;
  }

  return { Globe, texture, data };
};

/**
 * @param {{ controls(): Controls }} globe
 * @param {boolean} reducedMotion
 */
export const autoRotate = (globe, reducedMotion) => {
  const controls = globe.controls();

  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.3;
  controls.addEventListener('start', () => {
    controls.autoRotate = false;
  });

  return controls;
};
