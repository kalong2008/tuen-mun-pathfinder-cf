import { useEffect, useMemo, useRef, useState } from "react";
import { resolveDateRange, type AttendanceGroup, type AttendancePersonGroup } from "./report";

type PresetKey = "this-month" | "last-3-months" | "this-year" | "custom";

type AttendanceRecord = {
  id: string;
  date: string;
  memberName: string;
  status: string;
  leaveReason: string | null;
};

type InvalidAttendanceRow = {
  rowId: string | null;
  reasons: string[];
  rawDate: string;
  rawMemberName: string;
  rawStatus: string;
  rawLeaveReason: string;
};

type AttendanceReport = {
  filters: {
    preset: string | null;
    startDate: string | null;
    endDate: string | null;
  };
  kpis: {
    totalRecords: number;
    uniqueMembers: number;
    leaveCount: number;
    dateRangeLabel: string;
  };
  statusKeys: string[];
  byMonth: AttendanceGroup[];
  byDate: AttendanceGroup[];
  byPerson: AttendancePersonGroup[];
  records: AttendanceRecord[];
  invalidRowCount: number;
  invalidRows: InvalidAttendanceRow[];
};

const PRESET_OPTIONS: Array<{ key: Exclude<PresetKey, "custom">; label: string }> = [
  { key: "this-month", label: "本月" },
  { key: "last-3-months", label: "近三個月" },
  { key: "this-year", label: "今年" },
];

const DEFAULT_STATUS_COLOR = "#64748b";
const STATUS_ORDER = [
  "出席",
  "Present",
  "遲到",
  "Late",
  "請假",
  "Sick Leave",
  "Annual Leave",
  "Absent Leave",
  "缺席",
  "Absent",
] as const;

function getPresetRange(preset: Exclude<PresetKey, "custom">) {
  return resolveDateRange({ preset });
}

function buildRequestUrl(input: {
  preset: PresetKey | null;
  startDate: string;
  endDate: string;
}) {
  const params = new URLSearchParams();
  if (input.preset) params.set("preset", input.preset);
  if (input.startDate) params.set("startDate", input.startDate);
  if (input.endDate) params.set("endDate", input.endDate);
  const query = params.toString();
  return query ? `/api/attendance?${query}` : "/api/attendance";
}

function renderStatusCell(statuses: Record<string, number>, statusKey: string) {
  return statuses[statusKey] ?? 0;
}

function formatPercentage(count: number, total: number) {
  if (total <= 0) return "0.0%";
  return `${((count / total) * 100).toFixed(1)}%`;
}

function formatCountWithPercentage(count: number, total: number) {
  return `${count} (${formatPercentage(count, total)})`;
}

function getStatusOrder(statusKey: string) {
  const explicitIndex = STATUS_ORDER.findIndex(
    (candidate) => candidate.toLowerCase() === statusKey.toLowerCase(),
  );
  return explicitIndex === -1 ? Number.MAX_SAFE_INTEGER : explicitIndex;
}

function sortStatusKeys(statusKeys: string[]) {
  return [...statusKeys].sort((left, right) => {
    const orderDifference = getStatusOrder(left) - getStatusOrder(right);
    if (orderDifference !== 0) return orderDifference;
    return left.localeCompare(right);
  });
}

function getStatusColor(statusKey: string) {
  if (/present|出席/i.test(statusKey)) return "#1b4d3e";
  if (/late|遲到/i.test(statusKey)) return "#b45309";
  if (/absent|缺席/i.test(statusKey)) return "#9f1239";
  if (/\bleave\b/i.test(statusKey) || statusKey.includes("假")) return "#c2410c";
  return DEFAULT_STATUS_COLOR;
}

