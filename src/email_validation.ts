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
const allowList = loadAllowList(ALLOW_LIST_FILE);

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
      return res.status(400).json({ error: "Invalid email domain." });
    }
    if (!isEmailAllowed(email, allowList)) {
      return res.status(400).json({ error: "Email domain is not allowed." });
    }
    next();
  } catch (error) {
    console.error("email domain check error:", error);
    return res.status(500).json({ error: "Internal server error." });
  }
};
