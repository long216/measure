import { encodeOAuthState } from "../../oauth";
import { bindingCookie, feishuPost, loginFailure, redirectTo } from "../oauth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = encodeOAuthState();
    const result = await feishuPost("/start", { state });
    if (!result.ok) return loginFailure();
    const { url, verifier } = await result.json();
    const binding = bindingCookie(state);
    const target = new URL(url);
    if (
      target.origin !== "https://accounts.feishu.cn" ||
      target.searchParams.get("state") !== state ||
      !binding ||
      !verifier
    )
      return loginFailure();
    const response = redirectTo(url);
    response.cookies.set({ ...binding, value: verifier });
    return response;
  } catch {
    return loginFailure();
  }
}
