import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import express, { type Request, type Response, type NextFunction } from "express";
import request from "supertest";
import { validateSignup } from "../src/joi_validation.js";
import { emailDomainGuard } from "../src/email_validation.js";

// Same middleware chain as src/index.ts. index.ts calls app.listen() and
// process.loadEnvFile() when imported, so the app is rebuilt here instead.
// The allowlist is the real allowList.txt in the project root.
function buildApp() {
  const app = express();
  app.use(express.json());
  app.post("/signup", validateSignup, emailDomainGuard, (req: Request, res: Response) => {
    res.status(201).json({ message: "User created successfully.", email: req.body.email });
  });
  // Same error handler as in src/index.ts.
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({
        code: "INVALID_JSON",
        message: "Send a valid JSON body with email and password.",
      });
    }
    console.error("unhandled error:", err);
    res.status(500).json({
      code: "INTERNAL_ERROR",
      message: "Something went wrong. Please try again later.",
    });
  });
  return app;
}

const app = buildApp();
const PASSWORD = "correct-horse-battery";

function signup(body?: unknown) {
  const req = request(app).post("/signup");
  return body === undefined ? req : req.send(body as object);
}

// Minimal mock of an Express response for calling middleware directly.
function mockResponse() {
  const res = {} as Response & { status: jest.Mock; json: jest.Mock };
  res.status = jest.fn().mockReturnValue(res) as never;
  res.json = jest.fn().mockReturnValue(res) as never;
  return res;
}

