# @maple/auth

Who is calling. Pure checks, no database.

```
src/actor/                 Actor type and builders (specs/00 §5)
src/tokens/accessToken.ts  OAuth JWT verification: RS256/ES256, iss, single aud = our resource, ≤ 60 min (RT-030)
src/tokens/guestToken.ts   256-bit guest cart tokens, stored as HMAC, constant-time compare
src/tokens/scopes.ts       scopes and tool → scope table (specs/06 §4)
```

Import rules: docs/CODEBASE.md §3.
