import express,{Request,Response} from "express"
import { validateSignup } from "./joi_validation.js";
import { emailDomainGuard } from "./email_validation.js"
const app=express();
process.loadEnvFile();
const port=process.env.PORT ||3000;
app.use(express.json());
app.post("/signup", validateSignup,emailDomainGuard, (req: Request, res: Response) => {
res.status(201).json({ message: "User created successfully.", email: req.body.email });
});

app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
});


