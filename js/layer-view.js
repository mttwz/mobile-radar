import { LAYERS } from './config.js';
import { layerUrl } from './products.js';

/** Map overlays (towns, borders, …) for the enabled layers of the current product. */
export function renderLayers(container, enabled, product) {
  const images = LAYERS.filter(layer => enabled[layer.key]).map(layer => {
    const img = document.createElement('img');
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.src = layerUrl(layer, product);
    return img;
  });
  container.replaceChildren(...images);
}
