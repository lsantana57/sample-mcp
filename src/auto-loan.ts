import { z } from "zod";

export const autoLoanInputShape = {
  vehiclePrice: z.number().positive().describe("Purchase price of the vehicle."),
  downPayment: z.number().min(0).optional().default(0),
  tradeInValue: z.number().min(0).optional().default(0),
  annualInterestRatePct: z
    .number()
    .min(0)
    .max(40)
    .describe("Annual fixed auto loan interest rate as a percentage."),
  loanTermMonths: z
    .number()
    .int()
    .min(12)
    .max(120)
    .describe("Auto loan term in months."),
  salesTaxPct: z.number().min(0).max(25).optional().default(0),
  fees: z.number().min(0).optional().default(0),
  extraPaymentMonthly: z.number().min(0).optional().default(0)
};

export const autoLoanInputSchema = z
  .object(autoLoanInputShape)
  .refine((value) => value.downPayment + value.tradeInValue < value.vehiclePrice + value.fees, {
    message: "downPayment plus tradeInValue must be less than vehiclePrice plus fees.",
    path: ["downPayment"]
  });

export type AutoLoanInput = z.input<typeof autoLoanInputSchema>;

export type AutoLoanAmortizationItem = {
  month: number;
  principalPaid: number;
  interestPaid: number;
  endingBalance: number;
};

export type AutoLoanResult = {
  calculatorType: "autoLoan";
  amountFinanced: number;
  salesTax: number;
  loanPrincipal: number;
  baseMonthlyPayment: number;
  extraPaymentMonthly: number;
  totalMonthlyPayment: number;
  totalInterest: number;
  totalCost: number;
  payoffMonths: number;
  payoffYears: number;
  amortizationSummary: AutoLoanAmortizationItem[];
  disclaimer: string;
};

const DISCLAIMER =
  "Educational estimate only. This is not financial, lending, tax, or legal advice.";

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function calculateMonthlyPayment(principal: number, monthlyRate: number, paymentCount: number): number {
  if (monthlyRate === 0) {
    return principal / paymentCount;
  }

  const growth = Math.pow(1 + monthlyRate, paymentCount);
  return (principal * monthlyRate * growth) / (growth - 1);
}

export function calculateAutoLoan(input: AutoLoanInput): AutoLoanResult {
  const parsed = autoLoanInputSchema.parse(input);
  const salesTax = parsed.vehiclePrice * (parsed.salesTaxPct / 100);
  const loanPrincipal =
    parsed.vehiclePrice + salesTax + parsed.fees - parsed.downPayment - parsed.tradeInValue;
  const monthlyRate = parsed.annualInterestRatePct / 100 / 12;
  const baseMonthlyPayment = calculateMonthlyPayment(
    loanPrincipal,
    monthlyRate,
    parsed.loanTermMonths
  );

  let balance = loanPrincipal;
  let totalInterest = 0;
  let payoffMonths = 0;
  const amortizationSummary: AutoLoanAmortizationItem[] = [];

  while (balance > 0.005 && payoffMonths < parsed.loanTermMonths) {
    payoffMonths += 1;
    const interestForMonth = balance * monthlyRate;
    const principalForMonth = Math.min(
      balance,
      Math.max(baseMonthlyPayment + parsed.extraPaymentMonthly - interestForMonth, 0)
    );

    balance -= principalForMonth;
    totalInterest += interestForMonth;

    if (payoffMonths <= 12 || payoffMonths % 12 === 0 || balance <= 0.005) {
      amortizationSummary.push({
        month: payoffMonths,
        principalPaid: roundCurrency(principalForMonth),
        interestPaid: roundCurrency(interestForMonth),
        endingBalance: roundCurrency(Math.max(balance, 0))
      });
    }
  }

  return {
    calculatorType: "autoLoan",
    amountFinanced: roundCurrency(loanPrincipal),
    salesTax: roundCurrency(salesTax),
    loanPrincipal: roundCurrency(loanPrincipal),
    baseMonthlyPayment: roundCurrency(baseMonthlyPayment),
    extraPaymentMonthly: roundCurrency(parsed.extraPaymentMonthly),
    totalMonthlyPayment: roundCurrency(baseMonthlyPayment + parsed.extraPaymentMonthly),
    totalInterest: roundCurrency(totalInterest),
    totalCost: roundCurrency(
      parsed.downPayment +
        parsed.tradeInValue +
        (baseMonthlyPayment + parsed.extraPaymentMonthly) * payoffMonths
    ),
    payoffMonths,
    payoffYears: roundCurrency(payoffMonths / 12),
    amortizationSummary,
    disclaimer: DISCLAIMER
  };
}
