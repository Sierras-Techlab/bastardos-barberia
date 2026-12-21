import { errorResponse, successResponse } from "@/lib/api/response";
import { requireOwner } from "@/lib/auth/authorization";
import { setCashOpeningBalanceInputSchema } from "@/lib/cash/schemas";
import { setCashOpeningBalance } from "@/lib/cash/service";

export async function POST(request: Request) {
  try {
    const { user } = await requireOwner();
    const input = setCashOpeningBalanceInputSchema.parse(await request.json());
    return successResponse(await setCashOpeningBalance(user, input));
  } catch (error) {
    return errorResponse(error);
  }
}
