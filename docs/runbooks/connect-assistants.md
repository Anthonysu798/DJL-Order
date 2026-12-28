# Letting people connect ChatGPT and Claude (specs/06 section 11)

Guests can order from a chat without this. Connecting an account adds their order history, saved addresses, reorder and saved cards.

People sign in on **our** page, with our codes and passkeys. WorkOS only hands the tokens to the assistants
("Standalone Connect", workos.com/docs/authkit/connect/standalone).

## Set up, once per environment
1. In the WorkOS dashboard: a custom domain for AuthKit, `auth.<domain>`.
2. Connect -> Configuration: turn on **Client ID Metadata Document** and **Dynamic Client Registration**, and set the **Login URI** to
   `https://www.<domain>/account/connect`.
3. Add the scopes of specs/06 section 4 and both resources, `https://mcp.<domain>/mcp` and `https://mcp.<domain>/claude/mcp`.
   Access tokens live 60 minutes at most; ours refuses longer ones.
4. Leave WorkOS's own consent page on. Any app can register itself, so that page, which shows the confirmed address the access goes to, is
   what stops a stranger's app. WorkOS has no list of allowed addresses (read 2026-12-28); if it gets one, allow only ChatGPT's and Claude's.
5. Settings:

   | Where | What |
   |---|---|
   | api | `WORKOS_API_KEY`, `OAUTH_ISSUER=https://auth.<domain>` |
   | mcp | `OAUTH_ISSUER=https://auth.<domain>`, `OAUTH_JWKS_URL=https://auth.<domain>/oauth2/jwks`, `OAUTH_AUTHORIZATION_ENDPOINT=https://auth.<domain>/oauth2/authorize`, `OAUTH_TOKEN_ENDPOINT=https://auth.<domain>/oauth2/token` |

6. Try it with a custom connector in Claude and developer mode in ChatGPT: "Show my DJL orders".

## If it goes wrong
- **"This connection attempt is over":** the attempt was too old. Start again in the assistant.
- **401 in the chat server's log (`wrong_audience`):** the resource in step 3 doesn't match the address the person entered.
- **"server_error" after signing in:** the browser lost WorkOS's cookie. Start again in one browser.

Not built yet: a list of connected assistants on our account page (EC-203). People disconnect in the assistant; staff can in the WorkOS dashboard.
