import { describe, it, expect, jest, beforeAll, afterAll } from "@jest/globals";
import fs from "node:fs";
import express, { type Request, type Response, type RequestHandler } from "express";
import request from "supertest";

// email_validation.ts reads allowList.txt once, when the module is loaded.
// This file feeds it a messy allowlist to check how lines are normalised:
// Windows line endings, comments, blank lines, spaces and upper case.

const MESSY_ALLOW_LIST = [
  "# Trusted providers",
  "   GMAIL.com   ",
  "",
  "\tOutlook.COM\t",
  "# yahoo.com is commented out",
  "  # indented comment: hotmail.com",
  "*.EDU.BD",
  "   ",
].join("\r\n");

const realReadFileSync = fs.readFileSync;
const isAllowListFile = (file: unknown) => String(file).endsWith("allowList.txt");

let emailDomainGuard: RequestHandler;
let validateSignup: RequestHandler;
let consoleError: ReturnType<typeof jest.spyOn>;
let readSpy: ReturnType<typeof jest.spyOn>;
let allowListReads = 0;

beforeAll(async () => {
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  readSpy = jest.spyOn(fs, "readFileSync").mockImplementation(((file: unknown, ...rest: unknown[]) => {
    if (isAllowListFile(file)) {
      allowListReads++;
      return MESSY_ALLOW_LIST;
    }
    return (realReadFileSync as (...args: unknown[]) => unknown).call(fs, file, ...rest);
  }) as typeof fs.readFileSync);

  ({ emailDomainGuard } = await import("../src/email_validation.js"));
  ({ validateSignup } = await import("../src/joi_validation.js"));
});

afterAll(() => {
  readSpy.mockRestore();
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

const PASSWORD = "correct-horse-battery";

describe("allowlist parsing", () => {
  it("does not log an error for a valid allowlist", () => {
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("reads the allowlist file with utf-8", () => {
    const call = readSpy.mock.calls.find(([file]) => isAllowListFile(file));
    expect(call).toBeDefined();
    expect(call?.[1]).toBe("utf-8");
  });

  it.each([
    ["an upper-case line with spaces", "user@gmail.com"],
    ["a line with tabs", "user@outlook.com"],
    ["an upper-case wildcard line", "student@cse.du.edu.bd"],
  ])("allows a domain from %s", async (_label, email) => {
    const res = await request(buildApp()).post("/signup").send({ email, password: PASSWORD });
    expect(res.status).toBe(201);
  });

  it.each([
    ["a commented-out domain", "user@yahoo.com"],
    ["an indented commented-out domain", "user@hotmail.com"],
    ["a domain not in the file", "user@icloud.com"],
    ["the bare suffix of a wildcard", "student@edu.bd"],
  ])("rejects %s", async (_label, email) => {
    const res = await request(buildApp()).post("/signup").send({ email, password: PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      code: "EMAIL_DOMAIN_NOT_ALLOWED",
      message: "Please sign up with Gmail, Outlook, Yahoo or your university email.",
    });
  });

  it("reads the allowlist only once, at startup, not per request", async () => {
    const app = buildApp();
    await request(app).post("/signup").send({ email: "user@gmail.com", password: PASSWORD });
    await request(app).post("/signup").send({ email: "bot@yopmail.com", password: PASSWORD });
    expect(allowListReads).toBe(1);
  });
});
