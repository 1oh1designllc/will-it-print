// --- Will It Print? launch settings -------------------------------------------
// Edit THIS FILE ONLY to turn on the money-model pieces. No other code changes
// needed. Anything left as an empty string '' simply doesn't render yet.

// Where the 1Oh1 lead CTA on the result page points — the "Fix my file" page,
// which carries the $49 fix offer, design tiers, and the pay/intake flow.
//
// Now the real page on the company site, which has a proper intake form
// delivering to Formspree, rather than the local fix.html stopgap that could
// only open a pre-filled mailto. The context this file's CTA already carries
// in the query string (file, size, method, issues) is read by that page and
// used to fill the form in, so nothing has to be typed twice. qty is still
// sent and simply ignored there: the fix is priced per file, not per copy.
//
// public/fix.html is left in place deliberately. Nothing links to it now, but
// it is the fallback if the company site is ever down, and removing it would
// break any link already shared.
export const ONE_OH_ONE_CONTACT = 'https://1oh1designllc.com/fix-my-file';

// Donation button (Ko-fi / Buy Me a Coffee). Paste your link to switch it on,
// e.g. 'https://ko-fi.com/1oh1design'. Empty = hidden.
export const DONATE_URL = 'https://ko-fi.com/1oh1designllc';

// Email-capture endpoint for "email me the report" (Formspree free tier works:
// create a form, paste its endpoint like 'https://formspree.io/f/abcdwxyz').
// Empty = the email capture is hidden.
export const EMAIL_ENDPOINT = 'https://formspree.io/f/mvkzlyoy';

// "Send this file for a fix" — the opt-in upload on the result screen. The file
// is only uploaded when the customer clicks send (checking stays in-browser).
// This points at the same Formspree form the company site's "Fix my file" page
// uses ("Fix my file — job requests", notifies 1oh1designllc@gmail.com), so a
// request from the tool lands in the same inbox — with the file attached and the
// check results in the body, so nothing has to be re-typed or re-hosted.
//
// IMPORTANT: receiving the actual file needs file uploads enabled on the
// Formspree plan (their paid tier). Without it the text still arrives but the
// attachment is dropped. If you turn on "Restrict submissions to domain" on this
// form, add willitprint.io alongside 1oh1designllc.com or tool uploads are blocked.
// Empty string = the send-for-fix panel is hidden.
export const SEND_FIX_ENDPOINT = 'https://formspree.io/f/xbgyrrjr';

// "Get it printed" partner, shown on ready / almost verdicts (the moment the
// file is press-ready). Swap PRINT_PARTNER_URL for a referral / UTM link once
// you've set up a commission arrangement, so orders are tracked to you.
// Empty URL = the block is hidden.
export const PRINT_PARTNER_NAME = 'The Bronx Design Group';
export const PRINT_PARTNER_URL = 'https://www.bronxdesign.com';

// Referral tracking for the public site's "Get it printed" (no tracker on our
// side — the code rides the order; the printer counts it). See shops.js.
export const PRINT_PARTNER_REF = 'willitprint';   // ?ref= on the web order link
export const PRINT_PARTNER_CODE = 'WIP-BRONX';     // code shown + baked into orders
export const PRINT_PARTNER_OFFER = '';             // optional incentive, e.g. '10% off'
export const PRINT_PARTNER_BEACON = '';            // optional cookieless click counter; empty = OFF
