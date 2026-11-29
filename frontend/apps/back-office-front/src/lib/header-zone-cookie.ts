// Used only for the admin studies server-rendered list. Authentication stays in HttpOnly cookies.
export const HEADER_ZONE_COOKIE = 'bo_display_zone';
export function clearHeaderZoneCookie() {
  if (typeof document !== 'undefined') document.cookie = HEADER_ZONE_COOKIE + '=; Path=/; Max-Age=0; SameSite=Lax';
}
