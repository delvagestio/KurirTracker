export type DetectedIdentityKind =
  "email" | "phone" | "employeeId" | "username" | null;

export function detectIdentityKind(raw: string): DetectedIdentityKind {
  const val = raw.trim();
  if (!val) return null;
  if (val.includes("@")) return "email";
  const digitsOnly = val.replace(/[\s\-+()]/g, "");
  if (
    /^(08|628|\+?62)[0-9]{6,14}$/.test(digitsOnly) ||
    /^[0-9]{9,15}$/.test(digitsOnly)
  ) {
    return "phone";
  }
  if (/^[A-Za-z]{2,5}-[0-9]{2,6}$/i.test(val)) {
    return "employeeId";
  }
  return "username";
}

export const IDENTITY_KIND_LABEL: Record<
  Exclude<DetectedIdentityKind, null>,
  string
> = {
  email: "Email",
  phone: "No. HP",
  employeeId: "ID Karyawan",
  username: "Username",
};
