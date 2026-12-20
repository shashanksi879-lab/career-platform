export type ApplicationStatus =
  | "Saved"
  | "Applied"
  | "Under Review"
  | "Shortlisted"
  | "Assessment"
  | "Interview"
  | "Selected"
  | "Rejected";

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  "Saved",
  "Applied",
  "Under Review",
  "Shortlisted",
  "Assessment",
  "Interview",
  "Selected",
  "Rejected",
];

export interface ApplicationRecord {
  id: string;
  user_id: string;
  title: string;
  company: string;
  location: string | null;
  salary: string | null;
  currency: string | null;
  job_type: string | null;
  platform: string | null;
  apply_link: string | null;
  status: ApplicationStatus;
  deadline: string | null;
  interview_date: string | null;
  notes: string | null;
  source: string | null;
  created_at: string;
}
