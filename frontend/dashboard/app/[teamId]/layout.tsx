import DashboardLayout from "./dashboard_layout";

// Read the preference cookie on each request, including the sandbox.
export const dynamic = "auto";
export const revalidate = 0;

export default function TeamLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DashboardLayout>{children}</DashboardLayout>;
}
