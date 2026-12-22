import { describe, it, expect, jest, beforeAll, afterAll } from "@jest/globals";
import fs from "node:fs";
import express, { type Request, type Response, type RequestHandler } from "express";
import request from "supertest";

// email_validation.ts reads allowList.txt once, when the module is loaded.
// This file fakes a MISSING allowlist file before loading the module.
// (Its own test file, so it gets a fresh module registry.)

const realReadFileSync = fs.readFileSync;
const isAllowListFile = (file: unknown) => String(file).endsWith("allowList.txt");

let emailDomainGuard: RequestHandler;
let validateSignup: RequestHandler;
let consoleError: ReturnType<typeof jest.spyOn>;

beforeAll(async () => {
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  const readSpy = jest.spyOn(fs, "readFileSync").mockImplementation(((file: unknown, ...rest: unknown[]) => {
    if (isAllowListFile(file)) {
      throw Object.assign(new Error("ENOENT: no such file or directory"), { code: "ENOENT" });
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

describe("allowlist file is missing", () => {
  it("logs that email sign-up is disabled", () => {
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("Could not read the allow-list"),
      expect.any(Error),
    );
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("Email sign-up is disabled."),
      expect.anything(),
    );
  });

  it("still loads the module (the server can start)", () => {
    expect(typeof emailDomainGuard).toBe("function");
  });

  it("fails closed: a normally allowed address gets 503", async () => {
    const res = await request(buildApp())
      .post("/signup")
      .send({ email: "user@gmail.com", password: "correct-horse-battery" });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      code: "SIGNUP_UNAVAILABLE",
      message: "Sign-up is temporarily unavailable. Please try again later.",
    });
  });

  it("fails closed for a wildcard-family address too", async () => {
    const res = await request(buildApp())
      .post("/signup")
      .send({ email: "student@cse.du.edu.bd", password: "correct-horse-battery" });
    expect(res.status).toBe(503);
  });

  it("still runs Joi validation first (bad body gets 400, not 503)", async () => {
    const res = await request(buildApp()).post("/signup").send({ email: "user@gmail.com" });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Password is required." });
  });
});
