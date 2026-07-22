# Technical Documentation

This project is a greenfield ChatGPT app/plugin starter for educational financial calculators. It exposes a local MCP server with two deterministic read-only tools and a shared vanilla HTML widget that renders inside ChatGPT.

The app currently supports:

- `calculate_mortgage`
- `calculate_auto_loan`

It does not require an OpenAI API key, database, auth provider, or external financial API.

## Architecture

```mermaid
flowchart LR
  User["User in ChatGPT"] --> ChatGPT["ChatGPT"]
  ChatGPT --> Tunnel["HTTPS tunnel"]
  Tunnel --> Express["Express server"]
  Express --> MCP["MCP server"]
  MCP --> MortgageTool["calculate_mortgage"]
  MCP --> AutoTool["calculate_auto_loan"]
  MortgageTool --> MortgageMath["src/mortgage.ts"]
  AutoTool --> AutoMath["src/auto-loan.ts"]
  MCP --> WidgetResource["Widget resource"]
  WidgetResource --> Widget["public/widget.html"]
  Widget --> ChatGPT
```

Runtime responsibilities:

- `src/server.ts` owns HTTP transport, MCP session routing, resource registration, and tool registration.
- `src/mortgage.ts` owns mortgage validation, amortized payment calculation, and result shaping.
- `src/auto-loan.ts` owns auto loan validation, amortized payment calculation, and result shaping.
- `public/widget.html` owns the embedded UI, tabs, sliders, local preview math, and hydration from ChatGPT tool output.
- `test/*.test.ts` provides focused coverage for core math behavior.

## Request Lifecycle

```mermaid
sequenceDiagram
  participant C as ChatGPT
  participant H as Express MCP endpoint
  participant M as MCP Server
  participant T as Calculator Tool
  participant W as Widget

  C->>H: initialize
  H->>M: create session transport
  M-->>C: capabilities: resources, tools
  C->>H: tools/list
  H->>M: list registered tools
  M-->>C: calculate_mortgage, calculate_auto_loan
  C->>H: tools/call with loan inputs
  H->>T: validate + calculate
  T-->>M: structuredContent + content + _meta
  M-->>C: tool result
  C->>H: resources/read widget URI
  H->>M: load widget HTML
  M-->>C: HTML widget resource
  C->>W: hydrate with tool input and output
  W-->>C: interactive calculator UI
```

ChatGPT sees `content` and `structuredContent`. The widget receives the same structured output plus `_meta` values such as the original input and generation timestamp.

## MCP Server Design

The server uses `StreamableHTTPServerTransport` and keeps transports in memory by `mcp-session-id`.

Important details:

- `POST /mcp` handles `initialize`, `tools/list`, `tools/call`, and other JSON-RPC requests.
- `GET /mcp` and `DELETE /mcp` are routed to an existing session.
- `GET /health` returns a small JSON health payload for local smoke tests.
- The server listens on `127.0.0.1` by default to keep local development scoped to loopback.
- `PORT` and `HOST` can be overridden with environment variables.

Tool annotations are intentionally conservative:

- `readOnlyHint: true`
- `destructiveHint: false`
- `idempotentHint: true`
- `openWorldHint: false`

These calculators do not read or mutate external state, so repeated calls with the same input should return the same result aside from `_meta.generatedAt`.

## Tool Contracts

### `calculate_mortgage`

Required inputs:

- `homePrice`
- `downPayment`
- `annualInterestRatePct`
- `loanTermYears`

Optional inputs with defaults:

- `propertyTaxAnnual`
- `homeownersInsuranceAnnual`
- `hoaMonthly`
- `pmiMonthly`
- `extraPaymentMonthly`

Output highlights:

- `calculatorType: "mortgage"`
- `loanAmount`
- `principalAndInterestMonthly`
- `totalMonthlyPayment`
- `totalInterest`
- `totalCost`
- `payoffMonths`
- `payoffYears`
- `amortizationSummary`
- `disclaimer`

Validation rule:

- `downPayment` must be less than `homePrice`.

### `calculate_auto_loan`

Required inputs:

- `vehiclePrice`
- `annualInterestRatePct`
- `loanTermMonths`

Optional inputs with defaults:

- `downPayment`
- `tradeInValue`
- `salesTaxPct`
- `fees`
- `extraPaymentMonthly`

Output highlights:

- `calculatorType: "autoLoan"`
- `amountFinanced`
- `salesTax`
- `baseMonthlyPayment`
- `totalMonthlyPayment`
- `totalInterest`
- `totalCost`
- `payoffMonths`
- `payoffYears`
- `amortizationSummary`
- `disclaimer`

Validation rule:

- `downPayment + tradeInValue` must be less than `vehiclePrice + fees`.

## Data Flow

```mermaid
flowchart TD
  Input["Tool input"] --> Zod["Zod validation + defaults"]
  Zod --> Principal["Calculate principal / financed amount"]
  Principal --> Payment["Monthly amortized payment formula"]
  Payment --> Loop["Amortization loop"]
  Loop --> Result["Rounded structured result"]
  Result --> Content["Short model-facing text"]
  Result --> WidgetData["Widget hydration data"]
```

Both calculator modules use the standard fixed-rate loan payment formula:

```text
payment = principal * monthlyRate * (1 + monthlyRate)^n / ((1 + monthlyRate)^n - 1)
```

