/** Roughly where a public IP address is, as this app's server looks it up. */
export interface IpLocation {
  latitude: number;
  longitude: number;
  /** assumed uncertainty: the database has none */
  radiusKm: number;
  /** town or region */
  place: string;
}

/** By IP address; those without a known location are missing. */
export type IpLocations = Record<string, IpLocation>;
