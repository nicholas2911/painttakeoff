/**
 * The accounts server (a Supabase project). Everything here is public by
 * design: the key only lets the app ask for a sign-in code, and the signing
 * keys can check a pass but not make one. Secret keys never go in the app.
 */
export const AUTH_URL = 'https://jfqoswblgevjhrddbada.supabase.co/auth/v1';
/** The database's own door. Only what supabase/*.sql opens to signed-in people works. */
export const REST_URL = 'https://jfqoswblgevjhrddbada.supabase.co/rest/v1';
export const AUTH_KEY = 'sb_publishable_Dy0Poh15pPzwA6HxucKAqQ_TMR9DErp';

/** From AUTH_URL/.well-known/jwks.json. Before the server changes its signing
 *  key, ship a version with both here, or passes stop checking out. */
export const SIGNING_KEYS: readonly { kid: string; x: string; y: string }[] = [
  {
    kid: '0f200b60-c2d6-4386-a390-a35b66c462aa',
    x: 'uhoZWmV7-EssuV_pyBFrHi6zKWJa_amXTxZHcBuJJt4',
    y: '7fuvzAYw6MyTynqc69Snu5kJlyIpzP0bY_Pq-_J4QPQ',
  },
];
