import { describe, expect, it } from "vitest";
import { calculateMortgage } from "../src/mortgage.js";

describe("calculateMortgage", () => {
  it("calculates a fixed-rate mortgage with escrow-like monthly costs", () => {
    const result = calculateMortgage({
      homePrice: 400000,
      downPayment: 80000,
      annualInterestRatePct: 6.5,
      loanTermYears: 30,
      propertyTaxAnnual: 6000,
      homeownersInsuranceAnnual: 1800,
      hoaMonthly: 100,
      pmiMonthly: 0,
      extraPaymentMonthly: 0
    });

    expect(result.calculatorType).toBe("mortgage");
    expect(result.loanAmount).toBe(320000);
    expect(result.principalAndInterestMonthly).toBeCloseTo(2022.62, 2);
    expect(result.totalMonthlyPayment).toBeCloseTo(2772.62, 2);
    expect(result.payoffMonths).toBe(360);
    expect(result.amortizationSummary).toHaveLength(30);
    expect(result.disclaimer).toContain("Educational estimate");
  });

  it("shortens payoff when extra monthly principal is supplied", () => {
    const baseline = calculateMortgage({
      homePrice: 450000,
      downPayment: 90000,
      annualInterestRatePct: 6.5,
      loanTermYears: 30
    });
    const accelerated = calculateMortgage({
      homePrice: 450000,
      downPayment: 90000,
      annualInterestRatePct: 6.5,
      loanTermYears: 30,
      extraPaymentMonthly: 300
    });

    expect(accelerated.payoffMonths).toBeLessThan(baseline.payoffMonths);
    expect(accelerated.totalInterest).toBeLessThan(baseline.totalInterest);
  });
});
