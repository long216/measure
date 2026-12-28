import type { ReactNode } from "react";
import { AISearch } from "./components/ai/search";

// The locale layout owns the sidebar and panel. Keep the conversation
// available to all articles throughout the docs section.
export default function DocsLayout({ children }: { children: ReactNode }) {
  return <AISearch>{children}</AISearch>;
}
