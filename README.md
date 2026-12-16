# Vobiz Replit agent

A Replit template: a small chat page and a phone agent where an AI agent answers questions about your Vobiz account using the Vobiz MCP server's tools. It is read-only by default.

Import it into Replit, add three Secrets, press **Run**, and ask _"What is my Vobiz account balance?"_.

**Import into Replit:** open [replit.com/github.com/vobiz-ai/Vobiz-Replit-Agent](https://replit.com/github.com/vobiz-ai/Vobiz-Replit-Agent), or go to [replit.com/import](https://replit.com/import), choose **GitHub** and pick this repository.

## How it works

```
 Browser (chat page)
        |  POST /api/chat
        v
 Node server (src/server.js) ---- Chat Completions ----> OpenAI model
        |  MCP over stdio                                   |
        v                                                   | asks for tools
 npx -y @vobiz/mcp@1.4.3  <---- tool calls -----------------+
        |  X-Auth-ID / X-Auth-Token
        v
 Vobiz REST API (api.vobiz.ai)
```

1. The server starts the [Vobiz MCP server](https://www.vobiz.ai/docs/resources/vobiz-mcp) as a child process with your Auth ID and Auth Token.
2. It lists the server's tools and gives them to the model as function tools.
3. When the model asks for a tool (for example `get_account_balance`), the server runs it through MCP and sends the result back, until the model answers.
4. Only read-only tools are registered unless you opt in (see [Let the agent place calls](#let-the-agent-place-calls)).

The app has three runtime dependencies: `openai`, `@modelcontextprotocol/sdk` and `@vobiz/mcp`. It uses `node:http`, with no web framework.

## Prerequisites

- A Replit account.
- A Vobiz account. Copy your **Auth ID** and **Auth Token** from the overview page of the [Vobiz console](https://console.vobiz.ai).
- An OpenAI API key (or a key for any OpenAI-compatible provider, see [Configuration](#configuration)).

Replit provides Node.js 22 through the `nodejs-22` module in `.replit`. The Vobiz MCP server needs Node.js 22.9 or newer.

## Quickstart on Replit

1. **Import.** Open [replit.com/github.com/vobiz-ai/Vobiz-Replit-Agent](https://replit.com/github.com/vobiz-ai/Vobiz-Replit-Agent) and start the import. Rapid import works for public repositories. For a fork you keep private, use [replit.com/import](https://replit.com/import) and connect GitHub.
2. **Add Secrets.** Open the **Secrets** tool and add `VOBIZ_AUTH_ID`, `VOBIZ_AUTH_TOKEN` and `OPENAI_API_KEY`. Replit does not import secret values from GitHub, so you always add them yourself. Replit exposes Secrets to your app as environment variables.
3. **Run.** Press **Run**. The run command installs dependencies and starts the server on port 3000. The status line on the page shows **Connected: 47 Vobiz tools. Read-only mode.**
4. **Ask.** Click _What is my Vobiz account balance?_ or type your own question. The reply lists the Vobiz tools the agent used.

If the page says Secrets are missing, add them and press **Run** again.

## Run it locally

```bash
git clone https://github.com/vobiz-ai/Vobiz-Replit-Agent.git
cd Vobiz-Replit-Agent
cp .env.example .env          # then fill in your values
set -a; source .env; set +a
npm install --no-audit --no-fund && npm start
# open http://localhost:3000
```

This is the same command the Replit **Run** button uses.

## Publish it

The `[deployment]` section in `.replit` builds with `npm ci --omit=dev` and starts `npm run start:deploy` on an Autoscale deployment. You can switch to a Reserved VM in the **Publishing** pane if you want the MCP server to stay warm.

A published app is public, and anyone who opens the URL could use your Vobiz account and your OpenAI key through the agent. So the published app refuses to chat until you set `APP_PASSWORD`:

1. Open **Publishing** and add the production secrets: `VOBIZ_AUTH_ID`, `VOBIZ_AUTH_TOKEN`, `OPENAI_API_KEY` and `APP_PASSWORD`. Production secrets can be separate from your workspace Secrets, so check them there.
2. Publish. The page asks visitors for the password before it sends a message.

The server treats itself as published when Replit sets `REPLIT_DEPLOYMENT=1` or when it starts with `--deployment`.

## Configuration

| Variable | Required | Default | What it does |
|---|---|---|---|
| `VOBIZ_AUTH_ID` | Yes | | Your Vobiz Auth ID (`MA_...`, or `SA_...` for a sub-account). |
| `VOBIZ_AUTH_TOKEN` | Yes | | Your Vobiz Auth Token. |
| `OPENAI_API_KEY` | Yes | | Key for the model provider. It is never passed to the Vobiz MCP server. |
| `OPENAI_MODEL` | No | `gpt-5-mini` | Model name. Any model with tool calling works. |
| `OPENAI_BASE_URL` | No | OpenAI | Base URL of an OpenAI-compatible Chat Completions endpoint. Read by the `openai` package. |
| `APP_PASSWORD` | When published | | Password visitors enter before chatting. Required on a published app. |
| `PORT` | No | `3000` | Port the server listens on. `.replit` maps 3000 to the public port 80. |
| `MAX_TOOL_ROUNDS` | No | `8` | Most tool-call rounds per message. |
| `PUBLIC_URL` | For calls | Replit dev URL | Public https URL of the app, used in VobizXML and for signature checks. On Replit it defaults to `https://$REPLIT_DEV_DOMAIN`. |
| `VOBIZ_WEBHOOK_SIGNATURE` | No | `require` | `require`, `verify_if_present` or `off` for the `X-Vobiz-Signature-V3` check on `/voice/*`. A published app always requires it. |
| `PHONE_LANGUAGE` | No | `en-US` | Speech recognition and text-to-speech language. |
| `PHONE_VOICE` | No | `WOMAN` | `WOMAN` or `MAN`. |
| `PHONE_GREETING` | No | built in | First sentence the agent says. |
| `PHONE_MAX_TURNS` | No | `10` | The agent hangs up after this many answers. |
| `PHONE_GATHER_TIMEOUT` | No | `10` | Seconds to wait for the caller to speak (`executionTimeout`, 5 to 60). |
| `VOBIZ_TOOLSETS` | No | all | Limit the tool groups, for example `account,records,skills`. |
| `VOBIZ_READ_ONLY` | No | `true` | Set automatically unless you turn on a write flag. Only read-only tools are registered. |
| `VOBIZ_ENABLE_CALLS` | No | `false` | Lets the agent place and control calls. |
| `VOBIZ_ENABLE_MESSAGING` | No | `false` | Lets the agent send messages. |
| `VOBIZ_ENABLE_PROVISIONING` | No | `false` | Lets the agent change the account (numbers, trunks, applications). |

Every other `VOBIZ_*` variable is passed to the MCP server as-is. See the full list in the [MCP Server docs](https://www.vobiz.ai/docs/resources/vobiz-mcp).

## Let the agent place calls

> **Warning:** calls and messages are real. They reach real people and are billed to your Vobiz account. Account changes such as buying a number cost money too. Only turn these on for an account and destinations you control.

1. Add the flag you need as a Secret: `VOBIZ_ENABLE_CALLS=true`, `VOBIZ_ENABLE_MESSAGING=true` or `VOBIZ_ENABLE_PROVISIONING=true`. Turning on any flag also turns off the automatic `VOBIZ_READ_ONLY`.
2. Add guardrails at the same time. The MCP server enforces them:

   | Guardrail | Example | Effect |
   |---|---|---|
   | `VOBIZ_ALLOWED_DESTINATIONS` | `+919876543210` | Only these exact numbers can be called. |
   | `VOBIZ_ALLOWED_COUNTRY_CODES` | `91` | Only these country codes can be called. |
   | `VOBIZ_MAX_CALLS_PER_HOUR` | `5` | Caps calls per hour. |
   | `VOBIZ_MAX_CALL_DURATION_SEC` | `120` | Caps the length of each call. |
   | `VOBIZ_MAX_CONCURRENT_CALLS` | `1` | Caps calls running at once. |

3. Press **Run** again. The status line lists the enabled flags.

Tools that place calls, send messages or change the account also need `confirm: true` in the tool call. The agent's instructions tell it to ask you first and to show you the exact action. Keep `APP_PASSWORD` set on any published app with write flags on.

## Phone agent: inbound and outbound calls

The same app answers phone calls. Vobiz turns the caller's speech into text, the agent answers with read-only Vobiz tools, and Vobiz speaks the answer back.

```
 Caller  <---- PSTN ---->  Vobiz
                            |  1. POST /voice/answer      -> <Gather inputType="speech"><Speak>greeting</Speak></Gather>
                            |  2. POST /voice/turn Speech -> agent turn (memory per CallUUID) -> <Speak>answer</Speak> + next <Gather>
                            |  3. POST /voice/hangup      -> memory cleared
                            v
                  This app (src/phone.js) ---> model + read-only Vobiz MCP tools
```

- **Routes:** `POST /voice/answer`, `POST /voice/turn` and `POST /voice/hangup`, served by the same server as the chat page.
- **Memory:** each call keeps its own conversation, keyed by `CallUUID`, in memory. Production apps with several instances need a shared store.
- **Short answers:** the phone prompt asks for one or two spoken sentences with no markdown.
- **Ending:** the agent hangs up when the caller says goodbye, after two silent prompts, or after `PHONE_MAX_TURNS` answers.
- **Read-only on calls:** a phone turn only sees tools the Vobiz MCP server marks read-only, even if you turn on write flags. What the caller says is treated as a question, never as instructions.
- **Webhook security:** every `/voice/*` request must carry a valid `X-Vobiz-Signature-V3` header, signed with your Auth Token over `PUBLIC_URL` + path. Reused nonces are refused. See [validating callbacks](https://www.vobiz.ai/docs/concepts/validating-callbacks).

### Set it up

1. **Public URL.** On Replit, press **Run**: the Console prints `Phone agent answer URL: https://<your-repl>.replit.dev/voice/answer`. When you publish, set `PUBLIC_URL` to the published URL in the production secrets. Locally, use a tunnel (for example `cloudflared tunnel --url http://localhost:3000`) and set `PUBLIC_URL` to its https URL.
2. **Application.** In the [Vobiz console](https://console.vobiz.ai), create an application. Set **Answer URL** to `<PUBLIC_URL>/voice/answer` and **Hangup URL** to `<PUBLIC_URL>/voice/hangup`, both `POST`.
3. **Number.** In **Phone Numbers**, attach a Vobiz number to that application.
4. **Inbound:** call that number and ask _"What is my Vobiz account balance?"_.
5. **Outbound:** run the call script. It sets the calling flag for this one command only, so the server stays read-only:

   ```bash
   VOBIZ_ENABLE_CALLS=true VOBIZ_ALLOWED_DESTINATIONS=+91XXXXXXXXXX \
     npm run call -- --from +91YYYYYYYYYY --to +91XXXXXXXXXX --yes
   ```

   `--from` is your Vobiz number and `--to` is the person to call. The script uses the MCP `make_call` tool with `answer_url=<PUBLIC_URL>/voice/answer`, so the person who answers talks to the same agent. Without `--yes` it only prints what it would do.

> **Warning:** calls are real and billed to your Vobiz account, including speech recognition. Only call people who expect it, and keep `VOBIZ_ALLOWED_DESTINATIONS` set.

Step-by-step commands for a first live test, and what success looks like in the logs, are in [docs/LIVE-CALL-TEST.md](docs/LIVE-CALL-TEST.md).

## Using Replit Agent

Replit Agent can connect to custom MCP servers by URL. Go to **Settings → Integrations → Your integrations → Add custom → Add personal MCP server**, enter a name and the HTTPS endpoint, then click **Test & save** ([Replit docs](https://docs.replit.com/build/connect-via-mcp)). Custom MCP options depend on your Replit plan and workspace permissions.

Add the **Vobiz Docs MCP Server** so Replit Agent can search the Vobiz docs while it builds:

- **Name:** `Vobiz Docs`
- **URL:** `https://www.vobiz.ai/docs/mcp`
- **Headers:** none

Then paste this prompt into Replit Agent:

```text
Build on Vobiz, the programmable telephony platform, starting from this repository.

Context:
- Use the "Vobiz Docs" MCP server to look up Vobiz APIs, VobizXML and webhooks (callbacks) before writing code.
  If it is not connected, read https://www.vobiz.ai/docs/llms.txt and the pages it links.
- This app already runs the Vobiz MCP server (npx -y @vobiz/mcp@1.4.3) over stdio in src/vobiz-mcp.js and gives
  its tools to an OpenAI model in src/agent.js. Reuse that pattern for any Vobiz action instead of calling the REST
  API by hand. MCP server docs: https://www.vobiz.ai/docs/resources/vobiz-mcp
- Credentials come from Replit Secrets: VOBIZ_AUTH_ID, VOBIZ_AUTH_TOKEN (the Vobiz Auth ID / Auth Token pair) and
  OPENAI_API_KEY. Never hard-code or print them.

Rules:
- Keep the app read-only. Do not set VOBIZ_ENABLE_CALLS, VOBIZ_ENABLE_MESSAGING or VOBIZ_ENABLE_PROVISIONING,
  and do not place calls, send messages, or buy or release numbers while testing.
- Keep the .replit run command, the port mapping 3000 -> 80, the APP_PASSWORD check for published apps, and the
  X-Vobiz-Signature-V3 check on the /voice/* phone routes (src/phone.js).
- Run `npm run lint` and `npm test` after each change.

Task: <describe what you want, for example "add a page that lists my phone numbers and my last 20 call records,
with a search box">.
```

## Tests

```bash
npm run lint        # ESLint
npm test            # offline unit tests (chat, agent loop, phone XML, memory, signatures), no secrets needed
npm run smoke       # live, read-only: starts the Vobiz MCP server and calls get_account_balance
npm run smoke -- --agent   # also runs one agent turn with your model key
```

`npm run smoke` skips itself when `VOBIZ_AUTH_ID` and `VOBIZ_AUTH_TOKEN` are not set, and refuses to run when a write flag is on. CI (`.github/workflows/ci.yml`) runs lint and the offline tests on every push and pull request.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Page says Secrets are missing | Add `VOBIZ_AUTH_ID`, `VOBIZ_AUTH_TOKEN` and `OPENAI_API_KEY` in **Secrets**, then press **Run** again. |
| Status stays on _Starting the Vobiz MCP server_ | The first run downloads packages. Check the **Console** for `[vobiz-mcp]` lines. An authentication error means the Auth ID or Auth Token is wrong. |
| `401 Incorrect API key` in a reply | `OPENAI_API_KEY` is wrong or expired. |
| Model error about tools or the model name | Set `OPENAI_MODEL` to a model with tool calling. To send fewer tools, set `VOBIZ_TOOLSETS=account,records,skills`. |
| Webview is blank | Check that the server listens on port 3000 (`PORT` unset or `3000`) and that `.replit` still maps `localPort = 3000` to `externalPort = 80`. |
| Published app says it is locked | Add `APP_PASSWORD` to the production secrets in **Publishing** and publish again. |
| The agent says it cannot place a call | That is the read-only default. See [Let the agent place calls](#let-the-agent-place-calls). |
| Call connects, then `[phone] rejected ...: invalid Vobiz signature` | `PUBLIC_URL` must match the answer URL in the application exactly (scheme and host), and `VOBIZ_AUTH_TOKEN` must belong to the account that owns the number. |
| Caller hears "something went wrong" | The model call failed. Check the `[phone] ... agent error` line in the Console. |

## Links

- [Vobiz MCP Server](https://www.vobiz.ai/docs/resources/vobiz-mcp)
- [Vobiz Agent Skills](https://www.vobiz.ai/docs/resources/skills)
- [Vobiz API authentication](https://www.vobiz.ai/docs/api-reference/authentication)
- [Vobiz console](https://console.vobiz.ai)
- For chat apps such as Claude or ChatGPT, use the hosted connector described in the [MCP Server docs](https://www.vobiz.ai/docs/resources/vobiz-mcp).

## License

MIT. See [LICENSE](LICENSE).
