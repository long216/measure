import {
  clearMcpBindingCookie,
  isOAuthState,
  readMcpBindingCookie,
} from "../cookie";
import { postOAuth, redirectTo } from "./oauth";

// The agent owns this OAuth exchange. No dashboard cookies go to the agent
// or change on the response.
export async function exchangeMcp(
  request: Request,
  state: string,
  code: string | null,
) {
  const failure = redirectTo("/auth/mcp/authorize?error=1");
  if (state.length !== 32 || !isOAuthState(state)) return failure;
  const binding = readMcpBindingCookie(request.headers.get("cookie"), state);
  if (!binding) return failure;

  const agent = process.env.AGENT_BASE_URL;
  if (!code || !agent) return clearMcpBindingCookie(failure, state);
  try {
    const result = await postOAuth(`${agent}/mcp/auth/callback`, {
      code,
      state,
      binding,
    });
    if (result.ok) {
      const { redirect_url } = await result.json();
      return clearMcpBindingCookie(
        redirectTo(new URL(redirect_url).href),
        state,
      );
    }
  } catch {
    // Never expose the callback code, binding or provider details.
  }
  return clearMcpBindingCookie(failure, state);
}
