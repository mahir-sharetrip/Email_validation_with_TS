import { describe, it, expect } from "@jest/globals";
import { getDomain, isEmailAllowed } from "../src/domain_check.js";

// The starting allowlist from requirment.txt, already normalised
// (trimmed + lower case) the way email_validation.ts loads it.
const ALLOW_LIST: readonly string[] = Object.freeze([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "ymail.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "protonmail.com",
  "proton.me",
  "zoho.com",
  "*.edu.bd",
  "*.ac.bd",
  "*.edu",
  "*.gov.bd",
]);

const EXACT_DOMAINS = ALLOW_LIST.filter((rule) => !rule.startsWith("*."));

// Cyrillic "о" (U+043E) in place of the Latin "o".
const CYRILLIC_O = "\u043E";

// getDomain

describe("getDomain", () => {
  describe("non-string input", () => {
    it.each([
      ["undefined", undefined],
      ["null", null],
      ["a number", 123],
      ["a boolean", true],
      ["an object", { email: "user@gmail.com" }],
      ["an array", ["user@gmail.com"]],
    ])("returns null for %s", (_label, input) => {
      expect(getDomain(input)).toBeNull();
    });
  });

  describe("normal addresses", () => {
    it("returns the domain of a simple address", () => {
      expect(getDomain("user@gmail.com")).toBe("gmail.com");
    });

    it("lower-cases the domain", () => {
      expect(getDomain("user@GMAIL.COM")).toBe("gmail.com");
    });

    it("trims spaces around the address", () => {
      expect(getDomain("  Someone@GMAIL.com ")).toBe("gmail.com");
    });

    it("trims tabs and newlines around the address", () => {
      expect(getDomain("\t\nuser@gmail.com\r\n")).toBe("gmail.com");
    });

    it("returns multi-label domains", () => {
      expect(getDomain("student@cse.du.edu.bd")).toBe("cse.du.edu.bd");
      expect(getDomain("user@yahoo.co.uk")).toBe("yahoo.co.uk");
    });

    it("accepts digits and inner hyphens in labels", () => {
      expect(getDomain("user@123.com")).toBe("123.com");
      expect(getDomain("user@my-mail.com")).toBe("my-mail.com");
    });

    it("accepts punycode (ASCII) domains", () => {
      expect(getDomain("user@xn--80ak6aa92e.com")).toBe("xn--80ak6aa92e.com");
    });
  });

  describe("which @ separates the domain", () => {
    it("uses the last @ when the local part is quoted", () => {
      expect(getDomain('"john@work"@gmail.com')).toBe("gmail.com");
    });

    it("accepts a quoted local part with escaped characters", () => {
      expect(getDomain('"john\\"@\\"work"@gmail.com')).toBe("gmail.com");
    });

    it("rejects more than one @ when the local part is not quoted", () => {
      expect(getDomain("john@work@gmail.com")).toBeNull();
    });

    it("rejects an attacker hiding a blocked domain before an allowed one", () => {
      expect(getDomain("bot@mailinator.com@gmail.com")).toBeNull();
    });

    it("rejects a partly quoted local part", () => {
      expect(getDomain('"john@work@gmail.com')).toBeNull();
      expect(getDomain('john"@work"@gmail.com')).toBeNull();
    });
  });

  describe("malformed addresses", () => {
    it.each([
      ["an empty string", ""],
      ["only spaces", "   "],
      ["no @", "gmail.com"],
      ["an empty local part", "@gmail.com"],
      ["an empty domain", "user@"],
      ["only @", "@"],
      ["a single-label domain", "user@localhost"],
      ["a trailing dot", "user@gmail.com."],
      ["a leading dot", "user@.gmail.com"],
      ["two dots in a row", "user@gmail..com"],
      ["a space inside the domain", "user@gm ail.com"],
      ["a space before the dot", "user@gmail .com"],
      ["an underscore in the domain", "user@gm_ail.com"],
      ["a label starting with a hyphen", "user@-gmail.com"],
      ["a label ending with a hyphen", "user@gmail-.com"],
      ["a Cyrillic lookalike character", `user@gmail.c${CYRILLIC_O}m`],
      ["a full-width character", "user@gmail\uFF0Ecom"],
      ["a zero-width space", "user@gma\u200Bil.com"],
      ["an IP-literal domain", "user@[127.0.0.1]"],
    ])("returns null for %s", (_label, input) => {
      expect(getDomain(input)).toBeNull();
    });
  });

  describe("length limits", () => {
    it("accepts a label of 63 characters", () => {
      const label = "a".repeat(63);
      expect(getDomain(`user@${label}.com`)).toBe(`${label}.com`);
    });

    it("rejects a label of 64 characters", () => {
      expect(getDomain(`user@${"a".repeat(64)}.com`)).toBeNull();
    });

    it("accepts a domain of exactly 253 characters", () => {
      const domain = ["a", "b", "c"].map((c) => c.repeat(63)).join(".") + "." + "d".repeat(61);
      expect(domain).toHaveLength(253);
      expect(getDomain(`user@${domain}`)).toBe(domain);
    });

    it("rejects a domain longer than 253 characters", () => {
      const domain = ["a", "b", "c", "d"].map((c) => c.repeat(63)).join(".");
      expect(domain).toHaveLength(255);
      expect(getDomain(`user@${domain}`)).toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
// isEmailAllowed
// ---------------------------------------------------------------------------
describe("isEmailAllowed", () => {
  describe("normal addresses", () => {
    it("allows a plain gmail.com address", () => {
      expect(isEmailAllowed("user@gmail.com", ALLOW_LIST)).toBe(true);
    });

    it("allows upper case with spaces around it", () => {
      expect(isEmailAllowed("  Someone@GMAIL.com ", ALLOW_LIST)).toBe(true);
    });

    it("allows mixed case in the domain", () => {
      expect(isEmailAllowed("USER@Outlook.COM", ALLOW_LIST)).toBe(true);
    });

    it.each(EXACT_DOMAINS)("allows every exact domain on the list: %s", (domain) => {
      expect(isEmailAllowed(`user@${domain}`, ALLOW_LIST)).toBe(true);
    });

    it("allows a quoted local part containing @", () => {
      expect(isEmailAllowed('"john@work"@gmail.com', ALLOW_LIST)).toBe(true);
    });

    it("judges only the domain, not text in the local part", () => {
      expect(isEmailAllowed("mailinator.com@gmail.com", ALLOW_LIST)).toBe(true);
      expect(isEmailAllowed("gmail.com@mailinator.com", ALLOW_LIST)).toBe(false);
    });
  });

  describe("wildcard rules (*.edu.bd)", () => {
    it.each([
      ["du.edu.bd", true],
      ["cse.du.edu.bd", true],
      ["a.b.c.du.edu.bd", true],
      ["edu.bd.evil.com", false],
      ["fakeedu.bd", false],
      ["edu.bd", false],
      ["du.edu.bd.evil.com", false],
      ["du-edu.bd", false],
      ["du.edu.bdx", false],
      ["du.xedu.bd", false],
    ])("%s -> %s", (domain, expected) => {
      expect(isEmailAllowed(`student@${domain}`, ALLOW_LIST)).toBe(expected);
    });

    it("matches wildcard domains case-insensitively and after trimming", () => {
      expect(isEmailAllowed("  Student@CSE.DU.EDU.BD  ", ALLOW_LIST)).toBe(true);
    });

    it("applies every wildcard rule on the list", () => {
      expect(isEmailAllowed("a@bracu.ac.bd", ALLOW_LIST)).toBe(true);
      expect(isEmailAllowed("a@mit.edu", ALLOW_LIST)).toBe(true);
      expect(isEmailAllowed("a@cs.stanford.edu", ALLOW_LIST)).toBe(true);
      expect(isEmailAllowed("a@mof.gov.bd", ALLOW_LIST)).toBe(true);
    });

    it("does not let *.edu match a lookalike suffix", () => {
      expect(isEmailAllowed("a@notedu", ALLOW_LIST)).toBe(false);
      expect(isEmailAllowed("a@fake-edu.com", ALLOW_LIST)).toBe(false);
      expect(isEmailAllowed("a@mit.edu.evil.com", ALLOW_LIST)).toBe(false);
      expect(isEmailAllowed("a@mitedu", ALLOW_LIST)).toBe(false);
    });

    it("does not treat a family rule as an exact rule for its own suffix", () => {
      expect(isEmailAllowed("a@ac.bd", ALLOW_LIST)).toBe(false);
      expect(isEmailAllowed("a@gov.bd", ALLOW_LIST)).toBe(false);
    });
  });

  describe("exact rules do not act as wildcards", () => {
    it.each([
      ["a subdomain of an exact domain", "mail.gmail.com"],
      ["an exact domain as a prefix", "gmail.com.evil.com"],
      ["an exact domain as a suffix without a dot", "evilgmail.com"],
      ["an exact domain with a hyphenated prefix", "evil-gmail.com"],
      ["a shorter TLD", "gmail.co"],
      ["a longer TLD", "gmail.comm"],
      ["yahoo.co.uk without the .uk", "yahoo.co"],
    ])("rejects %s (%s)", (_label, domain) => {
      expect(isEmailAllowed(`user@${domain}`, ALLOW_LIST)).toBe(false);
    });
  });

  describe("lookalike and normalisation tricks", () => {
    it("rejects a trailing dot", () => {
      expect(isEmailAllowed("user@gmail.com.", ALLOW_LIST)).toBe(false);
    });

    it("rejects a Cyrillic lookalike in an exact domain", () => {
      expect(isEmailAllowed(`user@gmail.c${CYRILLIC_O}m`, ALLOW_LIST)).toBe(false);
      expect(isEmailAllowed(`user@g${CYRILLIC_O}${CYRILLIC_O}glemail.com`, ALLOW_LIST)).toBe(false);
    });

    it("rejects a Cyrillic lookalike inside a wildcard domain", () => {
      // "е" is Cyrillic U+0435
      expect(isEmailAllowed("student@du.\u0435du.bd", ALLOW_LIST)).toBe(false);
    });

    it("rejects the punycode form of a lookalike domain", () => {
      // "gmail.cоm" with a Cyrillic "о", encoded as punycode
      expect(isEmailAllowed("user@gmail.xn--cm-hmc", ALLOW_LIST)).toBe(false);
    });

    it("rejects spaces inside the domain", () => {
      expect(isEmailAllowed("user@gmail .com", ALLOW_LIST)).toBe(false);
      expect(isEmailAllowed("user@ gmail.com", ALLOW_LIST)).toBe(false);
    });

    it("rejects zero-width and full-width characters", () => {
      expect(isEmailAllowed("user@gma\u200Bil.com", ALLOW_LIST)).toBe(false);
      expect(isEmailAllowed("user@gmail\uFF0Ecom", ALLOW_LIST)).toBe(false);
    });

    it("rejects a typo domain (no suggestion logic exists)", () => {
      expect(isEmailAllowed("user@gmial.com", ALLOW_LIST)).toBe(false);
    });
  });

  describe("throwaway domains", () => {
    it.each(["mailinator.com", "yopmail.com", "10minutemail.com", "guerrillamail.com", "temp-mail.org"])(
      "rejects %s",
      (domain) => {
        expect(isEmailAllowed(`bot@${domain}`, ALLOW_LIST)).toBe(false);
      },
    );
  });

  describe("multiple @ attacks", () => {
    it("rejects an unquoted local part containing @", () => {
      expect(isEmailAllowed("john@work@gmail.com", ALLOW_LIST)).toBe(false);
    });

    it("rejects a blocked domain smuggled before an allowed one", () => {
      expect(isEmailAllowed("bot@mailinator.com@gmail.com", ALLOW_LIST)).toBe(false);
    });

    it("rejects an allowed domain smuggled before a blocked one", () => {
      expect(isEmailAllowed("user@gmail.com@mailinator.com", ALLOW_LIST)).toBe(false);
    });
  });

  describe("invalid input", () => {
    it.each([
      ["undefined", undefined],
      ["null", null],
      ["a number", 42],
      ["an object", {}],
      ["an empty string", ""],
      ["no @", "gmail.com"],
      ["an empty local part", "@gmail.com"],
      ["an empty domain", "user@"],
    ])("returns false for %s", (_label, input) => {
      expect(isEmailAllowed(input, ALLOW_LIST)).toBe(false);
    });
  });

  describe("empty allowlist", () => {
    it("rejects an address that would otherwise be allowed", () => {
      expect(isEmailAllowed("user@gmail.com", [])).toBe(false);
    });

    it("rejects a wildcard-family address", () => {
      expect(isEmailAllowed("student@cse.du.edu.bd", [])).toBe(false);
    });

    it("rejects invalid input too", () => {
      expect(isEmailAllowed("not-an-email", [])).toBe(false);
    });
  });

  describe("custom allowlists", () => {
    it("allows only what a single exact rule names", () => {
      const list = ["example.com"];
      expect(isEmailAllowed("a@example.com", list)).toBe(true);
      expect(isEmailAllowed("a@gmail.com", list)).toBe(false);
      expect(isEmailAllowed("a@sub.example.com", list)).toBe(false);
    });

    it("allows only subdomains for a single wildcard rule", () => {
      const list = ["*.example.com"];
      expect(isEmailAllowed("a@sub.example.com", list)).toBe(true);
      expect(isEmailAllowed("a@example.com", list)).toBe(false);
    });

    it("allows both the bare domain and subdomains when both rules are listed", () => {
      const list = ["example.com", "*.example.com"];
      expect(isEmailAllowed("a@example.com", list)).toBe(true);
      expect(isEmailAllowed("a@sub.example.com", list)).toBe(true);
    });
  });

  describe("purity", () => {
    it("does not change the allowlist", () => {
      const list = ["gmail.com", "*.edu.bd"];
      const copy = [...list];
      isEmailAllowed("user@gmail.com", list);
      isEmailAllowed("user@mailinator.com", list);
      expect(list).toEqual(copy);
    });

    it("works with a frozen allowlist", () => {
      expect(() => isEmailAllowed("user@gmail.com", ALLOW_LIST)).not.toThrow();
    });

    it("returns the same answer for the same input", () => {
      const first = isEmailAllowed("student@du.edu.bd", ALLOW_LIST);
      const second = isEmailAllowed("student@du.edu.bd", ALLOW_LIST);
      expect(first).toBe(second);
    });
  });
});