// ---------------------------------------------------------------------------
// POST /signup (full request flow)
// ---------------------------------------------------------------------------
describe("POST /signup", () => {
  describe("201: accepted sign-ups", () => {
    it("accepts a gmail.com address", async () => {
      const res = await signup({ email: "user@gmail.com", password: PASSWORD });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ message: "User created successfully.", email: "user@gmail.com" });
    });

    it("accepts upper case with spaces and returns the trimmed email", async () => {
      const res = await signup({ email: "  Someone@GMAIL.com ", password: PASSWORD });
      expect(res.status).toBe(201);
      expect(res.body.email).toBe("Someone@GMAIL.com");
    });

    it.each(["du.edu.bd", "cse.du.edu.bd", "bracu.ac.bd", "mit.edu", "mof.gov.bd"])(
      "accepts a wildcard-family domain: %s",
      async (domain) => {
        const res = await signup({ email: `student@${domain}`, password: PASSWORD });
        expect(res.status).toBe(201);
        expect(res.body.email).toBe(`student@${domain}`);
      },
    );

    it("accepts hotmail.com, whose line in allowList.txt has a trailing space", async () => {
      const res = await signup({ email: "user@hotmail.com", password: PASSWORD });
      expect(res.status).toBe(201);
    });

    it("accepts a quoted local part containing @", async () => {
      const res = await signup({ email: '"john@work"@gmail.com', password: PASSWORD });
      expect(res.status).toBe(201);
      expect(res.body.email).toBe('"john@work"@gmail.com');
    });

    it("accepts a password of exactly 8 characters", async () => {
      const res = await signup({ email: "user@gmail.com", password: "12345678" });
      expect(res.status).toBe(201);
    });

    it("accepts a password of exactly 128 characters", async () => {
      const res = await signup({ email: "user@gmail.com", password: "p".repeat(128) });
      expect(res.status).toBe(201);
    });

    it("does not trim the password", async () => {
      const res = await signup({ email: "user@gmail.com", password: "  spaced  " });
      expect(res.status).toBe(201);
    });

    it("does not return the password", async () => {
      const res = await signup({ email: "user@gmail.com", password: PASSWORD });
      expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
    });
  });

  describe("400: blocked domains", () => {
    it.each(["mailinator.com", "yopmail.com", "gmial.com", "mail.gmail.com", "evilgmail.com"])(
      "rejects %s",
      async (domain) => {
        const res = await signup({ email: `bot@${domain}`, password: PASSWORD });
        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          code: "EMAIL_DOMAIN_NOT_ALLOWED",
          message: "Please sign up with Gmail, Outlook, Yahoo or your university email.",
        });
      },
    );

    it.each(["edu.bd.evil.com", "fakeedu.bd", "edu.bd"])(
      "rejects the wildcard attack domain %s",
      async (domain) => {
        const res = await signup({ email: `student@${domain}`, password: PASSWORD });
        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          code: "EMAIL_DOMAIN_NOT_ALLOWED",
          message: "Please sign up with Gmail, Outlook, Yahoo or your university email.",
        });
      },
    );
  });

  describe("400: invalid domains (passes Joi, fails the domain guard)", () => {
    it("rejects a trailing dot", async () => {
      const res = await signup({ email: "user@gmail.com.", password: PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        code: "INVALID_EMAIL",
        message: "Enter a valid email address, for example name@gmail.com.",
      });
    });

    it("rejects a Cyrillic lookalike domain", async () => {
      const res = await signup({ email: "user@gmail.c\u043Em", password: PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        code: "INVALID_EMAIL",
        message: "Enter a valid email address, for example name@gmail.com.",
      });
    });

    it("rejects a single-label domain", async () => {
      const res = await signup({ email: "user@localhost", password: PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        code: "INVALID_EMAIL",
        message: "Enter a valid email address, for example name@gmail.com.",
      });
    });

    it("rejects an underscore in the domain", async () => {
      const res = await signup({ email: "user@gm_ail.com", password: PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        code: "INVALID_EMAIL",
        message: "Enter a valid email address, for example name@gmail.com.",
      });
    });
  });

  describe("400: password validation", () => {
    it("rejects a missing password", async () => {
      const res = await signup({ email: "user@gmail.com" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Password is required." });
    });

    it("rejects an empty password", async () => {
      const res = await signup({ email: "user@gmail.com", password: "" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Password is required." });
    });

    it("rejects a password shorter than 8 characters", async () => {
      const res = await signup({ email: "user@gmail.com", password: "1234567" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Password must be at least 8 characters." });
    });

    it("rejects a password longer than 128 characters", async () => {
      const res = await signup({ email: "user@gmail.com", password: "p".repeat(129) });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Password must be at most 128 characters." });
    });

    it("rejects a non-string password", async () => {
      const res = await signup({ email: "user@gmail.com", password: 12345678 });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Password must be text." });
    });
  });

  describe("400: email validation", () => {
    it("rejects a missing email", async () => {
      const res = await signup({ password: PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Email is required." });
    });

    it("rejects an empty email", async () => {
      const res = await signup({ email: "", password: PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Email is required." });
    });

    it("rejects an email of only spaces", async () => {
      const res = await signup({ email: "   ", password: PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Email is required." });
    });

    it("rejects a non-string email", async () => {
      const res = await signup({ email: 12345, password: PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Email must be text." });
    });

    it("rejects an email longer than 254 characters", async () => {
      const res = await signup({ email: `${"a".repeat(250)}@gmail.com`, password: PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Email must be at most 254 characters." });
    });

    it.each([
      ["no @", "usergmail.com"],
      ["an empty local part", "@gmail.com"],
      ["an empty domain", "user@"],
      ["two unquoted @", "john@work@gmail.com"],
      ["a space in the local part", "us er@gmail.com"],
      ["a space in the domain", "user@gm ail.com"],
      ["a leading dot in the local part", ".user@gmail.com"],
      ["two dots in the local part", "us..er@gmail.com"],
    ])("rejects an address with %s", async (_label, email) => {
      const res = await signup({ email, password: PASSWORD });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        code: "VALIDATION_ERROR",
        message: "Enter a valid email address, for example name@gmail.com.",
      });
    });
  });

  describe("400: request body shape", () => {
    it("rejects an unknown field", async () => {
      const res = await signup({ email: "user@gmail.com", password: PASSWORD, role: "admin" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Only email and password are accepted." });
    });

    it("rejects a request with no body", async () => {
      const res = await signup();
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Send a JSON body with email and password." });
    });

    it("rejects a JSON array body", async () => {
      const res = await signup([{ email: "user@gmail.com", password: PASSWORD }]);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Send a JSON body with email and password." });
    });

    it("rejects malformed JSON", async () => {
      const res = await request(app)
        .post("/signup")
        .set("Content-Type", "application/json")
        .send('{"email": "user@gmail.com", ');
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        code: "INVALID_JSON",
        message: "Send a valid JSON body with email and password.",
      });
    });
  });

  describe("validation order", () => {
    it("reports the Joi error before the domain check", async () => {
      // Blocked domain AND missing password: Joi runs first.
      const res = await signup({ email: "bot@mailinator.com" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ code: "VALIDATION_ERROR", message: "Password is required." });
    });
  });

  describe("other routes", () => {
    it("does not handle GET /signup", async () => {
      const res = await request(app).get("/signup");
      expect(res.status).toBe(404);
    });
  });
});

// ---------------------------------------------------------------------------
// validateSignup (called directly)
// ---------------------------------------------------------------------------
describe("validateSignup", () => {
  it("replaces req.body with the trimmed value and calls next()", () => {
    const req = { body: { email: "  User@Gmail.com  ", password: PASSWORD } } as Request;
    const res = mockResponse();
    const next = jest.fn() as unknown as NextFunction;

    validateSignup(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
    expect(req.body).toEqual({ email: "User@Gmail.com", password: PASSWORD });
  });

  it("responds 400 and does not call next() when invalid", () => {
    const req = { body: { email: "user@gmail.com" } } as Request;
    const res = mockResponse();
    const next = jest.fn() as unknown as NextFunction;

    validateSignup(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ code: "VALIDATION_ERROR", message: "Password is required." });
  });

  it("reports only the first error", () => {
    const req = { body: {} } as Request;
    const res = mockResponse();
    const next = jest.fn() as unknown as NextFunction;

    validateSignup(req, res, next);

    expect(res.json).toHaveBeenCalledWith({ code: "VALIDATION_ERROR", message: "Email is required." });
  });
});

// ---------------------------------------------------------------------------
// emailDomainGuard (called directly, with the real allowList.txt)
// ---------------------------------------------------------------------------
describe("emailDomainGuard", () => {
  let consoleError: ReturnType<typeof jest.spyOn>;

  beforeEach(() => {
    consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it("calls next() for an allowed domain", () => {
    const req = { body: { email: "user@gmail.com" } } as Request;
    const res = mockResponse();
    const next = jest.fn() as unknown as NextFunction;

    emailDomainGuard(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("responds 400 'not allowed' for a blocked domain", () => {
    const req = { body: { email: "bot@yopmail.com" } } as Request;
    const res = mockResponse();
    const next = jest.fn() as unknown as NextFunction;

    emailDomainGuard(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      code: "EMAIL_DOMAIN_NOT_ALLOWED",
      message: "Please sign up with Gmail, Outlook, Yahoo or your university email.",
    });
  });

  it("responds 400 'invalid' when there is no body", () => {
    const req = {} as Request;
    const res = mockResponse();
    const next = jest.fn() as unknown as NextFunction;

    emailDomainGuard(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      code: "INVALID_EMAIL",
      message: "Enter a valid email address, for example name@gmail.com.",
    });
  });

  it("responds 400 'invalid' when the email is not a string", () => {
    const req = { body: { email: ["user@gmail.com"] } } as Request;
    const res = mockResponse();
    const next = jest.fn() as unknown as NextFunction;

    emailDomainGuard(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      code: "INVALID_EMAIL",
      message: "Enter a valid email address, for example name@gmail.com.",
    });
  });

  it("responds 500 and logs when an unexpected error is thrown", () => {
    const req = {
      get body(): never {
        throw new Error("boom");
      },
    } as unknown as Request;
    const res = mockResponse();
    const next = jest.fn() as unknown as NextFunction;

    emailDomainGuard(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      code: "INTERNAL_ERROR",
      message: "Something went wrong. Please try again later.",
    });
    expect(consoleError).toHaveBeenCalledWith("email domain check error:", expect.any(Error));
  });
});
