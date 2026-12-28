import "@testing-library/jest-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";
import DocsLayout from "@/app/docs/layout";
import AskAI from "@/app/docs/components/ai/ask_ai";
import { LanguageSwitch, LocaleProvider } from "@/app/i18n/provider";
import { reloadDocument } from "@/app/i18n/docs_reload";
import type { Locale } from "@/app/i18n/locale";

const mockSend = jest.fn();
let mockStatus = "ready";
jest.mock("@/app/i18n/docs_reload", () => ({ reloadDocument: jest.fn() }));

// Keep messages local to the hook instance, just as the SDK does. A mock
// with module-level messages would hide a remount of the chat provider.
jest.mock("@ai-sdk/react", () => ({
  useChat() {
    const { useState } = jest.requireActual<typeof import("react")>("react");
    const [messages, setMessages] = useState<object[]>([]);
    return {
      status: mockStatus,
      messages,
      setMessages,
      sendMessage: (message: object) => {
        mockSend();
        setMessages([
          ...messages,
          { ...message, id: String(messages.length) },
          {
            role: "assistant",
            id: String(messages.length + 1),
            parts: [
              { type: "text", text: "配置步骤" },
              { type: "tool-search", output: ["private-search-output"] },
            ],
          },
        ]);
      },
    };
  },
}));
jest.mock("ai", () => ({ DefaultChatTransport: jest.fn() }));
jest.mock("@/app/docs/components/ai/markdown", () => ({
  Markdown: ({ text }: { text: string }) => text,
}));

function article(
  slug: string,
  locale: Locale = "zh-CN",
  languageSwitch = false,
) {
  return (
    <LocaleProvider initialLocale={locale} docs>
      <DocsLayout>
        {languageSwitch && <LanguageSwitch />}
        <AskAI key={slug} />
      </DocsLayout>
    </LocaleProvider>
  );
}

describe("documentation chat", () => {
  beforeAll(() => {
    global.ResizeObserver = jest.fn(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn(),
    }));
    HTMLElement.prototype.scrollTo = jest.fn();
  });

  // jsdom may not install fetch or Response. The probe reads only res.ok.
  const originalFetch = global.fetch;
  function mockProbe(ok: boolean) {
    const probe = jest.fn().mockResolvedValue({ ok });
    global.fetch = probe;
    return probe;
  }
  afterEach(() => {
    global.fetch = originalFetch;
    document.cookie = "measure_locale=; Max-Age=0; Path=/";
    window.history.replaceState(null, "", "/");
    sessionStorage.clear();
    mockStatus = "ready";
    jest.restoreAllMocks();
  });

  async function startChat() {
    const trigger = await screen.findByRole("button", { name: "询问 AI" });
    fireEvent.click(trigger);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "如何配置？" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByText("如何配置？")).toBeInTheDocument();
    return trigger;
  }

  it("keeps an open conversation when the article layout remounts", async () => {
    const probe = mockProbe(true);
    const { rerender } = render(article("hosting"));
    const trigger = await startChat();

    rerender(article("logs"));
    expect(trigger).not.toBeInTheDocument();
    expect(screen.getByText("如何配置？")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "清空对话" }),
    ).toBeInTheDocument();
    expect(probe).toHaveBeenCalledTimes(1);
    expect(probe).toHaveBeenCalledWith("/docs/chat", { method: "GET" });
  });

  it.each(["focus", "switch"])(
    "hands off visible text once on a language change via %s",
    async (source) => {
      mockProbe(true);
      const { unmount } = render(article("hosting", "zh-CN", true));
      await startChat();
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "草稿" },
      });
      expect(JSON.stringify(sessionStorage)).not.toContain("配置步骤");
      if (source === "focus") {
        document.cookie = "measure_locale=en; Path=/";
        fireEvent(window, new Event("focus"));
      } else {
        fireEvent.click(
          screen.getByRole("button", { name: "Switch to English" }),
        );
      }
      expect(reloadDocument).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(sessionStorage)).not.toMatch(
        /private-search-output|localhost/,
      );
      unmount();

      render(article("hosting", "en"));
      expect(await screen.findByRole("textbox")).toHaveValue("草稿");
      expect(screen.getByText("如何配置？")).toBeInTheDocument();
      expect(screen.getByText("配置步骤")).toBeInTheDocument();
      expect(mockSend).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(sessionStorage)).not.toContain("配置步骤");
      fireEvent.click(screen.getByRole("button", { name: "Clear Chat" }));
      expect(screen.queryByText("配置步骤")).not.toBeInTheDocument();
      expect(screen.getByRole("textbox")).toHaveValue("");
      expect(sessionStorage).toHaveLength(0);
    },
  );

  it.each(["en", "zh-CN"])(
    "waits for streaming, then honors the latest %s cookie",
    async (latest) => {
      mockProbe(true);
      const { rerender } = render(article("hosting"));
      await startChat();
      mockStatus = "streaming";
      rerender(article("hosting"));
      document.cookie = "measure_locale=en; Path=/";
      fireEvent(window, new Event("focus"));
      expect(reloadDocument).not.toHaveBeenCalled();
      expect(sessionStorage).toHaveLength(0);
      document.cookie = `measure_locale=${latest}; Path=/`;
      mockStatus = "ready";
      rerender(article("hosting"));
      if (latest === "en") {
        expect(reloadDocument).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(sessionStorage)).toContain("配置步骤");
      } else {
        expect(reloadDocument).not.toHaveBeenCalled();
        expect(sessionStorage).toHaveLength(0);
      }
    },
  );

  it("discards a pending language handoff if another document opens instead", async () => {
    mockProbe(true);
    window.history.replaceState(null, "", "/docs/hosting");
    const { unmount } = render(article("hosting"));
    await startChat();
    document.cookie = "measure_locale=en; Path=/";
    fireEvent(window, new Event("focus"));
    expect(JSON.stringify(sessionStorage)).toContain("配置步骤");
    unmount();
    window.history.replaceState(null, "", "/docs/logs");
    render(article("logs", "en"));
    fireEvent.click(await screen.findByRole("button", { name: "Ask AI" }));
    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(screen.queryByText("配置步骤")).not.toBeInTheDocument();
    expect(sessionStorage).toHaveLength(0);
  });

  it("retains only the draft on ordinary refresh", async () => {
    mockProbe(true);
    const { unmount } = render(article("hosting"));
    await startChat();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "草稿" },
    });
    unmount();
    render(article("hosting"));
    fireEvent.click(await screen.findByRole("button", { name: "询问 AI" }));
    expect(screen.getByRole("textbox")).toHaveValue("草稿");
    expect(screen.queryByText("配置步骤")).not.toBeInTheDocument();
  });

  it("keeps messages without a focus prompt when storage is unavailable", async () => {
    mockProbe(true);
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(article("hosting", "zh-CN", true));
    await startChat();
    document.cookie = "measure_locale=en; Path=/";
    fireEvent(window, new Event("focus"));
    fireEvent(window, new Event("pageshow"));
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Switch to English" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(reloadDocument).not.toHaveBeenCalled();
    expect(screen.getByText("配置步骤")).toBeInTheDocument();
  });

  it("keeps chat and its shortcut disabled without a configured key", async () => {
    const probe = mockProbe(false);
    const { rerender } = render(article("hosting"));
    await act(async () => {
      await probe.mock.results[0].value;
    });
    rerender(article("logs"));
    fireEvent.keyDown(window, { key: "/", ctrlKey: true });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(probe).toHaveBeenCalledTimes(1);
  });
});
