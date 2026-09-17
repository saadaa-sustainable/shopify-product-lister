/** Google sign-in, hand-rolled on the OpenID Connect authorization-code flow.
 *
 *  No auth library: the app already has `jose` for its own session JWT, and Google's flow is
 *  three requests — redirect, exchange the code, verify the ID token against Google's JWKS. An
 *  identity from Google only becomes a session if the email is on the team sheet, so Google
 *  proves who you are and the sheet decides whether you are let in and as what role.
 *
 *  Env:
 *    GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET   from Google Cloud Console
 *    GOOGLE_OAUTH_ALLOWED_DOMAIN   optional, e.g. saadaa.in — refuses other Google accounts
 *                                  before the sheet is even consulted
 *  Redirect URI to register in the console: <origin>/api/auth/google/callback
 */

import { createRemoteJWKSet, jwtVerify } from 'jose'

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))

export function googleConfigured(): boolean {
  return !!(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET)
}

export function redirectUri(origin: string): string {
  return `${origin}/api/auth/google/callback`
}

/** Where to send the browser to start sign-in. `state` is echoed back and checked against a cookie. */
export function authorizationUrl(origin: string, state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? '',
    redirect_uri: redirectUri(origin),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
    ...(process.env.GOOGLE_OAUTH_ALLOWED_DOMAIN ? { hd: process.env.GOOGLE_OAUTH_ALLOWED_DOMAIN } : {}),
  })
  return `${AUTH_URL}?${q}`
}

export interface GoogleIdentity { email: string; name: string; picture: string | null; hd: string | null }

/** Swap the one-time code for tokens and verify the ID token. Throws on anything short of a
 *  verified, email-verified Google identity. */
export async function exchangeCode(code: string, origin: string): Promise<GoogleIdentity> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? '',
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? '',
      redirect_uri: redirectUri(origin),
      grant_type: 'authorization_code',
    }),
  })
  if (!res.ok) throw new Error(`Google token exchange failed: ${res.status}`)
  const { id_token } = (await res.json()) as { id_token?: string }
  if (!id_token) throw new Error('Google returned no ID token')

  const { payload } = await jwtVerify(id_token, JWKS, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: process.env.GOOGLE_OAUTH_CLIENT_ID,
  })
  if (!payload.email || payload.email_verified !== true) throw new Error('Google account has no verified email')

  const allowed = process.env.GOOGLE_OAUTH_ALLOWED_DOMAIN
  if (allowed && payload.hd !== allowed) throw new Error(`Only ${allowed} accounts can sign in`)

  return {
    email: String(payload.email).toLowerCase(),
    name: String(payload.name ?? payload.email),
    picture: typeof payload.picture === 'string' ? payload.picture : null,
    hd: typeof payload.hd === 'string' ? payload.hd : null,
  }
}
