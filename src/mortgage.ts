import { z } from "zod";

export const mortgageInputShape = {
  homePrice: z.number().positive().describe("Purchase price of the home."),
  downPayment: z.number().min(0).describe("Cash down payment amount."),
  annualInterestRatePct: z
    .number()
    .min(0)
    .max(30)
    .describe("Annual fixed mortgage interest rate as a percentage."),
  loanTermYears: z
    .number()
    .int()
    .min(1)
    .max(50)
    .describe("Loan term in years."),
  propertyTaxAnnual: z.number().min(0).optional().default(0),
  homeownersInsuranceAnnual: z.number().min(0).optional().default(0),
  hoaMonthly: z.number().min(0).optional().default(0),
  pmiMonthly: z.number().min(0).optional().default(0),
  extraPaymentMonthly: z.number().min(0).optional().default(0)
};

export const mortgageInputSchema = z
  .object(mortgageInputShape)
  .refine((value) => value.downPayment < value.homePrice, {
    message: "downPayment must be less than homePrice.",
    path: ["downPayment"]
  });

export type MortgageInput = z.input<typeof mortgageInputSchema>;

export type AmortizationSummaryItem = {
  year: number;
  principalPaid: number;
  interestPaid: number;
  endingBalance: number;
};

export type MortgageResult = {
  calculatorType: "mortgage";
  loanAmount: number;
  principalAndInterestMonthly: number;
  taxMonthly: number;
  insuranceMonthly: number;
  hoaMonthly: number;
  pmiMonthly: number;
  extraPaymentMonthly: number;
  totalMonthlyPayment: number;
  totalInterest: number;
  totalCost: number;
  payoffMonths: number;
  payoffYears: number;
  amortizationSummary: AmortizationSummaryItem[];
  disclaimer: string;
};

const DISCLAIMER =
  "Educational estimate only. This is not financial, lending, tax, or legal advice.";

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function calculateMonthlyPrincipalAndInterest(
  principal: number,
  monthlyRate: number,
  paymentCount: number
): number {
  if (monthlyRate === 0) {
    return principal / paymentCount;
  }

  const growth = Math.pow(1 + monthlyRate, paymentCount);
  return (principal * monthlyRate * growth) / (growth - 1);
}

export function calculateMortgage(input: MortgageInput): MortgageResult {
  const parsed = mortgageInputSchema.parse(input);
  const loanAmount = parsed.homePrice - parsed.downPayment;
  const paymentCount = parsed.loanTermYears * 12;
  const monthlyRate = parsed.annualInterestRatePct / 100 / 12;
  const scheduledPrincipalAndInterest = calculateMonthlyPrincipalAndInterest(
    loanAmount,
    monthlyRate,
    paymentCount
  );

  const taxMonthly = parsed.propertyTaxAnnual / 12;
  const insuranceMonthly = parsed.homeownersInsuranceAnnual / 12;
  const totalMonthlyPayment =
    scheduledPrincipalAndInterest +
    taxMonthly +
    insuranceMonthly +
    parsed.hoaMonthly +
    parsed.pmiMonthly +
    parsed.extraPaymentMonthly;

  let balance = loanAmount;
  let totalInterest = 0;
  let payoffMonths = 0;
  const amortizationSummary: AmortizationSummaryItem[] = [];
  let yearPrincipal = 0;
  let yearInterest = 0;

  while (balance > 0.005 && payoffMonths < paymentCount) {
    payoffMonths += 1;

    const interestForMonth = balance * monthlyRate;
    const availableForPrincipal =
      scheduledPrincipalAndInterest + parsed.extraPaymentMonthly - interestForMonth;
    const principalForMonth = Math.min(balance, Math.max(availableForPrincipal, 0));

    balance -= principalForMonth;
    totalInterest += interestForMonth;
    yearPrincipal += principalForMonth;
    yearInterest += interestForMonth;

    if (payoffMonths % 12 === 0 || balance <= 0.005) {
      amortizationSummary.push({
        year: Math.ceil(payoffMonths / 12),
        principalPaid: roundCurrency(yearPrincipal),
        interestPaid: roundCurrency(yearInterest),
        endingBalance: roundCurrency(Math.max(balance, 0))
      });
      yearPrincipal = 0;
      yearInterest = 0;
    }
  }

  const totalRecurringNonLoanCosts =
    taxMonthly + insuranceMonthly + parsed.hoaMonthly + parsed.pmiMonthly;
  const totalCost =
    parsed.downPayment +
    (scheduledPrincipalAndInterest + parsed.extraPaymentMonthly) * payoffMonths +
    totalRecurringNonLoanCosts * paymentCount;

  return {
    calculatorType: "mortgage",
    loanAmount: roundCurrency(loanAmount),
    principalAndInterestMonthly: roundCurrency(scheduledPrincipalAndInterest),
    taxMonthly: roundCurrency(taxMonthly),
    insuranceMonthly: roundCurrency(insuranceMonthly),
    hoaMonthly: roundCurrency(parsed.hoaMonthly),
    pmiMonthly: roundCurrency(parsed.pmiMonthly),
    extraPaymentMonthly: roundCurrency(parsed.extraPaymentMonthly),
    totalMonthlyPayment: roundCurrency(totalMonthlyPayment),
    totalInterest: roundCurrency(totalInterest),
    totalCost: roundCurrency(totalCost),
    payoffMonths,
    payoffYears: roundCurrency(payoffMonths / 12),
    amortizationSummary,
    disclaimer: DISCLAIMER
  };
}
