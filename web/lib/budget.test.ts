import test from "node:test";
import assert from "node:assert/strict";
import { MAX_BUDGET_INR, isValidBudget } from "../../core/budget";
import { formatBudget, parseBudgetInput, validateBudget } from "./room-types";

test("isValidBudget accepts whole rupees from 0 to the cap only", () => {
  assert.equal(isValidBudget(0), true);
  assert.equal(isValidBudget(500), true);
  assert.equal(isValidBudget(MAX_BUDGET_INR), true);
  assert.equal(isValidBudget(-1), false);
  assert.equal(isValidBudget(25.5), false);
  assert.equal(isValidBudget(MAX_BUDGET_INR + 1), false);
  assert.equal(isValidBudget("500"), false);
  assert.equal(isValidBudget(Number.NaN), false);
});

test("validateBudget accepts blank or whole rupees and rejects anything else", () => {
  assert.equal(validateBudget(""), null);
  assert.equal(validateBudget("   "), null);
  assert.equal(validateBudget("0"), null);
  assert.equal(validateBudget(" 500 "), null);
  assert.equal(validateBudget(String(MAX_BUDGET_INR)), null);
  assert.match(validateBudget("25 USD") ?? "", /whole rupees/i);
  assert.match(validateBudget("₹500") ?? "", /whole rupees/i);
  assert.match(validateBudget("-5") ?? "", /whole rupees/i);
  assert.match(validateBudget("12.5") ?? "", /whole rupees/i);
  assert.match(validateBudget(String(MAX_BUDGET_INR + 1)) ?? "", /or less/i);
});

test("parseBudgetInput maps blank to unset and formats set amounts in INR", () => {
  assert.equal(parseBudgetInput(""), 0);
  assert.equal(parseBudgetInput("0"), 0);
  assert.equal(parseBudgetInput("500"), 500);
  assert.equal(parseBudgetInput("bad"), 0);
  assert.equal(parseBudgetInput(String(MAX_BUDGET_INR + 1)), 0);
  assert.equal(formatBudget(0), "");
  assert.equal(formatBudget(500), "₹500");
  assert.equal(formatBudget(125000), "₹1,25,000");
});
