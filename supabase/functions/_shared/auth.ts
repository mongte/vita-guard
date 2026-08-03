/**
 * Edge cron / job auth helpers (design § Edge auth).
 */

export function isCronAuthorized(req: Request): boolean {
  const secret = Deno.env.get('CRON_SECRET');
  const header = req.headers.get('x-cron-secret');
  return Boolean(secret && header === secret);
}
