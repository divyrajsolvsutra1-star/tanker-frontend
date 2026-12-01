import { useEffect, useState } from "react";
import CrudModule, { type CrudField } from "@/components/business/CrudModule";
import {
  ApiError,
  createEmployeeAccount,
  getUsers,
  updateUser,
  type UserRecord,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { toast } from "react-toastify";

function makeEmployeeEmail(name: string, accounts: UserRecord[]) {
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

export default function EmployeesPage() {
  const { user } = useAuth();
  const canCreateEmployeeLogin =
    user?.role === "owner_admin" || user?.role === "admin";
  const [accounts, setAccounts] = useState<UserRecord[]>([]);

  useEffect(() => {
    if (!canCreateEmployeeLogin) return;
    let active = true;
    void getUsers()
      .then(({ users }) => {
        if (active) setAccounts(users);
      })
      .catch((error: unknown) => {
        if (active) {
          toast.error(
            error instanceof ApiError
              ? error.message
              : "Could not load employee login accounts.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [canCreateEmployeeLogin]);

  const fields: CrudField[] = [
    { name: "name", label: "Employee Name", required: true },
    {
      name: "mobileNumber",
      label: "Mobile",
      type: "tel",
      inputMode: "numeric",
      maxLength: 10,
      pattern: "[6-9][0-9]{9}",
      validationMessage: "Enter a valid 10-digit mobile number (starting 6-9).",
    },
    { name: "address", label: "Address" },
    ...(canCreateEmployeeLogin
      ? [
          {
            name: "loginEmail",
            label: "Login Email",
            type: "email",
            maxLength: 254,
            formOnly: true,
            autoGenerateFrom: "name",
            generateValue: (name: string) => makeEmployeeEmail(name, accounts),
            getInitialValue: (record: Record<string, unknown>) => {
              const employeeId = String(record._id ?? "");
              return accounts.find((account) => account.employeeId === employeeId)?.email;
            },
          
            
              validate: (
              value: string | number | undefined,
              values: Record<string, string | number>,
              _items: Record<string, unknown>[],
              editingId: string | null,
            ) => {
              const email = String(value ?? "").trim().toLowerCase();
              const password = String(values.temporaryPassword ?? "");
              const currentAccount = accounts.find(
                (account) => account.employeeId === editingId,
              );
              if (!email) {
                if (password) return "Login email is required when setting a password.";
                if (currentAccount) return "A linked employee account must have an email.";
                return null;
              }
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                return "Enter a valid login email address.";
              }
              if (
                accounts.some(
                  (account) =>
                    account.email.toLowerCase() === email &&
                    account.employeeId !== editingId,
                )
              ) {
                return "This email is already used by another account.";
              }
              if (password && values.status === "inactive" && !currentAccount) {
                return "An employee must be active before creating a login.";
              }
              return null;
            },
          },
          {
            name: "temporaryPassword",
            label: "Update Password",
            type: "password",
            minLength: 6,
            maxLength: 128,
            formOnly: true,
          
            validate: (
              value: string | number | undefined,
              values: Record<string, string | number>,
              _items: Record<string, unknown>[],
              editingId: string | null,
            ) => {
              const password = String(value ?? "");
              if (!password) return null;
              if (password.length < 6 || password.length > 128) {
                return "Login password must be between 6 and 128 characters.";
              }
              if (!String(values.loginEmail ?? "").trim()) {
                return "Login email is required when setting a password.";
              }
              const currentAccount = accounts.find(
                (account) => account.employeeId === editingId,
              );
              if (values.status === "inactive" && !currentAccount) {
                return "An employee must be active before creating a login.";
              }
              return null;
            },
          },
        ]
      : []),
    { name: "details", label: "Employee Details" },
    { name: "monthlySalary", label: "Monthly Salary", type: "number", min: 0 },
    {
      name: "status",
      label: "Status",
      options: [
        { value: "active", label: "Active" },
        { value: "inactive", label: "Inactive" },
      ],
    },
  ];

  return (
    <CrudModule
      title="Employees & Washers"
      description="Manage employees, washers and monthly salary setup."
      path="employees"
      module="employees"
      fields={fields}
      onSaved={
        canCreateEmployeeLogin
          ? async (employee, formValues) => {
              const employeeId = String(employee._id ?? "");
              if (!employeeId) {
                throw new Error("The employee record was saved, but its ID was not returned.");
              }
              const email = String(formValues.loginEmail ?? "").trim();
              const temporaryPassword = String(formValues.temporaryPassword ?? "");
              const linkedAccount = accounts.find(
                (account) => account.employeeId === employeeId,
              );

              if (linkedAccount) {
                if (!email) throw new Error("A linked employee account must have an email.");
                const result = await updateUser(linkedAccount.id, {
                  displayName: String(employee.name ?? linkedAccount.displayName),
                  email,
                  ...(temporaryPassword ? { password: temporaryPassword } : {}),
                });
                setAccounts((currentAccounts) =>
                  currentAccounts.map((account) =>
                    account.id === result.user.id ? result.user : account,
                  ),
                );
                return `Login details updated for ${result.user.displayName}.`;
              }

              if (!temporaryPassword) return;
              if (!email) {
                throw new Error("Login email is required when setting a password.");
              }
              const result = await createEmployeeAccount({
                employeeId,
                email,
                temporaryPassword,
              });
              setAccounts((currentAccounts) => [...currentAccounts, result.user]);
              return `Login created for ${result.user.displayName}. Share the password securely.`;
            }
          : undefined
      }
    />
  );
}
