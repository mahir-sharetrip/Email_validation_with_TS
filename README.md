# Mail Domain Verification

Email sign-up is accepted only from trusted email domains, such as Gmail, Outlook,
Yahoo and university domains. This is an **allowlist**: only listed domains pass.
Throwaway domains (mailinator.com, yopmail.com, …) fail without having to be listed,
so new ones are blocked on the day they appear.

**Tech:** Node.js, TypeScript, Express 5, Joi, Jest.

## Run

```bash
npm install
npm run dev      # development, with tsx
npm run build    # compile to dist/
npm start        # run the compiled server
npm test         # run the Jest tests
```

The server reads `PORT` from `.env` (default `3000`).

```bash
curl -X POST http://localhost:3000/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"user@gmail.com","password":"correct-horse-battery"}'
```

## Design

### Request flow

```
POST /signup
  -> express.json()      parse the body
  -> validateSignup      Joi: body shape, email syntax, password length; trims the email
  -> emailDomainGuard    is the domain on the allowlist?
  -> handler             201 { message, email }
```

The domain check runs **before** the handler, so a rejected domain never reaches the
part of the flow that would create a user or send an OTP email.

Only `POST /signup` is guarded. Login and "Sign in with Google/Apple/Facebook" do
not pass through this middleware, so existing users are never affected.

### Files

| File | Role |
|---|---|
| [src/domain_check.ts](src/domain_check.ts) | Pure logic. `getDomain(email)` and `isEmailAllowed(email, allowList)`. No Express, no files, no environment, so it is easy to test. |
| [src/email_validation.ts](src/email_validation.ts) | Loads and normalises `allowList.txt` once at startup. Exports the `emailDomainGuard` middleware. |
| [src/joi_validation.ts](src/joi_validation.ts) | Joi schema and the `validateSignup` middleware. |
| [src/index.ts](src/index.ts) | Express app, the `/signup` route and the JSON error handler. |

### Finding the domain

An address can contain more than one `@` when the local part is quoted, for example
`"john@work"@gmail.com`. A domain can never contain `@`, so the domain is always the
text after the **last** `@`. More than one `@` is accepted only when the local part
is quoted, so `bot@mailinator.com@gmail.com` is rejected.

The domain is then trimmed and lower-cased. It must be at most 253 characters and
have at least two labels. Each label must be 1–63 ASCII letters, digits or inner
hyphens.

### Matching rules   - Also say why you return 503 when the list is empty. That was a good decision, so explain it.


| Rule | Matches | Does not match |
|---|---|---|
| `gmail.com` (exact) | `gmail.com` | `mail.gmail.com`, `evilgmail.com` |
| `*.edu.bd` (family) | `du.edu.bd`, `cse.du.edu.bd` | `edu.bd`, `fakeedu.bd`, `edu.bd.evil.com` |

A family rule matches on a whole-label boundary (the domain must end with `.edu.bd`,
including the dot), not on a plain `endsWith("edu.bd")` or `includes`. A family rule
does not match the bare suffix itself. To allow both, list both: `example.com` and
`*.example.com`.

### Lookalike and normalisation cases

Handled:
- Upper case and surrounding spaces: `  Someone@GMAIL.com ` is a Gmail address.
- A trailing dot (`gmail.com.`) is rejected as invalid.
- Non-ASCII lookalikes, such as a Cyrillic `о` in `gmail.cоm`, zero-width and
  full-width characters, are rejected, because domain labels must be ASCII.
- The punycode form of a lookalike (`xn--…`) is valid syntax, but it is not on the
  allowlist, so it is rejected.

### Errors

Every error has the same shape: `{ code, message }`. The message tells the user what
to do next.

| Status | `code` | When |
|---|---|---|
| 400 | `EMAIL_DOMAIN_NOT_ALLOWED` | The domain is valid but not on the allowlist. |
| 400 | `INVALID_EMAIL` | The domain part is not a valid domain. |
| 400 | `VALIDATION_ERROR` | Joi rejected the body; `message` says which field and why. |
| 400 | `INVALID_JSON` | The body is not valid JSON. |
| 503 | `SIGNUP_UNAVAILABLE` | The allowlist is missing or empty (see below). |
| 500 | `INTERNAL_ERROR` | Unexpected error. It is logged on the server. |

