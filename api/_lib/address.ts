/**
 * Service address helpers shared by the calendar event, the emails, and the CRM forward.
 *
 * The state is always TX: Garage Cowboy only serves Dallas-Fort Worth, so the booking form
 * collects street, city, and zip, and the state is fixed here rather than asked for.
 */

export const SERVICE_STATE = 'TX';

export interface ServiceAddress {
  streetAddress: string;
  city: string;
  zipCode: string;
}

/** One-line address, e.g. "123 Main St, Fort Worth, TX 76102". */
export function formatServiceAddress(address: ServiceAddress): string {
  return `${address.streetAddress.trim()}, ${address.city.trim()}, ${SERVICE_STATE} ${address.zipCode.trim()}`;
}

/** Google Maps search link for an address, for one-tap directions from an email. */
export function googleMapsUrl(address: ServiceAddress): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formatServiceAddress(address))}`;
}
