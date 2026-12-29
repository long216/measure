/** @jest-environment node */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "@jest/globals";
import { encodeOAuthState } from "@/app/auth/oauth";
import { POST as proxy } from "@/app/api/[...path]/route";
import { GET as start } from "@/app/auth/feishu/start/route";
import { GET as callback } from "@/app/auth/callback/feishu/route";

jest.mock("@/app/posthog-server", () => ({
  getPosthogServer: () => ({ captureException: jest.fn() }),
}));

const origin = "https://measure.test";
const callbackPath = "/auth/callback/feishu";
const authorizeURL = "https://accounts.feishu.cn/open-apis/authen/v1/authorize";
const state = encodeOAuthState();
const secondState = encodeOAuthState();
const team = "10000000-0000-0000-0000-000000000001";
const api = jest.fn();
global.fetch = api;

function mockStart(verifier: string) {
  api.mockImplementationOnce((_url: string, init: RequestInit) => {
    const { state } = JSON.parse(String(init.body));
    return Response.json({ url: authorizeURL + "?state=" + state, verifier });
  });
}

function request(
  callbackState = state,
  cookie = `feishu_login_${state}=verifier`,
) {
  return new NextRequest(
    `${origin}${callbackPath}?code=abc&state=${callbackState}`,
    {
      headers: { cookie },
    },
  );
}

