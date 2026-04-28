import { config } from '../config';
import logger from '../config/logger';

interface NominatimAddress {
  suburb?: string;
  neighbourhood?: string;
  quarter?: string;
  town?: string;
  city?: string;
  municipality?: string;
  county?: string;
  state_district?: string;
  state?: string;
  province?: string;
}

interface NominatimReverseResponse {
  display_name?: string;
  address?: NominatimAddress;
}

class LocationService {
  private cachedLocationName: string | null = null;

  async getLocationName(): Promise<string> {
    if (this.cachedLocationName) {
      return this.cachedLocationName;
    }

    const fallbackLocation = config.iqair.fallbackLocationName;

    try {
      const url = new URL('https://nominatim.openstreetmap.org/reverse');
      url.searchParams.set('format', 'jsonv2');
      url.searchParams.set('lat', config.iqair.lat);
      url.searchParams.set('lon', config.iqair.lng);
      url.searchParams.set('zoom', '13');
      url.searchParams.set('addressdetails', '1');

      const response = await fetch(url, {
        headers: {
          'Accept-Language': 'th,en',
          'User-Agent': 'auto-iqair/1.0 (+reverse-geocoding)',
        },
      });

      if (!response.ok) {
        throw new Error(`Reverse geocoding failed with status ${response.status}`);
      }

      const data = (await response.json()) as NominatimReverseResponse;
      const locationName = this.formatLocationName(data);

      this.cachedLocationName = locationName || fallbackLocation;
      return this.cachedLocationName;
    } catch (error) {
      logger.warn('Failed to resolve location name from coordinates. Using fallback.', error);
      this.cachedLocationName = fallbackLocation;
      return this.cachedLocationName;
    }
  }

  private formatLocationName(data: NominatimReverseResponse): string | null {
    const address = data.address;
    if (!address) {
      return data.display_name?.split(',').slice(0, 2).join(', ').trim() || null;
    }

    const parts = [
      address.suburb,
      address.neighbourhood,
      address.quarter,
      address.town,
      address.city,
      address.municipality,
      address.county,
      address.state_district,
      address.province,
      address.state,
    ]
      .filter((part): part is string => Boolean(part))
      .map(part => part.trim());

    const uniqueParts = [...new Set(parts)];
    if (uniqueParts.length === 0) {
      return data.display_name?.split(',').slice(0, 2).join(', ').trim() || null;
    }

    return uniqueParts.slice(0, 2).join(', ');
  }
}

export default new LocationService();
