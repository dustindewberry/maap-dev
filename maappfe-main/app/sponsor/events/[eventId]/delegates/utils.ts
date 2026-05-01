import { normalize } from "../../../../admin/lib/utils/list";
import type { DelegateData, SponsorListDelegate } from "./types";

export function fullName(d: SponsorListDelegate) {
  return `${d.first_name ?? ""} ${d.last_name ?? ""}`.trim();
}

export function stripTrackNumbers(trackName: string | null | undefined) {
  if (!trackName) return "";
  return trackName.replace(/\d+/g, "").trim();
}

export function initials(d: SponsorListDelegate) {
  const a = (d.first_name || "").trim()[0] || "";
  const b = (d.last_name || "").trim()[0] || "";
  return (a + b).toUpperCase() || "—";
}

export function getDelegateData(d: SponsorListDelegate): DelegateData {
  const dAny = d as SponsorListDelegate & Record<string, unknown>;
  const naw = d.naw_information?.[0];
  const payload = (naw?.payload ?? {}) as Record<string, unknown>;

  const companyRevenue =
    payload.Members_Long__c || payload.Company_Revenue__c || dAny.company_revenue || null;
  const companySize =
    payload.Company_Size__c || payload.Employees__c || dAny.company_size || null;
  const reportsCount = payload.Reports_Long__c || null;
  const reportsTo = payload.Who_do_you_report_to__c || null;
  const totalBudget = payload.Delegate_Total_Budget__c || null;
  const timeline = payload.Project_Timeline_Long__c || null;
  const projectDescription = payload.Project_Description_Long__c || null;
  const deptObjectives = payload.Key_Dept_Objectives_Long__c || null;

  let industries: string[] = [];
  if (d.industries && Array.isArray(d.industries) && d.industries.length > 0) {
    industries = d.industries;
  } else if (payload.Industry__c) {
    const v = payload.Industry__c;
    industries = Array.isArray(v) ? (v as string[]) : [String(v)];
  } else if (payload.Industries__c) {
    const v = payload.Industries__c;
    industries = Array.isArray(v) ? (v as string[]) : [String(v)];
  }
  industries = industries.filter((ind) => ind && ind.toLowerCase() !== "assembly");

  return {
    companyRevenue: companyRevenue ? String(companyRevenue) : null,
    companySize: companySize ? String(companySize) : null,
    industries,
    timeline: timeline ? String(timeline) : null,
    reportsCount: reportsCount ? String(reportsCount) : null,
    reportsTo: reportsTo ? String(reportsTo) : null,
    totalBudget: totalBudget ? String(totalBudget) : null,
    projectDescription: projectDescription ? String(projectDescription) : null,
    deptObjectives: deptObjectives ? String(deptObjectives) : null,
  };
}

export function mapApiDelegate(raw: Record<string, unknown>): SponsorListDelegate | null {
  const conference_delegate_id =
    (typeof raw.conference_delegate_id === "string" && raw.conference_delegate_id) ||
    (typeof raw.id === "string" && raw.id) ||
    "";
  const delegate_id = typeof raw.delegate_id === "string" ? raw.delegate_id : "";
  if (!conference_delegate_id && !delegate_id) return null;

  const companyRaw =
    raw.company && typeof raw.company === "object" ? (raw.company as Record<string, unknown>) : null;
  const trackRaw =
    raw.track && typeof raw.track === "object" ? (raw.track as Record<string, unknown>) : null;

  let naw_information: SponsorListDelegate["naw_information"];
  if (Array.isArray(raw.naw_information)) {
    naw_information = raw.naw_information
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
      .map((x) => ({
        payload:
          x.payload && typeof x.payload === "object" ? (x.payload as Record<string, unknown>) : {},
      }));
  }

  let industries: string[] | undefined;
  if (Array.isArray(raw.industries)) {
    industries = raw.industries.filter((x): x is string => typeof x === "string");
  }

  return {
    id: delegate_id || conference_delegate_id,
    conference_delegate_id: conference_delegate_id || delegate_id,
    first_name: typeof raw.first_name === "string" ? raw.first_name : "",
    last_name: typeof raw.last_name === "string" ? raw.last_name : "",
    email: typeof raw.email === "string" ? raw.email : "",
    title: typeof raw.title === "string" ? raw.title : "",
    phone: typeof raw.phone === "string" ? raw.phone : "",
    conference_status:
      typeof raw.status === "string"
        ? raw.status
        : typeof raw.conference_status === "string"
          ? raw.conference_status
          : "",
    headshot_url: typeof raw.headshot_url === "string" ? raw.headshot_url : null,
    company: companyRaw
      ? {
          id: String(companyRaw.id ?? ""),
          name: String(companyRaw.name ?? ""),
          company_type: String(companyRaw.company_type ?? ""),
        }
      : typeof raw.company_name === "string"
        ? { id: "", name: raw.company_name, company_type: "" }
        : null,
    track: trackRaw
      ? {
          id: String(trackRaw.id ?? ""),
          name: String(trackRaw.name ?? ""),
          order: typeof trackRaw.order === "number" ? trackRaw.order : 0,
        }
      : typeof raw.track_name === "string"
        ? { id: String(raw.track_id ?? ""), name: raw.track_name, order: 0 }
        : null,
    naw_information,
    industries,
  };
}

export function matchesIndustry(delegate: SponsorListDelegate, industry: string) {
  if (!industry) return true;
  const dAny = delegate as SponsorListDelegate & { industries?: string[] };
  if (dAny.industries && Array.isArray(dAny.industries)) {
    return dAny.industries.some((ind) => normalize(ind) === normalize(industry));
  }
  const delegateIndustry = delegate.company?.company_type || "";
  return normalize(delegateIndustry) === normalize(industry);
}
