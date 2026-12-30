/** @jest-environment node */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const site = "https://measure.example";
const api = "http://api:8080";
const teamId = "bed33c41-9de0-4567-b822-374479d59ac6";
const sessionCookies =
  "access_token=valid; refresh_token=secret; measure_locale=en";

function visit(cookie = "", method = "GET", accept = "text/html") {
  return proxy(
    new NextRequest(`${site}/?next=https://other.example`, {
      method,
      headers: { cookie, accept },
    }),
  );
}

function expectRedirect(response: Response, path: string) {
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(site + path);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("vary")).toBe("Accept, Cookie");
}

describe("self-hosted home", () => {
  const fetchSession = jest.fn<typeof fetch>();
  beforeEach(() => {
    jest.replaceProperty(process, "env", {
      ...process.env,
      API_BASE_URL: api,
      NEXT_PUBLIC_IS_CLOUD: "false",
    });
    jest.spyOn(globalThis, "fetch").mockImplementation(fetchSession);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    fetchSession.mockReset();
  });

  it.each(["", "refresh_token=secret"])(
    "leaves sign-in and renewal to the login page without an access token (%s)",
    async (cookie) => {
      expectRedirect(await visit(cookie), "/auth/login");
      expect(fetchSession).not.toHaveBeenCalled();
    },
  );

  it.each(["GET", "HEAD"])(
    "redirects %s directly to the authenticated user's own team",
    async (method) => {
      fetchSession.mockResolvedValue(
        Response.json({ user: { own_team_id: teamId } }),
      );
      expectRedirect(
        await visit(sessionCookies, method, "*/*"),
        `/${teamId}/overview`,
      );
      expect(fetchSession).toHaveBeenCalledWith(
        new URL("/auth/session", api),
        expect.objectContaining({
          headers: { cookie: "access_token=valid" },
          cache: "no-store",
          redirect: "manual",
        }),
      );
    },
  );

  it.each([
    new Response(null, { status: 401 }),
    Response.json({ user: {} }),
    Response.json({ user: { own_team_id: "/other.example" } }),
  ])("falls back to login for an invalid session or team", async (response) => {
    fetchSession.mockResolvedValue(response);
    expectRedirect(await visit(sessionCookies), "/auth/login");
  });

  it("falls back to login when the session check times out", async () => {
    fetchSession.mockRejectedValue(new Error("timeout"));
    expectRedirect(await visit(sessionCookies), "/auth/login");
  });

  it("keeps serving the cloud homepage without checking the session", async () => {
    process.env.NEXT_PUBLIC_IS_CLOUD = "true";
    expect((await visit(sessionCookies)).headers.get("x-middleware-next")).toBe(
      "1",
    );
    expect(fetchSession).not.toHaveBeenCalled();
  });

  it("preserves Markdown, unsupported representations and server actions", async () => {
    const markdown = await visit(sessionCookies, "GET", "text/markdown");
    expect(markdown.headers.get("x-middleware-rewrite")).toContain(
      "/page-md/index",
    );
    expect(
      (await visit(sessionCookies, "GET", "application/json")).status,
    ).toBe(406);
    const action = await visit(sessionCookies, "POST", "text/x-component");
    expect(action.headers.get("x-middleware-next")).toBe("1");
    expect(fetchSession).not.toHaveBeenCalled();
  });
});
