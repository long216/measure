import { LanguageSwitch } from "@/app/i18n/provider";

// Login and consent pages depend on the current request.
export const dynamic = "auto";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="absolute top-3 right-3 z-10">
        <LanguageSwitch />
      </div>
      {children}
    </>
  );
}
