import { describe, it, expect, jest, beforeAll, afterAll } from "@jest/globals";
import fs from "node:fs";
import express, { type Request, type Response, type RequestHandler } from "express";
import request from "supertest";

// email_validation.ts reads allowList.txt once, when the module is loaded.
// This file fakes an allowlist file that exists but has NO domains
// (only comments, blank lines and spaces) before loading the module.

const EMPTY_ALLOW_LIST = "# no domains yet\r\n\r\n   \n\t\n# gmail.com\n";

const realReadFileSync = fs.readFileSync;
const isAllowListFile = (file: unknown) => String(file).endsWith("allowList.txt");

let emailDomainGuard: RequestHandler;
let validateSignup: RequestHandler;
let consoleError: ReturnType<typeof jest.spyOn>;

beforeAll(async () => {
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  const readSpy = jest.spyOn(fs, "readFileSync").mockImplementation(((file: unknown, ...rest: unknown[]) => {
    if (isAllowListFile(file)) {
      return EMPTY_ALLOW_LIST;
    }
    return (realReadFileSync as (...args: unknown[]) => unknown).call(fs, file, ...rest);
  }) as typeof fs.readFileSync);

  ({ emailDomainGuard } = await import("../src/email_validation.js"));
  ({ validateSignup } = await import("../src/joi_validation.js"));

  readSpy.mockRestore();
});

afterAll(() => {
  consoleError.mockRestore();
});

function buildApp() {
  const app = express();
  app.use(express.json());
  app.post("/signup", validateSignup, emailDomainGuard, (req: Request, res: Response) => {
    res.status(201).json({ message: "User created successfully.", email: req.body.email });
  });
  return app;
}

describe("allowlist file has no domains", () => {
  it("logs that the allowlist is empty", () => {
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("has no domains"));
  });

  it("treats a commented-out domain as not allowed: 503 for gmail.com", async () => {
    const res = await request(buildApp())
      .post("/signup")
      .send({ email: "user@gmail.com", password: "correct-horse-battery" });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      code: "SIGNUP_UNAVAILABLE",
      message: "Sign-up is temporarily unavailable. Please try again later.",
    });
  });

  it("returns 503 even for a throwaway domain (no hint about what is allowed)", async () => {
    const res = await request(buildApp())
      .post("/signup")
      .send({ email: "bot@mailinator.com", password: "correct-horse-battery" });
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("SIGNUP_UNAVAILABLE");
  });
});
