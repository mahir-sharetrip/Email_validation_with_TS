import Joi from "joi";
import { RequestHandler } from "express";   

const MAX_EMAIL_LENGTH = 254;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
export interface SignupBody{
    email:string,
    password:string;
}
const EMAIL_PATTERN =
  /^(?:[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*|"(?:[^"\\\r\n]|\\[\x20-\x7E])*")@[^\s@]+$/;

  const signupSchema = Joi.object<SignupBody>({
  email: Joi.string()
    .trim() // Spaces around the address are removed, not rejected.
    .max(MAX_EMAIL_LENGTH)
    .pattern(EMAIL_PATTERN)
    .required()
    .messages({
      "any.required": "Email is required.",
      "string.base": "Email must be text.",
      "string.empty": "Email is required.",
      "string.max": `Email must be at most ${MAX_EMAIL_LENGTH} characters.`,
      "string.pattern.base": "Enter a valid email address, for example name@gmail.com."
    }),

  // Not trimmed: spaces can be a deliberate part of a password.
  password: Joi.string()
    .min(MIN_PASSWORD_LENGTH)
    .max(MAX_PASSWORD_LENGTH)
    .required()
    .messages({
      "any.required": "Password is required.",
      "string.base": "Password must be text.",
      "string.empty": "Password is required.",
      "string.min": `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      "string.max": `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`
    })
})
  .required()
  .messages({
    "any.required": "Send a JSON body with email and password.",
    "object.base": "Send a JSON body with email and password.",
    "object.unknown": "Only email and password are accepted."
  });

export const validateSignup:RequestHandler = (req, res, next) => {
  const { error,value } = signupSchema.validate(req.body);

  if (error) {
    return res.status(400).json({
      code: "VALIDATION_ERROR",
      message: error.details[0].message
    });
  }

  req.body = value;
  next();
};