When `monthlyRate` is zero, payment falls back to:

```text
payment = principal / n
```

Currency values are rounded to cents at the output boundary. The amortization loops keep unrounded balances internally and round values only when writing result rows.

## Widget Design

`public/widget.html` is intentionally vanilla HTML/CSS/JS:

- No frontend build step.
- No external CDN or image dependencies.
- No network calls from the widget.
- CSP metadata declares empty `connectDomains` and `resourceDomains`.

The widget supports two modes:

- `mortgage`
- `autoLoan`

Initial mode detection:

- If `window.openai.toolOutput.calculatorType` is `autoLoan`, open the Auto Loan tab.
- If `window.openai.toolInput` contains `vehiclePrice` or `loanTermMonths`, open the Auto Loan tab.
- Otherwise default to Mortgage.

Hydration behavior:

- In ChatGPT, the widget renders from `window.openai.toolInput` and `window.openai.toolOutput`.
- Outside ChatGPT, it uses local defaults and browser-side calculator functions so the UI remains usable.
- The browser-side functions mirror the server math for interactive slider updates, but the MCP tools remain the source of truth for ChatGPT results.

The widget listens for:

```js
window.addEventListener("openai:set_globals", renderFromHost);
```

This lets it rerender when ChatGPT updates `window.openai` globals.

## Public Interfaces

```mermaid
classDiagram
  class MortgageInput {
    homePrice
    downPayment
    annualInterestRatePct
    loanTermYears
    propertyTaxAnnual
    homeownersInsuranceAnnual
    hoaMonthly
    pmiMonthly
    extraPaymentMonthly
  }

  class MortgageResult {
    calculatorType_mortgage
    loanAmount
    principalAndInterestMonthly
    totalMonthlyPayment
    totalInterest
    totalCost
    payoffMonths
    amortizationSummary
  }

  class AutoLoanInput {
    vehiclePrice
    downPayment
    tradeInValue
    annualInterestRatePct
    loanTermMonths
    salesTaxPct
    fees
    extraPaymentMonthly
  }

  class AutoLoanResult {
    calculatorType_autoLoan
    amountFinanced
    baseMonthlyPayment
    totalMonthlyPayment
    totalInterest
    totalCost
    payoffMonths
    amortizationSummary
  }

  MortgageInput --> MortgageResult
  AutoLoanInput --> AutoLoanResult
```

The `calculatorType` discriminator is important because both tools share the same widget resource. New calculators should add their own discriminator value.

## Local Development

Install dependencies:

```bash
npm install
```

Run the dev server:

```bash
npm run dev
```

Build and run compiled output:

```bash
npm run build
npm start
```

Run MCP Inspector:

```bash
npm run inspector
```

Expected local URLs:

```text
http://127.0.0.1:8787/health
http://127.0.0.1:8787/mcp
```

To test in ChatGPT, expose the local server with an HTTPS tunnel and register the tunneled URL ending in `/mcp` in ChatGPT Developer Mode.

## Validation

Run the full local validation set before changing tool contracts or widget hydration:

```bash
npm run typecheck
npm test
npm run build
```

Useful MCP smoke checks:

1. Start the server with `npm start`.
2. Send an MCP `initialize` request to `/mcp`.
3. Confirm `tools/list` includes both tools.
4. Call each tool with a known fixture.
5. Confirm the returned `structuredContent.calculatorType` matches the tool.

The existing tests cover:

- Mortgage monthly payment and payoff behavior.
- Mortgage extra principal acceleration.
- Auto loan tax, fees, trade-in, and payment behavior.
- Auto loan extra principal acceleration.

## Adding Another Calculator

Use this pattern:

1. Create `src/<calculator>.ts`.
2. Export:
   - `<calculator>InputShape`
   - `<calculator>InputSchema`
   - `<calculator>Input`
   - `<calculator>Result`
   - `calculate<Calculator>()`
3. Add a read-only `server.registerTool()` entry in `src/server.ts`.
4. Include a unique `calculatorType` literal in the result schema.
5. Update `public/widget.html` with a new tab, field config, local calculation mirror, and renderer.
6. Add focused tests under `test/`.
7. Update `README.md` and this file if the public app surface changes.

Prefer one MCP tool per user intent. Avoid creating a single generic calculator tool unless the input shape and output semantics are truly shared.

## Design Notes

- The app is deterministic and educational by design.
- Financial disclaimers are included in every result.
- Tool descriptions begin with "Use this when..." so ChatGPT can choose tools more reliably.
- The UI uses sliders for quick exploration and dense result cards for payment scanning.
- The widget URI currently remains `ui://widget/mortgage-calculator.html` for compatibility with the original app metadata, even though the widget now supports multiple financial calculators.
- No production persistence or observability exists yet.

## Production Considerations

Before public submission or real-user deployment:

- Host the MCP server behind stable public HTTPS.
- Add structured logging for tool calls and errors.
- Add monitoring for latency, error rate, CPU, memory, and uptime.
- Review all calculator formulas and disclosures with appropriate domain experts.
- Add locale/currency support if serving non-US users.
- Revisit CSP metadata if the widget starts loading external resources.
- Add submission-ready app metadata, screenshots, support contact, privacy policy, and review prompts.
- Re-run security audits and update the MCP SDK when transitive advisories are fixed upstream.