function StatusChart({
  title,
  groups,
  statusKeys,
  variant = "horizontal",
}: {
  title: string;
  groups: AttendanceGroup[];
  statusKeys: string[];
  variant?: "horizontal" | "stacked-bars";
}) {
  const [hoveredTooltip, setHoveredTooltip] = useState<{
    content: string;
    left: number;
    top: number;
  } | null>(null);

  function showTooltip(content: string, left: number, top: number) {
    setHoveredTooltip({ content, left, top });
  }

  function hideTooltip() {
    setHoveredTooltip(null);
  }

  const legend = (
    <div className="admin-legend">
      {statusKeys.map((statusKey) => (
        <span key={statusKey}>
          <span aria-hidden="true" className="admin-swatch" style={{ background: getStatusColor(statusKey) }} />
          {statusKey}
        </span>
      ))}
    </div>
  );

  if (variant === "stacked-bars") {
    return (
      <div aria-label={`${title} stacked bar chart`} className="admin-chart">
        {hoveredTooltip ? (
          <div
            className="admin-tooltip"
            style={{ left: hoveredTooltip.left, top: hoveredTooltip.top }}
          >
            {hoveredTooltip.content}
          </div>
        ) : null}
        {legend}
        {groups.length === 0 ? (
          <p className="admin-empty">這段日期沒有紀錄。</p>
        ) : (
          <div className="admin-scroll">
            <div className="admin-bars">
              {groups.map((group) => (
                <div key={group.key} className="admin-bar">
                  <div className="admin-bar-track">
                    {statusKeys.map((statusKey) => {
                      const count = renderStatusCell(group.statuses, statusKey);
                      const height = group.total > 0 ? `${(count / group.total) * 100}%` : "0%";
                      return (
                        <div
                          key={statusKey}
                          aria-label={`${group.label} ${statusKey} segment`}
                          style={{ height, background: getStatusColor(statusKey) }}
                          onMouseEnter={(event) =>
                            showTooltip(
                              `${group.label} · ${statusKey}: ${count} (${formatPercentage(count, group.total)})`,
                              event.currentTarget.offsetLeft + event.currentTarget.offsetWidth / 2,
                              event.currentTarget.offsetTop,
                            )
                          }
                          onMouseMove={(event) =>
                            showTooltip(
                              `${group.label} · ${statusKey}: ${count} (${formatPercentage(count, group.total)})`,
                              event.currentTarget.offsetLeft + event.currentTarget.offsetWidth / 2,
                              event.currentTarget.offsetTop,
                            )
                          }
                          onMouseLeave={hideTooltip}
                        />
                      );
                    })}
                  </div>
                  <p>{group.label}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div aria-label={`${title} chart`} className="admin-chart">
      {hoveredTooltip ? (
        <div
          className="admin-tooltip"
          style={{ left: hoveredTooltip.left, top: hoveredTooltip.top }}
        >
          {hoveredTooltip.content}
        </div>
      ) : null}
      {legend}
      {groups.length === 0 ? (
        <p className="admin-empty">這段日期沒有紀錄。</p>
      ) : (
        groups.map((group) => (
          <div key={group.key} aria-label={`${group.label} chart row`} className="admin-row">
            <p className="admin-row-label">{group.label}</p>
            <div className="admin-row-track">
              {statusKeys.map((statusKey) => {
                const count = renderStatusCell(group.statuses, statusKey);
                const width = group.total > 0 ? `${(count / group.total) * 100}%` : "0%";
                return (
                  <div
                    key={statusKey}
                    aria-label={`${group.label} ${statusKey} segment`}
                    style={{ width, background: getStatusColor(statusKey) }}
                    onMouseEnter={(event) =>
                      showTooltip(
                        `${group.label} · ${statusKey}: ${count} (${formatPercentage(count, group.total)})`,
                        event.currentTarget.offsetLeft + event.currentTarget.offsetWidth / 2,
                        event.currentTarget.offsetTop,
                      )
                    }
                    onMouseMove={(event) =>
                      showTooltip(
                        `${group.label} · ${statusKey}: ${count} (${formatPercentage(count, group.total)})`,
                        event.currentTarget.offsetLeft + event.currentTarget.offsetWidth / 2,
                        event.currentTarget.offsetTop,
                      )
                    }
                    onMouseLeave={hideTooltip}
                  />
                );
              })}
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function GroupTable({
  groups,
  statusKeys,
  firstColumnLabel,
}: {
  groups: AttendanceGroup[];
  statusKeys: string[];
  firstColumnLabel: string;
}) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th>{firstColumnLabel}</th>
            <th>合計</th>
            {statusKeys.map((statusKey) => (
              <th key={statusKey}>{statusKey}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.length === 0 ? (
            <tr>
              <td colSpan={statusKeys.length + 2}>這段日期沒有紀錄。</td>
            </tr>
          ) : (
            groups.map((group) => (
              <tr key={group.key}>
                <td>{group.label}</td>
                <td>{group.total}</td>
                {statusKeys.map((statusKey) => (
                  <td key={statusKey}>
                    {formatCountWithPercentage(renderStatusCell(group.statuses, statusKey), group.total)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function PersonTable({
  groups,
  statusKeys,
}: {
  groups: AttendancePersonGroup[];
  statusKeys: string[];
}) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th>隊員</th>
            <th>合計</th>
            {statusKeys.map((statusKey) => (
              <th key={statusKey}>{statusKey}</th>
            ))}
            <th>請假原因</th>
          </tr>
        </thead>
        <tbody>
          {groups.length === 0 ? (
            <tr>
              <td colSpan={statusKeys.length + 3}>這段日期沒有紀錄。</td>
            </tr>
          ) : (
            groups.map((group) => (
              <tr key={group.key}>
                <td>{group.label}</td>
                <td>{group.total}</td>
                {statusKeys.map((statusKey) => (
                  <td key={statusKey}>
                    {formatCountWithPercentage(renderStatusCell(group.statuses, statusKey), group.total)}
                  </td>
                ))}
                <td>{group.leaveReasons.length > 0 ? group.leaveReasons.join("、") : "—"}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function AttendanceDashboard() {
  const [selectedPreset, setSelectedPreset] = useState<PresetKey | null>("this-month");
  const initialRange = useMemo(() => getPresetRange("this-month"), []);
  const [startDate, setStartDate] = useState(initialRange.startDate ?? "");
  const [endDate, setEndDate] = useState(initialRange.endDate ?? "");
  const [report, setReport] = useState<AttendanceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showInvalidRows, setShowInvalidRows] = useState(false);
  const activeRequestIdRef = useRef(0);
  const activeAbortControllerRef = useRef<AbortController | null>(null);

  async function loadReport(input: {
    preset: PresetKey | null;
    startDate: string;
    endDate: string;
  }) {
    const requestId = activeRequestIdRef.current + 1;
    const abortController = new AbortController();
    activeRequestIdRef.current = requestId;
    activeAbortControllerRef.current?.abort();
    activeAbortControllerRef.current = abortController;
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(buildRequestUrl(input), {
        cache: "no-store",
        signal: abortController.signal,
      });
      const payload = (await response.json()) as AttendanceReport | { error?: string };
      if (requestId !== activeRequestIdRef.current) return;

      if (!response.ok) {
        throw new Error(
          "error" in payload && payload.error ? payload.error : "未能載入出席紀錄。",
        );
      }

      const nextReport = payload as AttendanceReport;
      setReport(nextReport);
      setShowInvalidRows(false);
      const nextPreset = nextReport.filters.preset;
      if (
        nextPreset === "this-month" ||
        nextPreset === "last-3-months" ||
        nextPreset === "this-year" ||
        nextPreset === "custom"
      ) {
        setSelectedPreset(nextPreset);
      } else {
        setSelectedPreset(null);
      }
      setStartDate(nextReport.filters.startDate ?? "");
      setEndDate(nextReport.filters.endDate ?? "");
    } catch (caughtError) {
      if (
        abortController.signal.aborted ||
        (caughtError instanceof Error && caughtError.name === "AbortError") ||
        requestId !== activeRequestIdRef.current
      ) {
        return;
      }
      setError(caughtError instanceof Error ? caughtError.message : "未能載入出席紀錄。");
      setReport(null);
    } finally {
      if (requestId === activeRequestIdRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    void loadReport({
      preset: "this-month",
      startDate: initialRange.startDate ?? "",
      endDate: initialRange.endDate ?? "",
    });
    return () => {
      activeAbortControllerRef.current?.abort();
    };
  }, [initialRange]);

  function handlePresetClick(preset: Exclude<PresetKey, "custom">) {
    const range = getPresetRange(preset);
    setSelectedPreset(preset);
    setStartDate(range.startDate ?? "");
    setEndDate(range.endDate ?? "");
  }

  function handleStartDateChange(value: string) {
    setSelectedPreset("custom");
    setStartDate(value);
  }

  function handleEndDateChange(value: string) {
    setSelectedPreset("custom");
    setEndDate(value);
  }

  function handleApplyFilters() {
    void loadReport({ preset: selectedPreset, startDate, endDate });
  }

  const kpiCards = report
    ? [
        { label: "紀錄", value: String(report.kpis.totalRecords) },
        { label: "隊員", value: String(report.kpis.uniqueMembers) },
        { label: "日期範圍", value: report.kpis.dateRangeLabel },
        { label: "請假", value: String(report.kpis.leaveCount) },
      ]
    : [];
  const orderedStatusKeys = report ? sortStatusKeys(report.statusKeys) : [];

  if (loading && !report) {
    return (
      <section className="admin-page">
        <h1>出席紀錄</h1>
        <p className="admin-loading">正在載入出席紀錄…</p>
      </section>
    );
  }

  return (
    <section className="admin-page">
      <h1>出席紀錄</h1>
      <p className="admin-lead">選擇日期範圍，查看每月、每日和每位隊員的出席。</p>

      <div className="admin-panel admin-filters">
        <div className="admin-presets">
          {PRESET_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={selectedPreset === option.key}
              onClick={() => handlePresetClick(option.key)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="admin-filter-row">
          <label>
            開始日期
            <input
              type="date"
              value={startDate}
              onChange={(event) => handleStartDateChange(event.target.value)}
            />
          </label>
          <label>
            結束日期
            <input
              type="date"
              value={endDate}
              onChange={(event) => handleEndDateChange(event.target.value)}
            />
          </label>
          <button type="button" className="admin-btn" onClick={handleApplyFilters}>
            套用
          </button>
        </div>
      </div>

      {loading ? <p className="admin-loading">正在載入出席紀錄…</p> : null}

      {error ? <p className="admin-alert">{error}</p> : null}

      {report?.invalidRowCount ? (
        <section className="admin-note">
          <p>
            已略過 {report.invalidRowCount} 筆無效出席紀錄。
          </p>
          {report.invalidRows.length > 0 ? (
            <div className="admin-actions">
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                onClick={() => setShowInvalidRows((current) => !current)}
              >
                {showInvalidRows ? "隱藏略過的資料" : "查看略過的資料"}
              </button>
            </div>
          ) : null}
          {showInvalidRows && report.invalidRows.length > 0 ? (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    {["列編號", "略過原因", "原始日期", "原始隊員", "原始狀態", "原始請假原因"].map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.invalidRows.map((row, index) => (
                    <tr key={`${row.rowId ?? "missing-row-id"}-${index}`}>
                      <td>{row.rowId ?? "—"}</td>
                      <td>{row.reasons.join("、")}</td>
                      <td>{row.rawDate || "—"}</td>
                      <td>{row.rawMemberName || "—"}</td>
                      <td>{row.rawStatus || "—"}</td>
                      <td>{row.rawLeaveReason || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {report ? (
        <>
          <ul className="admin-summary">
            {kpiCards.map((card) => (
              <li key={card.label}>
                <span>{card.label}</span>
                <strong>{card.value}</strong>
              </li>
            ))}
          </ul>

          <section className="admin-section">
            <h2>按月份</h2>
            <StatusChart title="按月份" groups={report.byMonth} statusKeys={orderedStatusKeys} variant="stacked-bars" />
            <GroupTable groups={report.byMonth} statusKeys={orderedStatusKeys} firstColumnLabel="月份" />
          </section>

          <section className="admin-section">
            <h2>按日期</h2>
            <StatusChart title="按日期" groups={report.byDate} statusKeys={orderedStatusKeys} variant="stacked-bars" />
            <GroupTable groups={report.byDate} statusKeys={orderedStatusKeys} firstColumnLabel="日期" />
          </section>

          <section className="admin-section">
            <h2>按隊員</h2>
            <StatusChart title="按隊員" groups={report.byPerson} statusKeys={orderedStatusKeys} />
            <PersonTable groups={report.byPerson} statusKeys={orderedStatusKeys} />
          </section>

          <section className="admin-section">
            <h2>原始紀錄</h2>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    {["日期", "隊員", "狀態", "請假原因"].map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.records.length === 0 ? (
                    <tr>
                      <td colSpan={4}>這段日期沒有紀錄。</td>
                    </tr>
                  ) : (
                    report.records.map((record) => (
                      <tr key={record.id}>
                        <td>{record.date}</td>
                        <td>{record.memberName}</td>
                        <td>{record.status}</td>
                        <td>{record.leaveReason ?? "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </section>
  );
}
