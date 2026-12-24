# One login into the group's other systems

The platform owner opens another system from **SaaS Business** without typing its
password. Nobody else can. Each system's own sign-in stays as it was, as the way in
when this ERP is down.

| | |
|---|---|
| Who | One account: the platform admin (`PLATFORM_SUPERADMIN_EMAILS`, in the first business) who switched it on for that system |
| Needs | Their phone code, passed at this very sign-in |
| Systems | Content Engine, Ceylon Tea (`src/lib/oneLogin.ts`). **Never Aura Trading Lab**: real money is behind it |

## The exchange

1. The menu opens the system's own `/owner-sign-in`. It keeps a random `verifier`
   in an HttpOnly cookie and sends the browser to
   `/sign-in-to/<system>?challenge=<SHA-256 of the verifier, hex>` here.
2. This app checks the session, the platform admin, the phone code and the
   switch. It makes a pass (kept only as a hash, for 60 seconds) and sends the
   browser to `<the system's address in our settings>/owner-sign-in/done?code=<pass>`.
   The address never comes from the request.
3. The system reads its cookie.
4. Its server calls, with its connection key:

```
POST https://operation.baza-boutique.com/api/platform/owner-sign-in
Authorization: Bearer <its connection key>
{ "code": "<pass>", "verifier": "<from the cookie>" }   →   { "ok": true, "email": "…", "name": "…" }  or  { "ok": false }
```

The pass is spent by the first try, right or wrong. `ok` is true only if the key is
that system's, the verifier fits, and the owner is still active, still a platform
admin, and still has the phone code and the switch on. The system then starts its
own owner session, which ends by its own rules: signing out here doesn't end it.

So a pass in a log or a browser history is worth nothing, a stolen connection key
can't sign anyone in without the owner's signed-in browser, and no password
leaves either side.

## Adding a system

Give it the two pages and the call above, then add its address to `ADDRESS` in
`src/lib/oneLogin.ts` and its link in `src/lib/saasSystems.ts`. The switch on the
Clients page asks the system's `/owner-sign-in` first and refuses while it isn't there.
