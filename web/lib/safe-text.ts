/** Guards for text a person typed that ends up in a sheet or an email. Pure. */

export const NAME_ERROR = 'Use letters only in the name'
export const isName = (v: string) => /^[\p{L}\p{M} .'’-]{1,60}$/u.test(v)
/** A plain address: no spaces or control characters, and not starting the way a formula or a Sheets text mark (') does. */
export const isPlainEmail = (v: string) => /^[^\s@\p{Cc}=+'-][^\s@\p{Cc}]*@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u.test(v)
/** A name that passes isName, from the address, for when none was typed. */
export const nameFromEmail = (email: string) =>
  email.split('@')[0].replace(/[^\p{L}\p{M} .'’-]+/gu, ' ').replace(/^[^\p{L}]+/u, '').trim().slice(0, 60) || 'Team member'

/** For a USER_ENTERED cell: the leading apostrophe keeps a would-be formula as text, and Sheets does not return it.
 *  A value that already starts with one gets a second, or Sheets would swallow the first and change the value. */
export const sheetText = (v: string) => (/^[=+\-@\t\r']/.test(v) ? `'${v}` : v)

const ENTITY: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escapeHtml = (v: string) => v.replace(/[&<>"']/g, c => ENTITY[c])
