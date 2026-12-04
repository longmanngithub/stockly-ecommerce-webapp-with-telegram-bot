import { describe, expect, it } from "vitest";
import {
  evaluatePasswordStrength,
  isStrongPassword,
} from "@/components/ui/PasswordStrengthField";

describe("Industry-standard password strength policy", () => {
  it("rejects short, simple, common, or personal-info passwords", () => {
    expect(isStrongPassword("short")).toBe(false);
    expect(isStrongPassword("alllowercase123!")).toBe(false);
    expect(isStrongPassword("ALLUPPERCASE123!")).toBe(false);
    expect(isStrongPassword("NoDigitsHere!!")).toBe(false);
    expect(isStrongPassword("NoSymbolHere123")).toBe(false);
    expect(isStrongPassword("MyPassword#2026")).toBe(false); // contains "password"
    expect(
      isStrongPassword("ElenaVance#2026!", {
        email: "elena@atelier.us",
        name: "Elena Vance",
      })
    ).toBe(false);
  });

  it("accepts compliant 12+ character multi-class passwords", () => {
    const result = evaluatePasswordStrength("K9#mP2!xQ7vL", {
      email: "elena@atelier.us",
      name: "Elena Vance",
    });
    expect(result.isValid).toBe(true);
    expect(isStrongPassword("K9#mP2!xQ7vL", { email: "elena@atelier.us" })).toBe(true);
  });
});