describe("Feishu authentication", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = origin;
    process.env.API_BASE_URL = "http://api:8080";
    process.env.AGENT_BASE_URL = "http://agent:8084";
    api.mockReset();
  });

  it("keeps both Feishu exchanges off the generic API proxy", async () => {
    for (const path of ["auth/feishu", "auth/feishu/start", "AUTH%2Ffeishu"]) {
      const res = await proxy(
        new Request(origin + "/api/" + path, { method: "POST" }),
      );
      expect(res.status).toBe(404);
    }
    expect(api).not.toHaveBeenCalled();
  });

  it("binds a session cookie to the callback path without a fixed expiry", async () => {
    mockStart("verifier");
    const res = await start();
    const sent = JSON.parse(api.mock.calls[0][1].body).state;
    expect(JSON.parse(Buffer.from(sent, "base64url").toString())).toEqual({
      random: expect.stringMatching(/^[a-f0-9]{64}$/),
      path: "",
    });
    expect(res.headers.get("location")).toBe(authorizeURL + "?state=" + sent);
    expect(res.cookies.get(`feishu_login_${sent}`)?.value).toBe("verifier");
    expect(res.headers.get("set-cookie")).toContain("Path=" + callbackPath);
    expect(res.headers.get("set-cookie")).not.toMatch(/Max-Age=|Expires=/i);
    expect(res.headers.get("set-cookie")).toContain("HttpOnly");
    expect(res.headers.get("set-cookie")).toMatch(/SameSite=lax/i);
  });

  it("does not set a verifier cookie if the authorization URL has a different state", async () => {
    api.mockResolvedValueOnce(
      Response.json({
        url: authorizeURL + "?state=" + secondState,
        verifier: "verifier",
      }),
    );
    const res = await start();
    expect(res.headers.get("location")).toContain("/auth/login?error=");
    expect(res.headers.has("set-cookie")).toBe(false);
  });

  it("rejects unknown or malformed states without clearing a pending login", async () => {
    for (const mismatch of [secondState, "invalid", ""]) {
      const res = await callback(request(mismatch));
      expect(res.headers.get("location")).toContain("/auth/login?error=");
      expect(res.headers.has("set-cookie")).toBe(false);
    }
    expect(api).not.toHaveBeenCalled();
  });

  it("exchanges and clears only the matching verifier for concurrent logins", async () => {
    const attempts = [];
    const cookies = [];
    for (const verifier of ["first", "second"]) {
      mockStart(verifier);
      const res = await start();
      const [binding] = res.cookies.getAll();
      const state = new URL(res.headers.get("location")!).searchParams.get(
        "state",
      )!;
      attempts.push({ state, verifier });
      cookies.push(`${binding.name}=${binding.value}`);
    }
    expect(attempts[0].state).not.toBe(attempts[1].state);
    api.mockReset();
    for (const [i, attempt] of attempts.entries()) {
      api.mockResolvedValueOnce(new Response(null, { status: 403 }));
      const res = await callback(request(attempt.state, cookies.join("; ")));
      expect(JSON.parse(api.mock.calls[i][1].body)).toEqual({
        ...attempt,
        code: "abc",
      });
      expect(res.cookies.getAll()).toMatchObject([
        {
          name: `feishu_login_${attempt.state}`,
          maxAge: 0,
          path: callbackPath,
        },
      ]);
    }
  });

  it("points to the directory email and sets no session when Feishu sign-in is denied", async () => {
    api.mockResolvedValueOnce(new Response(null, { status: 403 }));
    const res = await callback(request());
    expect(
      new URL(res.headers.get("location")!).searchParams.get("error"),
    ).toBe(
      "Please contact your administrator to check Feishu app access and your email address in the directory.",
    );
    expect(res.cookies.has("access_token")).toBe(false);
  });

  it("redirects into the default team and keeps the original expiry", async () => {
    const exp = Math.floor(Date.now() / 1000) + 60;
    const token =
      "h." + Buffer.from(JSON.stringify({ exp })).toString("base64url") + ".s";
    api.mockResolvedValueOnce(
      Response.json({
        access_token: token,
        refresh_token: token,
        session_id: "30000000-0000-4000-8000-000000000001",
        user_id: "40000000-0000-4000-8000-000000000001",
        own_team_id: team,
      }),
    );
    const res = await callback(request());
    expect(res.headers.get("location")).toBe(`${origin}/${team}/overview`);
    expect(api.mock.calls[0][1].signal).toBeUndefined();
    expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({
      code: "abc",
      state,
      verifier: "verifier",
    });
    for (const name of ["access_token", "refresh_token"]) {
      expect(res.cookies.get(name)?.httpOnly).toBe(true);
      expect(res.cookies.get(name)?.maxAge).toBeLessThanOrEqual(60);
    }
  });

  describe("independent MCP authorization", () => {
    const oauthState = "a".repeat(32);
    const name = "mcp_b_" + oauthState;
    const callbackState = "mcp_" + oauthState;
    const cookies = [
      name + "=matching",
      "mcp_b_" + "b".repeat(32) + "=other",
      "feishu_login_" + state + "=verifier",
      "access_token=web",
      "refresh_token=private",
    ].join("; ");
    const failed = origin + "/auth/mcp/authorize?error=1";

    it("exchanges only the matching MCP binding and leaves dashboard login untouched", async () => {
      const target = "http://localhost:9999/cb?code=issued&state=client";
      api.mockResolvedValueOnce(Response.json({ redirect_url: target }));
      const res = await callback(request(callbackState, cookies));
      expect(res.headers.get("location")).toBe(target);
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.cookies.getAll()).toMatchObject([{ name, maxAge: 0 }]);
      expect(api).toHaveBeenCalledTimes(1);
      const [url, init] = api.mock.calls[0];
      expect(url).toBe("http://agent:8084/mcp/auth/callback");
      expect(init.headers).toEqual({ "Content-Type": "application/json" });
      expect(init.redirect).toBe("error");
      expect(init.signal).toBeUndefined();
      expect(JSON.parse(init.body)).toEqual({
        state: oauthState,
        code: "abc",
        binding: "matching",
      });
    });

    it("rejects malformed and unbound states without changing other logins", async () => {
      for (const value of ["a", "z".repeat(32), "f".repeat(32)]) {
        const res = await callback(request("mcp_" + value, cookies));
        expect(res.headers.get("location")).toBe(failed);
        expect(res.cookies.getAll()).toEqual([]);
      }
      expect(api).not.toHaveBeenCalled();
    });

    it("clears only the matching binding on denial or agent failure", async () => {
      const denied = request(callbackState, cookies);
      denied.nextUrl.searchParams.set("error", "access_denied");
      api
        .mockResolvedValueOnce(new Response(null, { status: 400 }))
        .mockRejectedValueOnce(new Error("unavailable"));
      for (const req of [
        denied,
        request(callbackState, cookies),
        request(callbackState, cookies),
      ]) {
        const res = await callback(req);
        expect(res.headers.get("location")).toBe(failed);
        expect(res.cookies.getAll()).toMatchObject([{ name, maxAge: 0 }]);
      }
      expect(api).toHaveBeenCalledTimes(2);
    });
  });

  it("returns to login without a session if Feishu is not configured", async () => {
    for (const signIn of [start, () => callback(request())]) {
      api.mockResolvedValueOnce(
        Response.json(
          { error: "Sign-in method is not configured" },
          { status: 400 },
        ),
      );
      const res = await signIn();
      const target = new URL(res.headers.get("location")!);
      expect(target.pathname).toBe("/auth/login");
      expect(target.searchParams.get("error")).toBe(
        "Feishu sign-in failed. Please try again.",
      );
      expect(res.cookies.has("access_token")).toBe(false);
      expect(res.cookies.has("refresh_token")).toBe(false);
    }
    expect(api).toHaveBeenCalledTimes(2);
  });
});
