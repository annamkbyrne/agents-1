// GET /api/agents/budget
import { json } from "../_lib/http.ts";
import { getBudget } from "../_lib/budget.ts";
import type { RouteHandler } from "./route.ts";

export const showBudget: RouteHandler = async ({ deps, requestId }) => json(200, await getBudget(deps), { requestId });
