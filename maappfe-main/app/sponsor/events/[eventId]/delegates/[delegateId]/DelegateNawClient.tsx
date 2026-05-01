"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/apiFetch";
import { useSponsorEventData } from "../../EventDataContext";

type NawInfo = {
  id: string;
  conference: string;
  source: string;
  payload: Record<string, unknown>;
};

type LoadedDelegate = {
  id: string;
  first_name: string;
  last_name: string;
  title: string;
  email: string;
  phone: string;
  headshot_url: string | null;
  company: { name: string } | null;
  naw_information: NawInfo[];
};

function getString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function getFirstNonEmpty(...vals: unknown[]): string {
  for (const v of vals) {
    if (v !== null && v !== undefined && String(v).trim() !== "") return String(v);
  }
  return "";
}

function GradePill({ grade }: { grade: string }) {
  const g = (grade || "").toUpperCase();
  const cls =
    g === "A"
      ? "bg-green-50 text-green-700 ring-green-600/20"
      : g === "B"
        ? "bg-blue-50 text-blue-700 ring-blue-600/20"
        : g === "C"
          ? "bg-yellow-50 text-yellow-700 ring-yellow-600/20"
          : g === "D"
            ? "bg-orange-50 text-orange-700 ring-orange-600/20"
            : "bg-gray-50 text-gray-700 ring-gray-600/20";

  return (
    <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs ring-1 ring-inset ${cls}`}>
      {g || "—"}
    </span>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <div className="text-sm font-semibold text-gray-900 uppercase tracking-wide">{children}</div>;
}

function QuestionAnswerTable({ items }: { items: { question: string; answer: ReactNode }[] }) {
  if (items.length === 0) return null;

  return (
    <div className="w-full" style={{ display: "grid", gridTemplateColumns: "50% 50%", gap: "4px" }}>
      <div
        className="text-left text-sm font-semibold text-gray-900"
        style={{ backgroundColor: "#EDEEF1", padding: "16px 12px" }}
      >
        Question
      </div>
      <div
        className="text-left text-sm font-semibold text-gray-900"
        style={{ backgroundColor: "#EDEEF1", padding: "16px 12px" }}
      >
        Response
      </div>
      {items.map((item, idx) => [
        <div
          key={`q-${idx}`}
          className="text-sm text-gray-900"
          style={{ border: "1px solid #EDEEF1", backgroundColor: "#F7F8F8", padding: "16px 12px" }}
        >
          {item.question}
        </div>,
        <div
          key={`a-${idx}`}
          className="text-sm text-gray-700 whitespace-pre-line"
          style={{ border: "1px solid #EDEEF1", backgroundColor: "#FFF", padding: "16px 12px" }}
        >
          {typeof item.answer === "string" || typeof item.answer === "number"
            ? item.answer || "—"
            : item.answer}
        </div>,
      ])}
    </div>
  );
}

function mapDelegateProfile(raw: unknown, fallbackId: string): LoadedDelegate | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const companyRaw =
    row.company && typeof row.company === "object" ? (row.company as Record<string, unknown>) : null;

  const nawInformation = Array.isArray(row.naw_information)
    ? row.naw_information
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map((item) => ({
        id: getString(item.id),
        conference: getString(item.conference),
        source: getString(item.source),
        payload:
          item.payload && typeof item.payload === "object"
            ? (item.payload as Record<string, unknown>)
            : {},
      }))
    : [];

  return {
    id: getString(row.delegate_id) || getString(row.id) || fallbackId,
    first_name: getString(row.first_name),
    last_name: getString(row.last_name),
    title: getString(row.title),
    email: getString(row.email),
    phone: getString(row.phone),
    headshot_url: getString(row.headshot_url) || null,
    company: companyRaw
      ? { name: getString(companyRaw.name) || getString(row.company_name) }
      : getString(row.company_name)
        ? { name: getString(row.company_name) }
        : null,
    naw_information: nawInformation,
  };
}

export default function DelegateNawClient({
  eventId,
  delegateId,
}: {
  eventId: string;
  delegateId: string;
}) {
  const { event, loading: eventLoading, error: eventError } = useSponsorEventData();  

  const [delegate, setDelegate] = useState<LoadedDelegate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadDelegate = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch(`/api/sponsor/events/${eventId}/delegates/${delegateId}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          const detail =
            typeof data === "object" && data && "detail" in data ? getString(data.detail) : "";
          throw new Error(detail || "Failed to load delegate profile");
        }
        const data = await res.json().catch(() => null);
        const mapped = mapDelegateProfile(data, delegateId);
        if (!mapped) throw new Error("Invalid delegate profile payload");
        setDelegate(mapped);
      } catch (e: unknown) {
        setDelegate(null);
        setError(e instanceof Error ? e.message : "Error loading delegate profile");
      } finally {
        setLoading(false);
      }
    };
    loadDelegate();
  }, [eventId, delegateId]);

  const naw = useMemo(() => delegate?.naw_information?.[0] ?? null, [delegate]);
  const p = (naw?.payload ?? {}) as Record<string, unknown>;

  const companyName = delegate?.company?.name || "—";
  const personName = `${delegate?.first_name ?? ""} ${delegate?.last_name ?? ""}`.trim() || "—";
  const title = delegate?.title || "";
  const headshot = delegate?.headshot_url || getString(p.Headshot__c) || "";
  const linkedIn = getString(p.LinkedIn_Link__c) || "";
  const linkedInUsername = useMemo(() => {
    if (!linkedIn) return "";
    const match = linkedIn.match(/linkedin\.com\/in\/([^/?]+)/);
    return match ? match[1] : "";
  }, [linkedIn]);
  const personalBio = getFirstNonEmpty(p.Personal_Bio_Long__c, "");
  const companyBio = getFirstNonEmpty(p.Bio_Company__c, "");
  const companyLogo = getString(p.Company_Logo__c) || "";

  const deptObjectives = getString(p.Key_Dept_Objectives_Long__c) || "";
  const techStack = getString(p.Technology_Stack_Long__c) || "";
  const reportsTo = getString(p.Who_do_you_report_to__c) || "";
  const reportsCount = getString(p.Reports_Long__c) || "";
  const totalBudget = getString(p.Delegate_Total_Budget__c) || "";

  const projectDescription = getString(p.Project_Description_Long__c) || "";
  const salesRecommendations = getString(p.Sales_Recommendations_Long__c) || "";
  const timeline = getString(p.Project_Timeline_Long__c) || "";
  const companyRevenue = getString(p.Members_Long__c) || "";

  const priorityQuestionMap = event?.priority_question_map ?? {};

  function getPriorityNumber(key: string) {
    const match = key.match(/^Priority_(\d+)__c$/);
    return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
  }

  const priorityItems = useMemo(() => {
    const allKeys = Array.from(
      new Set([
        ...Object.keys(priorityQuestionMap),
        ...Object.keys(p ?? {}),
      ])
    )
      .filter((key) => /^Priority_\d+__c$/.test(key))
      .sort((a, b) => getPriorityNumber(a) - getPriorityNumber(b));

    return allKeys
      .filter((key) => {
        const value = p[key];
        return value !== null && value !== undefined && String(value).trim() !== "";
      })
      .map((key) => ({
        question:
          priorityQuestionMap[key] ??
          `Priority ${getPriorityNumber(key)}`,
        grade: String(p[key]),
      }));
  }, [p, priorityQuestionMap]);

  const isEventPassed = useMemo(() => {
    if (!event?.end_date) return false;
    const end = new Date(event.end_date);
    if (Number.isNaN(end.getTime())) return false;
    end.setHours(23, 59, 59, 999);
    return Date.now() > end.getTime();
  }, [event?.end_date]);

  if (eventLoading || loading) return <div className="text-sm text-gray-500">Loading…</div>;
  if (eventError) return <div className="text-sm text-red-600">{eventError}</div>;
  if (error) return <div className="text-sm text-red-600">{error}</div>;
  if (!delegate) return <div className="text-sm text-gray-500">Delegate not found.</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href={`/sponsor/events/${eventId}/delegates`}
          className="text-sm text-blue-700 hover:underline"
        >
          ← Back to Delegates
        </Link>
        <button
          type="button"
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0D5EBF] bg-white border border-[#0D5EBF] rounded-full hover:bg-gray-50 transition-colors"
          onClick={() => {
            console.log("Download NAW report");
          }}
        >
          Download Profile
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
            <path d="M0.625 12.375C0.970178 12.375 1.25 12.6549 1.25 13L1.25 16.125C1.25 16.8154 1.80964 17.375 2.5 17.375L17.5 17.375C18.1904 17.375 18.75 16.8154 18.75 16.125V13C18.75 12.6549 19.0298 12.375 19.375 12.375C19.7202 12.375 20 12.6549 20 13V16.125C20 17.5057 18.8807 18.625 17.5 18.625L2.5 18.625C1.11929 18.625 0 17.5057 0 16.125L0 13C0 12.6549 0.279822 12.375 0.625 12.375Z" fill="#0D5EBF"/>
            <path d="M9.55806 14.8169C9.80214 15.061 10.1979 15.061 10.4419 14.8169L14.1919 11.0669C14.436 10.8229 14.436 10.4271 14.1919 10.1831C13.9479 9.93898 13.5521 9.93898 13.3081 10.1831L10.625 12.8661L10.625 1.875C10.625 1.52982 10.3452 1.25 10 1.25C9.65482 1.25 9.375 1.52982 9.375 1.875L9.375 12.8661L6.69194 10.1831C6.44786 9.93898 6.05214 9.93898 5.80806 10.1831C5.56398 10.4271 5.56398 10.8229 5.80806 11.0669L9.55806 14.8169Z" fill="#0D5EBF"/>
          </svg>
        </button>
      </div>

      <div className="text-2xl font-semibold text-gray-900 mb-6">
        {personName}
        {companyName ? `, ${companyName}` : ""}
      </div>

      <div className="rounded-2xl bg-white p-6">
        <div className="flex flex-col items-center gap-4 md:flex-row md:items-start md:gap-6">
          {/* Avatar column */}
          <div className="flex w-full shrink-0 flex-col items-center gap-4 md:w-[200px]">
            <div
              className="shrink-0 overflow-hidden rounded-full bg-gray-100 ring-1 ring-gray-200 flex items-center justify-center"
              style={{ width: "200px", height: "200px" }}
            >
              {headshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={headshot} alt={personName} className="h-full w-full object-cover" />
              ) : (
                <span className="text-sm font-semibold text-gray-600">No photo</span>
              )}
            </div>
          </div>

          <div className="min-w-0 w-full flex-1">
            <div className="mb-3 text-center md:text-left">
              <div className="text-lg font-semibold text-gray-900">
                {personName}
                {title ? `, ${title}` : ""}
              </div>
            </div>

        <div className="min-w-0">
          <div className="mt-3">
            {isEventPassed && delegate.phone && (
              <div className="text-sm">
                <a
                  className="flex items-center gap-2 font-semibold"
                  style={{ color: "#4A4E5A" }}
                  href={`tel:${delegate.phone}`}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M5.48081 1.99274C5.10515 1.50974 4.39117 1.46529 3.95851 1.89796L2.40762 3.44884C1.68241 4.17406 1.4158 5.20148 1.73265 6.1027C3.00506 9.72185 5.08823 13.1201 7.98408 16.0159C10.8799 18.9118 14.2781 20.9949 17.8973 22.2673C18.7985 22.5842 19.8259 22.3176 20.5512 21.5924L22.102 20.0415C22.5347 19.6088 22.4903 18.8949 22.0073 18.5192L18.548 15.8286C18.3012 15.6367 17.98 15.5689 17.6767 15.6447L14.3931 16.4656C13.5012 16.6886 12.5577 16.4273 11.9077 15.7772L8.22281 12.0923C7.57274 11.4423 7.31141 10.4988 7.53438 9.60689L8.35528 6.32329C8.43109 6.02004 8.36328 5.69876 8.17137 5.45202L5.48081 1.99274ZM2.82716 0.766614C3.94033 -0.346558 5.77724 -0.232196 6.74375 1.01045L9.4343 4.46974C9.92805 5.10456 10.1025 5.93113 9.90747 6.71134L9.08657 9.99494C8.99991 10.3416 9.10148 10.7083 9.35415 10.961L13.039 14.6459C13.2917 14.8985 13.6584 15.0001 14.0051 14.9134L17.2887 14.0925C18.0689 13.8975 18.8954 14.072 19.5303 14.5657L22.9895 17.2563C24.2322 18.2228 24.3466 20.0597 23.2334 21.1728L21.6825 22.7237C20.5729 23.8333 18.9133 24.3205 17.3666 23.7767C13.5263 22.4266 9.92158 20.2161 6.85273 17.1473C3.78389 14.0784 1.57342 10.4737 0.223257 6.63337C-0.320524 5.08669 0.166695 3.42708 1.27627 2.3175L2.82716 0.766614Z"
                      fill="#4A4E5A"
                    />
                  </svg>
                  {delegate.phone}
                </a>
              </div>
            )}

            {isEventPassed && delegate.email && (
              <div className="text-sm" style={{ marginTop: "14px" }}>
                <a
                  className="flex items-center gap-2 font-semibold hover:underline"
                  style={{ color: "#4A4E5A" }}
                  href={`mailto:${delegate.email}`}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M0 6C0 4.34315 1.34315 3 3 3H21C22.6569 3 24 4.34315 24 6V18C24 19.6569 22.6569 21 21 21H3C1.34315 21 0 19.6569 0 18V6ZM3 4.5C2.17157 4.5 1.5 5.17157 1.5 6V6.32536L12 12.6254L22.5 6.32536V6C22.5 5.17157 21.8284 4.5 21 4.5H3ZM22.5 8.07464L15.4379 12.3119L22.5 16.6578V8.07464ZM22.4494 18.3879L13.9887 13.1814L12 14.3746L10.0113 13.1814L1.55065 18.3879C1.72162 19.0283 2.30573 19.5 3 19.5H21C21.6943 19.5 22.2784 19.0283 22.4494 18.3879ZM1.5 16.6578L8.56211 12.3119L1.5 8.07464V16.6578Z"
                      fill="#4A4E5A"
                    />
                  </svg>
                  {delegate.email}
                </a>
              </div>
            )}

            {isEventPassed && linkedIn && (
              <div className="text-sm" style={{ marginTop: "14px" }}>
                <a
                  className="flex items-center gap-2 font-semibold hover:underline"
                  style={{ color: "#4A4E5A" }}
                  href={linkedIn}
                  target="_blank"
                  rel="noreferrer"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M0 1.71921C0 0.76997 0.789019 0 1.76237 0H22.2376C23.2109 0 24 0.769972 24 1.71921V22.2808C24 23.2303 23.2109 24 22.2376 24L1.76237 24C0.789019 24 0 23.2303 0 22.2808V1.71921ZM7.41507 20.0905V9.25314H3.81294V20.0905H7.41507ZM5.61399 7.77349C6.87012 7.77349 7.65196 6.9413 7.65196 5.90131C7.62855 4.8379 6.87013 4.02881 5.63782 4.02881C4.40564 4.02881 3.6 4.8379 3.6 5.90131C3.6 6.9413 4.38167 7.77349 5.59051 7.77349H5.61399ZM12.9771 20.0905V14.0385C12.9771 13.7146 13.0005 13.391 13.0956 13.1594C13.356 12.5123 13.9487 11.8421 14.9438 11.8421C16.2473 11.8421 16.7687 12.8359 16.7687 14.2928V20.0905H20.3705V13.8765C20.3705 10.5478 18.5934 8.99884 16.2235 8.99884C14.3127 8.99884 13.4559 10.049 12.9772 10.7875V10.8248H12.9531C12.9611 10.8125 12.9691 10.8 12.9772 10.7875V9.25314H9.3751C9.42237 10.27 9.3751 20.0905 9.3751 20.0905H12.9771Z"
                      fill="#4A4E5A"
                    />
                  </svg>
                  {linkedInUsername ? `@${linkedInUsername}` : "LinkedIn profile"}
                </a>
              </div>
            )}

            {personalBio && (
              <p className="mt-3 text-sm text-gray-700 whitespace-pre-line">{personalBio}</p>
            )}
          </div>

          {companyBio && (
            <div className="mt-3">
              <div className="flex items-start gap-4 mb-4">
                <div className="flex items-center gap-4">
                  <div className=" overflow-hidden flex items-center justify-center shrink-0">
                    {companyLogo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={companyLogo}
                        alt={`${companyName} logo`}
                        className="h-full w-full rounded-full object-contain"
                        style={{ maxWidth: "50px", maxHeight: "50px" }}
                      />
                    ) : (
                      <span className="text-sm font-semibold text-gray-600">No logo</span>
                    )}
                  </div>
                  <div className="text-2xl font-semibold text-gray-900">{companyName}</div>
                </div>
              </div>
              <p className="min-w-0 text-sm text-gray-700 whitespace-pre-line">{companyBio}</p>
            </div>
          )}
        </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6">
        <div className="rounded-2xl bg-white p-6">
          <SectionTitle>Department Breakdown</SectionTitle>
          <div className="mt-4" style={{ gap: "4px" }}>
            <QuestionAnswerTable
              items={[
                { question: "Key departmental objectives (next 6–12 months)", answer: deptObjectives },
                { question: "Current technology stack", answer: techStack },
                { question: "How many people report to you", answer: reportsCount },
                { question: "Who do you report to", answer: reportsTo },
                { question: "Total budget (next 12 months)", answer: totalBudget },
              ].filter((item) => item.answer)}
            />
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6">
          <SectionTitle>Project Insights</SectionTitle>
          <div className="mt-4" style={{ gap: "4px" }}>
            <QuestionAnswerTable
              items={[
                { question: "Project / initiative description", answer: projectDescription },
                { question: "What 3rd parties are you hoping to meet with", answer: salesRecommendations },
                { question: "Timeline for implementation", answer: timeline },
                { question: "Company metrics (as provided)", answer: companyRevenue },
              ].filter((item) => item.answer)}
            />
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-6">
        <SectionTitle>Strategic importance in the next 12 months</SectionTitle>
        <div className="mt-2 text-sm text-gray-600">
          Grades are taken from the NAW payload fields matching Priority_N__c.
        </div>

        <div className="mt-4" style={{ gap: "4px" }}>
          {priorityItems.length === 0 ? (
            <div className="text-sm text-gray-500">No priority grades found.</div>
          ) : (
            <QuestionAnswerTable
              items={priorityItems.map((it) => ({
                question: it.question,
                answer: <GradePill grade={it.grade} />,
              }))}
            />
          )}
        </div>
      </div>
    </div>
  );
}
