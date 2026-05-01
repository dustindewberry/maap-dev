export type SponsorListDelegate = {
  id: string;
  conference_delegate_id: string;
  first_name: string;
  last_name: string;
  email: string;
  title: string;
  phone: string;
  conference_status: string;
  headshot_url: string | null;
  company: { id: string; name: string; company_type: string } | null;
  track: { id: string; name: string; order: number } | null;
  naw_information?: Array<{ payload?: Record<string, unknown> }>;
  industries?: string[];
};

export type DelegateData = {
  companyRevenue: string | null;
  companySize: string | null;
  industries: string[];
  timeline: string | null;
  reportsCount: string | null;
  reportsTo: string | null;
  totalBudget: string | null;
  projectDescription: string | null;
  deptObjectives: string | null;
};
