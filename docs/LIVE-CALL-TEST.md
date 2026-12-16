# Live call test

Run these steps yourself to test the phone agent on a real call. Calls are real and billed to your Vobiz account.
Only call numbers you own. Replace `FROM_NUMBER` (an active Vobiz number on your account) and `TO_NUMBER`
(your own phone) with E.164 numbers, for example `+919876543210`.

You need a model key that works (`OPENAI_API_KEY`, or `OPENAI_BASE_URL` + `OPENAI_MODEL` for another
OpenAI-compatible provider). Without one, the call connects but every answer is "something went wrong".

## Option A: on Replit (no tunnel)

1. Import the repo and add the Secrets `VOBIZ_AUTH_ID`, `VOBIZ_AUTH_TOKEN`, `OPENAI_API_KEY`.
2. Press **Run**. The Console prints `Phone agent answer URL: https://<your-repl>.replit.dev/voice/answer`.
   Replit's dev URL is public, so it is your `PUBLIC_URL`. Copy the answer URL.
3. Continue at [Point a Vobiz Application at the agent](#point-a-vobiz-application-at-the-agent).

The dev URL only works while the workspace is running. For a URL that stays up, publish the app and set
`PUBLIC_URL` to the published URL in the production secrets.

## Option B: on your computer

Terminal 1, start the server:

```bash
cd Vobiz-Replit-Agent
set -a; source .env; set +a        # VOBIZ_AUTH_ID, VOBIZ_AUTH_TOKEN, OPENAI_API_KEY
export PORT=3000
npm install --no-audit --no-fund && npm start
```

Terminal 2, open a tunnel:

```bash
cloudflared tunnel --url http://localhost:3000
# prints https://<random>.trycloudflare.com
```

Terminal 1 again: stop the server (Ctrl+C), set the public URL, and start it again:

```bash
export PUBLIC_URL=https://<random>.trycloudflare.com
npm start
# expect: Phone agent answer URL: https://<random>.trycloudflare.com/voice/answer
```

Check that Vobiz can reach it. An unsigned request must be refused:

```bash
curl -s -X POST "$PUBLIC_URL/voice/answer" -d CallUUID=test
# <error>missing X-Vobiz-Signature-V3 header</error>
```

## Point a Vobiz Application at the agent

In the [Vobiz console](https://console.vobiz.ai):

1. Open **Applications** and create an application (or edit one you use for testing).
2. Set **Answer URL** to `<PUBLIC_URL>/voice/answer`, method `POST`.
3. Set **Hangup URL** to `<PUBLIC_URL>/voice/hangup`, method `POST` (optional; it clears the call's memory).
4. Save. Open **Phone Numbers**, pick `FROM_NUMBER`, and attach it to this application.

## Inbound test

Call `FROM_NUMBER` (your Vobiz number) from your phone. Ask "What is my Vobiz account balance?", then say "goodbye".

## Outbound test

In a new terminal, from the repo folder (same `.env`). The calling flag is set for this one command only, so the
running server stays read-only:

```bash
set -a; source .env; set +a
export PUBLIC_URL=https://<your public URL>
VOBIZ_ENABLE_CALLS=true VOBIZ_ALLOWED_DESTINATIONS=TO_NUMBER \
  npm run call -- --from FROM_NUMBER --to TO_NUMBER
# prints the numbers and asks for --yes; check them, then:
VOBIZ_ENABLE_CALLS=true VOBIZ_ALLOWED_DESTINATIONS=TO_NUMBER \
  npm run call -- --from FROM_NUMBER --to TO_NUMBER --yes
```

Answer the call on `TO_NUMBER` and talk to the agent.

## What success looks like

Server log, for one call:

```text
[phone] <CallUUID> answered (inbound from +91...)
[phone] <CallUUID> caller: What is my Vobiz account balance?
[vobiz-mcp] info GET balance -> 200 (150ms)
[phone] <CallUUID> agent: Your balance is ... rupees.
[phone] <CallUUID> caller: goodbye
[phone] <CallUUID> hung up
```

`npm run call` prints the `make_call` result with the call's request UUID; `queued` means Vobiz accepted it.

## If it fails

| Log line | Cause |
|---|---|
| `[phone] rejected /voice/answer: invalid Vobiz signature` | `PUBLIC_URL` differs from the URL in the application (scheme, host or path), or `VOBIZ_AUTH_TOKEN` belongs to another account. |
| `[phone] rejected ...: missing X-Vobiz-Signature-V3 header` | The request did not come from Vobiz. For a manual test only, set `VOBIZ_WEBHOOK_SIGNATURE=verify_if_present`. |
| `[phone] ... agent error: 401 ...` | The model key is wrong. |
| No `[phone]` lines at all | The application's answer URL is wrong or the tunnel is down. |
| `call: set VOBIZ_ENABLE_CALLS=true` or a `calls_disabled` / destination error | The calling flag or `VOBIZ_ALLOWED_DESTINATIONS` is missing for that command. |
