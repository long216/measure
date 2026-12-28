import "@testing-library/jest-dom";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { parseLocale } from "@/app/i18n/locale";
import { LanguageSwitch, LocaleProvider, Message } from "@/app/i18n/provider";
import { translate } from "@/app/i18n/translate";
import {
  formatDateToHumanReadableDate,
  formatIsoDateForDateTimeInputField,
} from "@/app/utils/time_utils";
import {
  logSeverityOptions,
  maskLevelOptions,
} from "@/app/utils/sdk_config_labels";
import DateRangeSelect, {
  DateRange,
  toDateSelection,
} from "@/app/components/date_range_select";
import DropdownSelect, {
  DropdownSelectType,
} from "@/app/components/dropdown_select";

afterEach(() => {
  document.cookie = "measure_locale=; Max-Age=0; Path=/";
});

describe("Console language", () => {
  it("renders Chinese or the explicit preference on the server", () => {
    for (const [cookie, text] of [
      [undefined, "保存"],
      ["en", "Save"],
      ["zh-CN", "保存"],
      ["invalid", "保存"],
    ]) {
      expect(
        renderToString(
          <LocaleProvider initialLocale={parseLocale(cookie)}>
            <Message id="Save" />
          </LocaleProvider>,
        ),
      ).toBe(text);
    }
  });

  it("switches in place without changing filters, draft input, or app names", () => {
    const onChange = jest.fn();
    const selection = toDateSelection({
      dateRange: "Last 24 Hours",
      startDate: null,
      endDate: null,
    })!;
    render(
      <LocaleProvider initialLocale="zh-CN">
        <LanguageSwitch />
        <input aria-label="draft" />
        <DateRangeSelect selection={selection} onChange={onChange} />
        <DropdownSelect
          type={DropdownSelectType.SingleString}
          items={["Save"]}
          initialSelected="Save"
          title=""
        />
      </LocaleProvider>,
    );
    const draft = screen.getByLabelText("draft");
    fireEvent.change(draft, { target: { value: "My app" } });
    expect(screen.getByText("过去 24 小时")).toBeInTheDocument();
    expect(screen.getByText("Save")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Switch to English" }));
    expect(document.cookie).toContain("measure_locale=en");
    expect(screen.getByText("Last 24 Hours")).toBeInTheDocument();
    expect(screen.getByLabelText("draft")).toHaveValue("My app");
    document.cookie = "measure_locale=zh-CN; Path=/";
    fireEvent(window, new Event("focus"));
    expect(screen.getByText("过去 24 小时")).toBeInTheDocument();
    expect(selection.dateRange).toBe(DateRange.Last24Hours);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps SDK values independent of their presentation", () => {
    const tr = translate["zh-CN"];
    expect(
      logSeverityOptions.find((option) => tr(option.label) === "错误")?.value,
    ).toBe("20");
    expect(
      maskLevelOptions.find((option) => tr(option.label) === "仅敏感字段")
        ?.value,
    ).toBe("sensitive_fields_only");
    expect(tr("App {0} has been created", "$& {1}")).toContain("$& {1}");
    expect(tr("A new upstream label")).toBe("A new upstream label");
  });

  it("formats local dates while preserving date input values", () => {
    const iso = "2026-12-24T13:45:00";
    expect(formatDateToHumanReadableDate(iso, "zh-CN")).toBe("2026年12月24日");
    expect(formatDateToHumanReadableDate(iso, "en")).toBe("24 Dec, 2026");
    expect(formatIsoDateForDateTimeInputField(iso)).toBe("2026-12-24T13:45");
  });
});
