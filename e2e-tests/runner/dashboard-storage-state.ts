export function dashboardStorageState(auth: {
  accessToken: string;
  refreshToken: string;
}) {
  const cookieBase = {
    domain: "localhost",
    path: "/",
    expires: -1,
    httpOnly: false,
    secure: false,
    sameSite: "Lax" as const,
  };
  return {
    cookies: [
      { name: "access_token", value: auth.accessToken, ...cookieBase },
      { name: "refresh_token", value: auth.refreshToken, ...cookieBase },
      // App creation and the dashboard specs both use English UI locators.
      { name: "measure_locale", value: "en", ...cookieBase },
    ],
    origins: [],
  };
}
