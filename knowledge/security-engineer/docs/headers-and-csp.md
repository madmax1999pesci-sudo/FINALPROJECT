Source: https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html and HTTP_Headers_Cheat_Sheet (github.com/OWASP/CheatSheetSeries)
Retrieved: 2026-12-14

# Headers we ship (public/_headers)

- `Content-Security-Policy`: `default-src 'self'; script-src 'self' https://esm.sh; connect-src 'self' https://<project>.supabase.co; img-src 'self' data: https:; style-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`. OWASP: `X-Frame-Options` "has been obsoleted by the `frame-ancestors` CSP directive".
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- No inline scripts (CSP "Restricting Inline Scripts"), so no `'unsafe-inline'`.
- `img-src https:` is needed for news thumbnails and company logos from Finnhub.
