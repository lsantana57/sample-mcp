import { describe, expect, it } from "vitest";
import { calculateAutoLoan } from "../src/auto-loan.js";

describe("calculateAutoLoan", () => {
  it("calculates an auto loan with tax, fees, and trade-in value", () => {
    const result = calculateAutoLoan({
      vehiclePrice: 42000,
      downPayment: 5000,
      tradeInValue: 3000,
      annualInterestRatePct: 7.25,
      loanTermMonths: 60,
      salesTaxPct: 6.25,
      fees: 900
    });

    expect(result.calculatorType).toBe("autoLoan");
    expect(result.salesTax).toBe(2625);
    expect(result.amountFinanced).toBe(37525);
    expect(result.totalMonthlyPayment).toBeCloseTo(747.47, 2);
    expect(result.payoffMonths).toBe(60);
    expect(result.amortizationSummary.length).toBeGreaterThan(12);
    expect(result.disclaimer).toContain("Educational estimate");
  });

  it("shortens payoff when an extra monthly payment is supplied", () => {
    const baseline = calculateAutoLoan({
      vehiclePrice: 35000,
      downPayment: 3500,
      annualInterestRatePct: 8,
      loanTermMonths: 72
    });
    const accelerated = calculateAutoLoan({
      vehiclePrice: 35000,
      downPayment: 3500,
      annualInterestRatePct: 8,
      loanTermMonths: 72,
      extraPaymentMonthly: 150
    });

    expect(accelerated.payoffMonths).toBeLessThan(baseline.payoffMonths);
    expect(accelerated.totalInterest).toBeLessThan(baseline.totalInterest);
  });
});
