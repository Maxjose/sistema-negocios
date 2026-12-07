export type TeamMember = {
  id: string;
  full_name: string;
  role: "owner" | "seller";
  status: "active" | "inactive";
  can_discount: boolean;
  can_credit: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
};
