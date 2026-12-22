import fs from "node:fs";
import type { RequestHandler } from "express";
import { getDomain, isEmailAllowed } from "./domain_check.js";

// Found relative to this file, not to the folder the server is started from.
// src/ and dist/ are both one level below the project root, so this works for
// `npm run dev` and `npm start` alike.
const ALLOW_LIST_FILE = new URL("../allowList.txt", import.meta.url);

// One domain per line. Spaces and blank lines are ignored, as are lines starting with "#".
// A missing or unreadable file gives an empty list, so the server still starts
// and only sign-up is turned off (see emailDomainGuard).
function loadAllowList(file: URL): readonly string[] {
  let content: string;
  try {
    content = fs.readFileSync(file, "utf-8");
  } catch (error) {
    console.error(`Could not read the allow-list ${file.pathname}. Email sign-up is disabled.`, error);
    return [];
  }

  const rules = content
    .split(/\r?\n/) // Windows files end lines with \r\n
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line !== "" && !line.startsWith("#"));

  if (rules.length === 0) {
    console.error(`The allow-list ${file.pathname} has no domains. Email sign-up is disabled.`);
  }
  return rules;
}

// Read once at startup.
// Bad rules are left out (and logged) instead of stopping the server.
// Leaving a rule out of an allowlist can only make it stricter, so this is safe.
const allowList = loadAllowList(ALLOW_LIST_FILE).filter((rule) => {
  if (rule.includes("*")) {
    // A "*" is only allowed as a leading "*."
    if (!rule.startsWith("*.") || rule.slice(2).includes("*")) {
      console.error(`Invalid wildcard rule in the allow-list, ignored: ${rule}`);
      return false;
    }
    // A wildcard over a top-level domain (*.com) is too broad.
    // *.edu is the exception: only real universities can register under .edu.
    const suffix = rule.slice(2);
    console.log(suffix);
    if (!suffix.includes(".") && suffix !== "edu") {
      console.error(`Unsafe wildcard rule in the allow-list, ignored: ${rule}`);
      return false;
    }
  }
  return true;
});

export const emailDomainGuard: RequestHandler = (req, res, next) => {
  try {
    // Fail closed: with no allow-list, no email sign-up is accepted.
    // Only this route is affected; the rest of the server keeps working.
    if (allowList.length === 0) {
      return res.status(503).json({
        code: "SIGNUP_UNAVAILABLE",
        message: "Sign-up is temporarily unavailable. Please try again later."
      });
    }

    const email = req.body?.email;

    if (!getDomain(email)) {
      return res.status(400).json({
        code: "INVALID_EMAIL",
        message: "Enter a valid email address, for example name@gmail.com."
      });
    }
    if (!isEmailAllowed(email, allowList)) {
      return res.status(400).json({
        code: "EMAIL_DOMAIN_NOT_ALLOWED",
        message: "Please sign up with Gmail, Outlook, Yahoo or your university email."
      });
    }
    next();
  } catch (error) {
    console.error("email domain check error:", error);
    return res.status(500).json({
      code: "INTERNAL_ERROR",
      message: "Something went wrong. Please try again later."
    });
  }
};
