import { BASE_URL, REGIONS } from './config.js';
import { slotStamp } from './time.js';

export const findRegion = id => REGIONS.find(r => r.id === id) ?? REGIONS[0];

/** The image product shown for a region: its HD variant when wanted and available. */
export function productFor(region, wantHd) {
  const hd = wantHd && Boolean(region.hd);
  return {
    code: hd ? region.hd : region.code,
    hd,
    aspectRatio: hd ? '16/9' : '4/3',
    layerSet: region.layer,
  };
}

export const frameUrl = (code, t) => `${BASE_URL}/img/${code}/${code}${slotStamp(t)}.jpg`;

export const layerUrl = (layer, product) => (product.hd
  ? `${BASE_URL}/images/layers/hd/${layer.hd}.png`
  : `${BASE_URL}/images/layers/normal/${layer.key}_${product.layerSet}.png`);
