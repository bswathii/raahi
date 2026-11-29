import { config } from '../config.js';
import * as geoapify from './geoapify.js';
import * as google from './google.js';
import * as osm from './osm.js';

export { MapsError, PLACE_CATEGORIES } from './common.js';
export { seededNearbyFallback } from './osm.js';

const providers = { geoapify, google, osm };

function activeProvider() {
  if (config.maps.provider === 'google' && config.maps.googleApiKey) return google;
  if (config.maps.provider === 'geoapify' && config.maps.geoapifyApiKey) return geoapify;
  return osm;
}

export function activeProviderName() {
  if (config.maps.provider === 'google' && config.maps.googleApiKey) return 'google';
  if (config.maps.provider === 'geoapify' && config.maps.geoapifyApiKey) return 'geoapify';
  return 'osm';
}

export const routeTo = (origin, destination) => activeProvider().routeTo(origin, destination);

export async function placesNear(origin, place, count = 5) {
  const providerName = activeProviderName();
  try {
    const places = await providers[providerName].placesNear(origin, place, count);
    return { places, source: `live:${providerName}`, isFallback: false };
  } catch (error) {
    // If configured Geoapify/Google fails or Overpass is unreachable offline, try OSM once if not already OSM, else labeled seeded fallback
    if (providerName !== 'osm') {
      try {
        const osmPlaces = await osm.placesNear(origin, place, count);
        return { places: osmPlaces, source: 'live:osm_fallback', isFallback: false, warning: error.message };
      } catch (_) {
        // fall through to labeled seeded fallback
      }
    }
    return {
      places: osm.seededNearbyFallback(origin, place.category),
      source: 'seeded_fallback',
      isFallback: true,
      warning: error.message || 'Live places provider unreachable',
    };
  }
}

export const geocodeAddress = (address, { area = null, near = null } = {}) =>
  activeProvider().geocodeAddress(address, { area, near });
