// Better Auth's endpoints, such as /api/auth/callback/google, where Google
// sends students back after they pick an account.
import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "../../../../lib/auth";

export const { GET, POST } = toNextJsHandler(auth);
