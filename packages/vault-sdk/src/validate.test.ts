import { describe, expect, it } from "vitest";
import { VaultSdkError } from "./errors";
import { assertAmountPrecision } from "./validate";

describe("assertAmountPrecision", () => {
  it.each([0, -1])("rejects non-positive deposit amount %s with a validation error", (amount) => {
    expect(() => assertAmountPrecision(amount, "amount")).toThrowError(
      expect.objectContaining({ kind: "validation", message: expect.stringContaining("amount") }),
    );
    try {
      assertAmountPrecision(amount, "amount");
    } catch (error) {
      expect(error).toBeInstanceOf(VaultSdkError);
    }
  });

  it("accepts a positive amount within supported precision", () => {
    expect(assertAmountPrecision(1.25, "amount")).toBe(1.25);
  });

  it("keeps the existing non-numeric input validation", () => {
    expect(() => assertAmountPrecision(Number.NaN, "amount")).toThrow(/amount must be a finite number/);
  });

  it("rejects a withdrawal amount greater than the supplied balance", () => {
    expect(() => assertAmountPrecision(10, "amount", 5)).toThrowError(
      expect.objectContaining({ kind: "validation", message: expect.stringContaining("balance") }),
    );
    try {
      assertAmountPrecision(10, "amount", 5);
    } catch (error) {
      expect(error).toBeInstanceOf(VaultSdkError);
    }
  });

  it("accepts a withdrawal amount equal to the supplied balance", () => {
    expect(assertAmountPrecision(5, "amount", 5)).toBe(5);
  });

  it("skips the balance check when balance is undefined", () => {
    expect(assertAmountPrecision(10, "amount", undefined)).toBe(10);
  });
});
