import type { NextRequest } from "next/server";
import { setCookiesFromJWT } from "../../cookie";
import { exchangeMcp } from "../../feishu/mcp";
import {
  bindingCookie,
  feishuPost,
  loginFailure,
  redirectTo,
} from "../../feishu/oauth";

export const dynamic = "force-dynamic";

async function exchange(state: string, code: string, verifier: string) {
  try {
    const result = await feishuPost("", { state, code, verifier });
    if (!result.ok) return loginFailure(result.status === 403);
    const { access_token, refresh_token, own_team_id } = await result.json();
    if (!/^[a-f0-9-]{36}$/i.test(own_team_id)) return loginFailure();
    return setCookiesFromJWT(
      access_token,
      refresh_token,
      redirectTo(`/${own_team_id}/overview`),
    );
  } catch {
    return loginFailure();
  }
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const state = params.get("state") ?? "";
  const code = params.has("error") ? null : params.get("code");
  if (state.startsWith("mcp_")) {
    return exchangeMcp(request, state.slice(4), code);
  }

  const binding = bindingCookie(state);
  if (!binding) return loginFailure();
  const verifier = request.cookies.get(binding.name)?.value;
  if (!verifier) return loginFailure();
  const response = code
    ? await exchange(state, code, verifier)
    : loginFailure();
  response.cookies.set({ ...binding, value: "", maxAge: 0 });
  return response;
}
