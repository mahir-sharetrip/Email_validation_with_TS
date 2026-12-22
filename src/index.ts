import express,{Request,Response,NextFunction} from "express"
import { validateSignup } from "./joi_validation.js";
import { emailDomainGuard } from "./email_validation.js"

// Load .env before anything reads process.env.
// .env is optional (it is not committed): without it, the defaults below are used.
try {
    process.loadEnvFile();
} catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error; // the file exists but cannot be read: do not hide that
    }
}

const port=process.env.PORT ||3000;
const app=express();
app.use(express.json());
app.post("/signup", validateSignup,emailDomainGuard, (req: Request, res: Response) => {
res.status(201).json({ message: "User created successfully.", email: req.body.email });
});

// Errors thrown before the route runs, such as a body that is not valid JSON,
// end up here. Without this, Express would answer with an HTML error page.
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            code: "INVALID_JSON",
            message: "Send a valid JSON body with email and password."
        });
    }
    console.error("unhandled error:", err);
    res.status(500).json({
        code: "INTERNAL_ERROR",
        message: "Something went wrong. Please try again later."
    });
});

app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
});


