# Mail Domain Verification

**Tech used:** TypeScript, Express

## Run

```bash
npm run dev
```

## How it works

- `index.ts` is the main file. It accepts `POST` requests at the `/signup` endpoint, used only for sign-up.
- The `validateSignup` middleware checks that the request body contains a valid email and password.
- The `emailDomainGuard` middleware checks that the email domain is in the allow-list.
- If both middleware checks pass, the server responds with status `201`.
