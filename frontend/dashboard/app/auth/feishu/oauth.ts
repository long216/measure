import { NextResponse } from "next/server";

// Each browser tab may have its own authorization in progress.
export function bindingCookie(state: string | null) {
  if (!state || !/^[A-Za-z0-9_-]{32,256}$/.test(state)) return null;
  return {
    name: `feishu_login_${state}`,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/auth/callback/feishu",
  };
}

export function redirectTo(path: string) {
  const response = NextResponse.redirect(
    new URL(path, process.env.NEXT_PUBLIC_SITE_URL),
    303,
  );
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export function loginFailure(denied = false) {
  const error = denied
    ? "Please contact your administrator to check Feishu app access and your email address in the directory."
    : "Feishu sign-in failed. Please try again.";
  return redirectTo("/auth/login?" + new URLSearchParams({ error }));
}

export function feishuPost(path: string, data: object) {
  return postOAuth(`${process.env.API_BASE_URL}/auth/feishu${path}`, data);
}

export function postOAuth(url: string, data?: object) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: data && JSON.stringify(data),
    cache: "no-store",
    redirect: "error",
  });
}