Example:

```json
{
  "code": "EMAIL_DOMAIN_NOT_ALLOWED",
  "message": "Please sign up with Gmail, Outlook, Yahoo or your university email."
}
```

## How to change the allowlist

The allowlist is [allowList.txt](allowList.txt) in the project root. No code change
is needed.

1. Edit `allowList.txt`. Write one rule per line:
   ```
   # Big providers
   gmail.com
   outlook.com

   # Every university domain in Bangladesh
   *.edu.bd
   ```
   - `example.com` allows exactly that domain.
   - `*.example.com` allows every subdomain of it.
   - Case and spaces around a line do not matter. Blank lines and lines that start
     with `#` are ignored. Windows line endings are fine.
2. **Restart the server.** The file is read once at startup, not on every request.
   `npm run dev` does not reload on its own when this file changes.
3. Check the log. If the file is missing or has no rules, the server logs
   `Email sign-up is disabled.` at startup.

The path is resolved relative to the code, not to the folder the server is started
from, so it works the same for `npm run dev` and `npm start`.

## Why 503 when the allowlist is missing or empty

If `allowList.txt` cannot be read, or contains no rules, the server still starts,
but `POST /signup` answers:

```json
{ "code": "SIGNUP_UNAVAILABLE", "message": "Sign-up is temporarily unavailable. Please try again later." }
```

I looked at three ways this could go, and chose the third:

1. **Fail open (accept every domain).** This quietly turns the feature off. The bots
   would be back at once, and nobody would notice until fake accounts show up in the
   user table. Not safe.
2. **Crash at startup.** This is safe, but it also takes down login and every other
   route because of one bad config file. The damage is too wide.
3. **Fail closed, on this route only (chosen).** No unchecked sign-up gets through,
   and the rest of the server keeps working.

Why **503** and not 400:
- **400 blames the client.** It would tell a real user with a valid Gmail address
  that their input is wrong. That is untrue, and nothing they change would help.
- **503 says the server is at fault and it is temporary.** The message tells the user
  to try again later, which is the right next step.
- **5xx responses show up in monitoring.** A spike of 503s on `/signup` alerts the
  team, while a spike of 400s looks like normal user mistakes.

Joi still runs first, so a bad body still gets a 400. Only a request that would
otherwise have been checked against the list gets the 503. The cause is also logged
once at startup.

## What I chose not to do, and why

- **Typo suggestions** ("Did you mean gmail.com?"). Someone who types `gmial.com` is
  not a bot, but they are rejected today. The message tells them which providers
  work. Suggestions are a good next step, but they need care so they don't suggest a
  domain to an attacker.
- **Unicode domains.** Non-ASCII domains are rejected outright. Allowing them safely
  needs IDN normalisation and confusable-character checks. All the allowed providers
  use ASCII domains.
- **Reloading the allowlist while the server runs.** Reading the file once keeps the
  request path simple and fast. A restart is a small cost for a file that rarely
  changes.
- **An environment variable for the list.** The task suggests one. I used a file
  instead because a list of 19+ rules is easier to read, comment and review in a
  pull request. It is still configuration: changing it needs no code change.
- **A blocklist of disposable domains.** It is always out of date. The allowlist
  already blocks them.
- **MX/DNS checks, rate limiting, CAPTCHA, email confirmation.** These are useful
  against bots, but they are separate features with their own costs.
- **A database and password hashing.** The task says no database is needed, so the
  endpoint only returns 201 with the email.

## Tests

`npm test` runs 189 Jest tests:
- **[domain_check.test.ts](tests/domain_check.test.ts)**: the pure logic. Covers normal
  cases, wildcard attacks (`edu.bd.evil.com`, `fakeedu.bd`, `edu.bd`), multiple `@`,
  lookalikes, length limits and an empty list.
- **[signup.test.ts](tests/signup.test.ts)**: the full request flow and every error
  response.
- **[allowlist_parsing.test.ts](tests/allowlist_parsing.test.ts)**: comments, blank
  lines, case, tabs, Windows line endings, and that the file is read only once.
- **[allowlist_missing.test.ts](tests/allowlist_missing.test.ts)**,
  **[allowlist_empty.test.ts](tests/allowlist_empty.test.ts)**: the 503 behaviour.
