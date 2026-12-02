import type { UserRecord } from "@/lib/api";

/**
 * Builds a unique, login-safe email for an employee from their name.
 * Shared by the Employees master page and the Quick Employee popup so both
 * suggest exactly the same address for the same person.
 */
export function makeEmployeeEmail(name: string, accounts: UserRecord[]) {
  const localPart =
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "") || "employee";
  const usedEmails = new Set(accounts.map((account) => account.email.toLowerCase()));
  let candidate = `${localPart}@tanker.local`;
  let suffix = 2;
  while (usedEmails.has(candidate)) {
    candidate = `${localPart}${suffix}@tanker.local`;
    suffix += 1;
  }
  return candidate;
}
