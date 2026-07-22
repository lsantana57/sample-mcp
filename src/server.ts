import express from "express";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { calculateAutoLoan, autoLoanInputShape, type AutoLoanInput } from "./auto-loan.js";
import { calculateMortgage, mortgageInputShape, type MortgageInput } from "./mortgage.js";

const widgetHtml = readFileSync(join(process.cwd(), "public", "widget.html"), "utf8");
const widgetUri = "ui://widget/mortgage-calculator.html";
const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "127.0.0.1";

function createServer(): McpServer {
  const server = new McpServer({
    name: "Financial Calculators",
    version: "0.1.0"
  });

  server.registerResource(
    "mortgage-calculator-widget",
    widgetUri,
    {
      title: "Financial Calculators",
      description: "Interactive mortgage and auto loan payment calculators.",
      mimeType: "text/html;profile=mcp-app",
      _meta: {
        "openai/widgetDescription":
          "Shows interactive fixed-rate mortgage and auto loan estimates with payment breakdowns and amortization summaries.",
        "openai/widgetPrefersBorder": true,
        ui: {
          prefersBorder: true,
          csp: {
            connectDomains: [],
            resourceDomains: []
          }
        }
      }
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "text/html;profile=mcp-app",
          text: widgetHtml,
          _meta: {
            "openai/widgetDescription":
              "Shows interactive fixed-rate mortgage and auto loan estimates with payment breakdowns and amortization summaries.",
            "openai/widgetPrefersBorder": true,
            ui: {
              prefersBorder: true,
              csp: {
                connectDomains: [],
                resourceDomains: []
              }
            }
          }
        }
      ]
    })
  );

  server.registerTool(
    "calculate_mortgage",
    {
      title: "Calculate mortgage",
      description:
        "Use this when the user wants an educational fixed-rate mortgage payment estimate or amortization summary.",
      inputSchema: mortgageInputShape,
      outputSchema: {
        calculatorType: z.literal("mortgage"),
        loanAmount: z.number(),
        principalAndInterestMonthly: z.number(),
        taxMonthly: z.number(),
        insuranceMonthly: z.number(),
        hoaMonthly: z.number(),
        pmiMonthly: z.number(),
        extraPaymentMonthly: z.number(),
        totalMonthlyPayment: z.number(),
        totalInterest: z.number(),
        totalCost: z.number(),
        payoffMonths: z.number(),
        payoffYears: z.number(),
        amortizationSummary: z.array(
          z.object({
            year: z.number(),
            principalPaid: z.number(),
            interestPaid: z.number(),
            endingBalance: z.number()
          })
        ),
        disclaimer: z.string()
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      _meta: {
        ui: { resourceUri: widgetUri },
        "openai/outputTemplate": widgetUri,
        "openai/toolInvocation/invoking": "Calculating mortgage",
        "openai/toolInvocation/invoked": "Mortgage calculated"
      }
    },
    async (input: MortgageInput) => {
      const result = calculateMortgage(input);

      return {
        structuredContent: result,
        content: [
          {
            type: "text",
            text:
              `Estimated monthly payment: $${result.totalMonthlyPayment.toLocaleString()} ` +
              `(principal and interest: $${result.principalAndInterestMonthly.toLocaleString()}). ` +
              result.disclaimer
          }
        ],
        _meta: {
          input,
          generatedAt: new Date().toISOString()
        }
      };
    }
  );

  server.registerTool(
    "calculate_auto_loan",
    {
      title: "Calculate auto loan",
      description:
        "Use this when the user wants an educational fixed-rate auto loan payment estimate or payoff summary.",
      inputSchema: autoLoanInputShape,
      outputSchema: {
        calculatorType: z.literal("autoLoan"),
        amountFinanced: z.number(),
        salesTax: z.number(),
        loanPrincipal: z.number(),
        baseMonthlyPayment: z.number(),
        extraPaymentMonthly: z.number(),
        totalMonthlyPayment: z.number(),
        totalInterest: z.number(),
        totalCost: z.number(),
        payoffMonths: z.number(),
        payoffYears: z.number(),
        amortizationSummary: z.array(
          z.object({
            month: z.number(),
            principalPaid: z.number(),
            interestPaid: z.number(),
            endingBalance: z.number()
          })
        ),
        disclaimer: z.string()
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      _meta: {
        ui: { resourceUri: widgetUri },
        "openai/outputTemplate": widgetUri,
        "openai/toolInvocation/invoking": "Calculating auto loan",
        "openai/toolInvocation/invoked": "Auto loan calculated"
      }
    },
    async (input: AutoLoanInput) => {
      const result = calculateAutoLoan(input);

      return {
        structuredContent: result,
        content: [
          {
            type: "text",
            text:
              `Estimated auto loan payment: $${result.totalMonthlyPayment.toLocaleString()} ` +
              `for ${result.payoffMonths} months. ${result.disclaimer}`
          }
        ],
        _meta: {
          input,
          generatedAt: new Date().toISOString()
        }
      };
    }
  );

  return server;
}

const app = express();
app.use(express.json({ limit: "1mb" }));
app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "financial-calculators-chatgpt-app" });
});

const transports: Record<string, StreamableHTTPServerTransport> = {};

app.post("/mcp", async (req, res) => {
  try {
    const sessionId = req.headers["mcp-session-id"];
    let transport: StreamableHTTPServerTransport | undefined;

    if (typeof sessionId === "string" && transports[sessionId]) {
      transport = transports[sessionId];
    } else if (!sessionId && isInitializeRequest(req.body)) {
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (newSessionId) => {
          if (transport) {
            transports[newSessionId] = transport;
          }
        }
      });

      transport.onclose = () => {
        if (transport?.sessionId) {
          delete transports[transport.sessionId];
        }
      };

      const server = createServer();
      await server.connect(transport);
    } else {
      res.status(400).json({
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: "Bad Request: missing or invalid MCP session."
        },
        id: null
      });
      return;
    }

    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error("MCP request failed", error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal server error."
        },
        id: null
      });
    }
  }
});

async function handleSessionRequest(
  req: express.Request,
  res: express.Response
): Promise<void> {
  const sessionId = req.headers["mcp-session-id"];
  if (typeof sessionId !== "string" || !transports[sessionId]) {
    res.status(400).send("Invalid or missing MCP session ID.");
    return;
  }

  await transports[sessionId].handleRequest(req, res);
}

app.get("/mcp", handleSessionRequest);
app.delete("/mcp", handleSessionRequest);

app.listen(port, host, () => {
  console.log(`Financial Calculators MCP server listening at http://${host}:${port}/mcp`);
});
