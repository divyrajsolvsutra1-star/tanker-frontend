import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpStatsGrid, { type StatItem } from "@/components/common/ErpStatsGrid";
import ErpToolbar from "@/components/common/ErpToolbar";
import ErpDrawer from "@/components/common/ErpDrawer";
import ErpSelect, { type SelectOption } from "@/components/common/ErpSelect";
import ErpStatusBadge from "@/components/common/ErpStatusBadge";
import DataTable from "@/components/common/DataTable";
import IconActionButton from "@/components/common/IconActionButton";
import {
  CheckCircleIcon,
  EyeIcon,
  EyeOffIcon,
  KeyIcon,
  LockIcon,
  PlusIcon,
  XIcon,
} from "@/components/common/Icons";
import {
  activateUserAccount,
  ApiError,
  createEmployeeAccount,
  deleteUserAccount,
  getBusinessResource,
  getRolePermissions,
  getUsers,
  inviteUser,
  resetUserPassword,
  updateUser,
  updateUserRole,
} from "@/lib/api";
import type { RolePermissionSet, UserRecord, UserRole } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { exportToCsv, exportToExcel, printDataDocument, PrintColumn } from "@/lib/export-utils";
import { toast } from "react-toastify";
import { useAutoRefresh } from "@/lib/use-auto-refresh";

type EmployeeAccountOption = {
  _id: string;
  name: string;
  mobileNumber?: string;
  status?: string;
};

function isWorkerRole(roleId: string): boolean {
  return roleId === "washer" || roleId === "washer_employee";
}

export default function UsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeAccountOption[]>([]);
  const [roles, setRoles] = useState<RolePermissionSet[]>([]);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [roleFilterDraft, setRoleFilterDraft] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [statusFilterDraft, setStatusFilterDraft] = useState("all");
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activationUrl, setActivationUrl] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [deleteErrorMessage, setDeleteErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<UserRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [roleUser, setRoleUser] = useState<UserRecord | null>(null);
  const [selectedRole, setSelectedRole] = useState<UserRole>("");
  const [isUpdatingRole, setIsUpdatingRole] = useState(false);
  const [editUser, setEditUser] = useState<UserRecord | null>(null);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editRole, setEditRole] = useState<UserRole>("");
  const [editPassword, setEditPassword] = useState("");
  const [editShowPassword, setEditShowPassword] = useState(false);
  const [editError, setEditError] = useState("");
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [tableDateRange, setTableDateRange] = useState({ from: "", to: "" });
  const [passwordUser, setPasswordUser] = useState<UserRecord | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState("");
  const [resetShowPassword, setResetShowPassword] = useState(false);
  const [resetPasswordError, setResetPasswordError] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [activationUser, setActivationUser] = useState<UserRecord | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [activationShowPassword, setActivationShowPassword] = useState(false);
  const [activationPasswordError, setActivationPasswordError] = useState("");
  const [activationError, setActivationError] = useState("");
  const [isActivating, setIsActivating] = useState(false);
  const [isWorkerLoginDrawerOpen, setIsWorkerLoginDrawerOpen] = useState(false);
  const [workerEmployeeId, setWorkerEmployeeId] = useState("");
  const [workerEmail, setWorkerEmail] = useState("");
  const [workerTemporaryPassword, setWorkerTemporaryPassword] = useState("");
  const [workerPasswordVisible, setWorkerPasswordVisible] = useState(false);
  const [workerLoginError, setWorkerLoginError] = useState("");
  const [workerLoginFieldErrors, setWorkerLoginFieldErrors] = useState<Record<string, string>>({});
  const [isCreatingWorkerLogin, setIsCreatingWorkerLogin] = useState(false);
  const [createdWorkerAccount, setCreatedWorkerAccount] = useState<UserRecord | null>(null);

  const loadUsers = useCallback(async () => {
    try {
      setIsLoading(true);
      const [result, roleResult, employeeResult] = await Promise.all([
        getUsers(),
        getRolePermissions(),
        getBusinessResource<EmployeeAccountOption>("employees", { limit: 100 }),
      ]);
      setUsers(result.users.filter((item) => item.role !== "owner_admin"));
      setRoles(roleResult.roles);
      setEmployees(employeeResult.items);
      const assignableRoles = roleResult.roles.filter((item) => !isWorkerRole(item.role));
      setRole((current) =>
        current && assignableRoles.some((item) => item.role === current)
          ? current
          : assignableRoles[0]?.role ?? "",
      );
      setErrorMessage("");
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : "Could not load users.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadUsers);
  }, [loadUsers]);

  // No manual Refresh button: this screen re-reads itself when another screen
  // writes data and when this tab regains focus.
  useAutoRefresh(loadUsers, { intervalMs: 0 });

  async function handleCreateEmployeeLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorkerLoginError("");
    const errors: Record<string, string> = {};
    if (!workerEmployeeId) {
      errors.employeeId = "Select an active employee before creating a login.";
    }
    if (!workerEmail.trim()) {
      errors.email = "Login email is required.";
    } else if (!/\S+@\S+\.\S+/.test(workerEmail.trim())) {
      errors.email = "Enter a valid employee email address.";
    }
    if (workerTemporaryPassword.length < 5 || workerTemporaryPassword.length > 128) {
      errors.password = "Employee password must be between 5 and 128 characters.";
    }
    setWorkerLoginFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsCreatingWorkerLogin(true);
    try {
      const result = await createEmployeeAccount({
        employeeId: workerEmployeeId,
        email: workerEmail.trim(),
        temporaryPassword: workerTemporaryPassword,
      });
      setUsers((current) => [result.user, ...current.filter((item) => item.id !== result.user.id)]);
      setCreatedWorkerAccount(result.user);
      toast.success(`${result.user.displayName} can now sign in with their own account.`);
    } catch (error) {
      setWorkerLoginError(
        error instanceof ApiError ? error.message : "Could not create employee login.",
      );
    } finally {
      setIsCreatingWorkerLogin(false);
    }
  }

  function closeWorkerLoginDrawer() {
    setIsWorkerLoginDrawerOpen(false);
    setWorkerEmployeeId("");
    setWorkerEmail("");
    setWorkerTemporaryPassword("");
    setWorkerPasswordVisible(false);
    setWorkerLoginError("");
    setWorkerLoginFieldErrors({});
    setCreatedWorkerAccount(null);
  }

  async function copyWorkerCredentials() {
    if (!createdWorkerAccount) return;
    try {
      await navigator.clipboard.writeText(
        `Login ID: ${createdWorkerAccount.email}\nPassword: ${workerTemporaryPassword}`,
      );
      toast.success("Temporary login details copied. Share them securely.");
    } catch {
      toast.error("Clipboard access failed. Please copy the login details manually.");
    }
  }

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setActivationUrl("");

    const errors: Record<string, string> = {};
    if (!displayName.trim()) {
      errors.displayName = "Full name is required. Please fill this field.";
    }
    if (!email.trim()) {
      errors.email = "Work email is required. Please fill this field.";
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      errors.email = "Please enter a valid work email address.";
    }
    if (!role || isWorkerRole(role)) {
      errors.role = "Role is required. Please select an authorization role.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setErrorMessage("Please fill in all required fields marked with * before creating an invitation.");
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const result = await inviteUser({ displayName, email, role });
      setActivationUrl(result.activationUrl);
      setDisplayName("");
      setEmail("");
      setRole(
        roles.filter((item) => !isWorkerRole(item.role))[0]?.role ?? "",
      );
      await loadUsers();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : "Could not create invitation.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDeleteUser() {
    if (!pendingDeleteUser) return;
    setIsDeleting(true);
    setDeleteErrorMessage("");

    try {
      await deleteUserAccount(pendingDeleteUser.id);
      toast.success(`${pendingDeleteUser.displayName} was deleted.`);
      setPendingDeleteUser(null);
      await loadUsers();
    } catch (error) {
      setDeleteErrorMessage(
        error instanceof ApiError ? error.message : "Could not delete user.",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleChangeRole() {
    if (!roleUser || !selectedRole) return;
    setIsUpdatingRole(true);
    setErrorMessage("");
    try {
      const result = await updateUserRole(roleUser.id, selectedRole);
      setUsers((current) =>
        current.map((item) => item.id === roleUser.id ? result.user : item),
      );
      toast.success(`${roleUser.displayName}'s role was updated.`);
      setRoleUser(null);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : "Could not update user role.",
      );
    } finally {
      setIsUpdatingRole(false);
    }
  }

  async function handleSaveEditUser() {
    if (!editUser) return;
    if (!editDisplayName.trim()) {
      setEditError("Full name is required.");
      return;
    }
    const minEditPasswordLength = 5;
    if (editPassword && editPassword.trim().length < minEditPasswordLength) {
      setEditError(`New password must be at least ${minEditPasswordLength} characters.`);
      return;
    }

    setIsSavingUser(true);
    setEditError("");
    setErrorMessage("");
    try {
      const result = await updateUser(editUser.id, {
        displayName: editDisplayName.trim(),
        role: editRole,
        password: editPassword.trim() || undefined,
      });
      setUsers((current) =>
        current.map((item) => (item.id === editUser.id ? result.user : item)),
      );
      toast.success(
        `${editDisplayName.trim()} was updated successfully${editPassword ? " with a new password" : ""}.`,
      );
      setEditUser(null);
    } catch (error) {
      setEditError(
        error instanceof ApiError ? error.message : "Could not update staff member.",
      );
    } finally {
      setIsSavingUser(false);
    }
  }

  async function handleDirectResetPassword() {
    if (!passwordUser) return;
    const minResetPasswordLength = 5;
    if (!resetPasswordVal || resetPasswordVal.trim().length < minResetPasswordLength) {
      setResetPasswordError(`Password must be at least ${minResetPasswordLength} characters.`);
      return;
    }

    setIsResettingPassword(true);
    setResetPasswordError("");
    setErrorMessage("");
    try {
      const result = await resetUserPassword(passwordUser.id, resetPasswordVal.trim());
      setUsers((current) =>
        current.map((item) => (item.id === passwordUser.id ? result.user : item)),
      );
      toast.success(`Password for ${passwordUser.displayName} was reset successfully.`);
      setPasswordUser(null);
      setResetPasswordVal("");
    } catch (error) {
      setResetPasswordError(
        error instanceof ApiError ? error.message : "Could not reset password.",
      );
    } finally {
      setIsResettingPassword(false);
    }
  }

  async function handleActivateUser() {
    if (!activationUser) return;
    const minimumLength = 5;
    if (temporaryPassword.length < minimumLength || temporaryPassword.length > 128) {
      setActivationPasswordError(`Password must be between ${minimumLength} and 128 characters.`);
      return;
    }
    setActivationPasswordError("");
    setIsActivating(true);
    setActivationError("");
    setErrorMessage("");
    try {
      const result = await activateUserAccount(
        activationUser.id,
        temporaryPassword,
      );
      setUsers((current) =>
        current.map((item) => item.id === activationUser.id ? result.user : item),
      );
      toast.success(
        `${activationUser.displayName} is active and can sign in with the password you set.`,
      );
      setActivationUser(null);
      setTemporaryPassword("");
      setActivationShowPassword(false);
      setActivationPasswordError("");
    } catch (error) {
      setActivationError(
        error instanceof ApiError ? error.message : "Could not activate user.",
      );
    } finally {
      setIsActivating(false);
    }
  }

  const roleOptions: SelectOption[] = [
    ...roles
      .filter((item) => !isWorkerRole(item.role))
      .map((item) => ({ value: item.role, label: item.name })),
  ];

  const employeeOptions = useMemo(() => {
    const linkedEmployeeIds = new Set(
      users.flatMap((item) => item.employeeId ? [item.employeeId] : []),
    );
    return employees
      .filter((employee) => employee.status === "active" && !linkedEmployeeIds.has(employee._id))
      .map((employee) => ({
        value: employee._id,
        label: employee.mobileNumber
          ? `${employee.name} · ${employee.mobileNumber}`
          : employee.name,
      }));
  }, [employees, users]);

  const roleName = useCallback(
    (roleId: UserRole) => roles.find((item) => item.role === roleId)?.name ?? roleId,
    [roles],
  );

  // Filtered users
  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter !== "all" && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.employeeName?.toLowerCase().includes(q) ||
        roleName(u.role).toLowerCase().includes(q)
      );
    });
  }, [users, search, roleName, roleFilter, statusFilter]);

  const roleFilterOptions = useMemo<SelectOption[]>(() => {
    return [
      { value: "all", label: "All roles" },
      ...roles.map((item) => ({ value: item.role, label: item.name })),
    ];
  }, [roles]);

  // Summary stats
  const stats: StatItem[] = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.status === "active").length;
    const invited = users.filter((u) => u.status !== "active").length;
    return [
      { label: "TOTAL ACCOUNTS", value: total },
      { label: "ACTIVE USERS", value: active, highlight: true },
      { label: "PENDING INVITATIONS", value: invited },
    ];
  }, [users]);

  const columns = [
    {
      id: "name",
      header: "Staff Name",
      cell: (u: UserRecord) => (
        <span style={{ fontWeight: 600, color: "#0f172a" }}>{u.displayName}</span>
      ),
    },
    {
      id: "email",
      header: "Email Address",
      cell: (u: UserRecord) => (
        <span style={{ color: "#475569" }}>{u.email}</span>
      ),
    },
    {
      id: "role",
      header: "Assigned Role",
      cell: (u: UserRecord) => (
        <span className="erp-type-badge">{roleName(u.role)}</span>
      ),
    },
    {
      id: "employee",
      header: "Linked Employee",
      cell: (u: UserRecord) => (
        <span style={{ color: "#475569" }}>{u.employeeName || "—"}</span>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (u: UserRecord) => (
        <ErpStatusBadge status={u.status || "active"} />
      ),
    },
    {
      id: "actions",
      header: "Actions",
      cell: (u: UserRecord) => {
        const canActivate = u.status === "invited" || u.status === "disabled";
        return (
          <div style={{ display: "flex", gap: "6px", justifyContent: "flex-end", flexWrap: "wrap" }}>
            <IconActionButton
              action="edit"
              title="Edit Staff Member & Role"
              disabled={isSavingUser}
              onClick={() => {
                setEditError("");
                setEditUser(u);
                setEditDisplayName(u.displayName);
                setEditRole(u.role);
                setEditPassword("");
                setEditShowPassword(false);
              }}
            />
            <IconActionButton
              action="password"
              title="Reset / Change Password"
              disabled={isResettingPassword}
              onClick={() => {
                setResetPasswordError("");
                setPasswordUser(u);
                setResetPasswordVal("");
                setResetShowPassword(false);
              }}
            />
            {canActivate && (
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                disabled={isActivating}
                onClick={() => {
                  setActivationError("");
                  setTemporaryPassword("");
                  setActivationShowPassword(false);
                  setActivationPasswordError("");
                  setActivationUser(u);
                }}
                title="Activate user account"
              >
                <CheckCircleIcon size={16} />
                Activate
              </button>
            )}
            <IconActionButton
              action="delete"
              title={
                u.id === user?.id
                  ? "You cannot delete your own account."
                  : u.role === "owner_admin"
                  ? "Owner / Admin accounts cannot be deleted."
                  : "Delete user account"
              }
              disabled={u.id === user?.id || isDeleting || u.role === "owner_admin"}
              onClick={() => {
                setDeleteErrorMessage("");
                setPendingDeleteUser(u);
              }}
            />
          </div>
        );
      },
    },
  ];

  if (user?.role !== "owner_admin") {
    return (
      <div className="erp-module">
        <div className="erp-card" style={{ padding: "32px", textAlign: "center" }}>
          <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#0f172a" }}>Access Restricted</h2>
          <p style={{ color: "#64748b", margin: "8px 0 0" }}>
            Only Owner / Admin users have permission to manage staff accounts and invitations.
          </p>
        </div>
      </div>
    );
  }

  const handleExportCsv = (format: "csv" | "excel" = "csv") => {
    if (filteredUsers.length === 0) return;
    const headers = ["Staff Name", "Email Address", "System Role", "Status", "Created Date"];
    const rows = filteredUsers.map((u) => [
      u.displayName || "-",
      u.email,
      u.role.toUpperCase(),
      u.status.toUpperCase(),
      u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-IN") : "-",
    ]);
    (format === "excel" ? exportToExcel : exportToCsv)(`staff_directory_${new Date().toISOString().slice(0, 10)}`, headers, rows);
  };

  const handleExportPdf = () => {
    if (filteredUsers.length === 0) return;
    const printCols: PrintColumn[] = [
      { id: "name", header: "Staff Name", align: "left" },
      { id: "email", header: "Email Address", align: "left" },
      { id: "role", header: "System Role", align: "left" },
      { id: "status", header: "Status", align: "center" },
      { id: "createdAt", header: "Created Date", align: "left" },
    ];
    const printRows = filteredUsers.map((u) => [
      u.displayName || "-",
      u.email,
      u.role.toUpperCase(),
      u.status.toUpperCase(),
      u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-IN") : "-",
    ]);
    printDataDocument({
      title: "Staff & User Accounts Directory",
      subtitle: "System Roles, Terminal Operators & Authorization Registry",
      metadata: {
        "Total Accounts": filteredUsers.length,
        "Active Accounts": filteredUsers.filter((u) => u.status === "active").length,
        "Search Query": search || undefined,
      },
      columns: printCols,
      rows: printRows,
      summaryRows: [{ label: "Total Staff Members", value: filteredUsers.length }],
      action: "pdf",
    });
  };

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="User & Staff Accounts"
        description="Invite terminal operators, accountants and managers with role-based access control."
      />
      {errorMessage && !isDrawerOpen && !roleUser && (
        <div className="erp-alert erp-alert--danger" role="alert">
          {errorMessage}
        </div>
      )}

      <ErpStatsGrid stats={stats} />

      {/* Main Table Card */}
      <ErpToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by name, email, or role..."
        onExportCsv={filteredUsers.length > 0 ? handleExportCsv : undefined}
        onExportPdf={filteredUsers.length > 0 ? handleExportPdf : undefined}
        onExportExcel={filteredUsers.length > 0 ? () => handleExportCsv("excel") : undefined}
        activeFilterCount={(roleFilter === "all" ? 0 : 1) + (statusFilter === "all" ? 0 : 1)}
        onFilterOpen={() => {
          setRoleFilterDraft(roleFilter);
          setStatusFilterDraft(statusFilter);
        }}
        onClearFilters={() => {
          setRoleFilterDraft("all");
          setStatusFilterDraft("all");
        }}
        onApplyFilters={() => {
          setRoleFilter(roleFilterDraft);
          setStatusFilter(statusFilterDraft);
        }}
        extraFilters={
          <>
            <div className="erp-toolbar-filter-control">
              <label htmlFor="user-role-filter">Role</label>
              <ErpSelect
                id="user-role-filter"
                value={roleFilterDraft}
                onChange={setRoleFilterDraft}
                options={roleFilterOptions}
              />
            </div>
            <div className="erp-toolbar-filter-control">
              <label htmlFor="user-status-filter">Account status</label>
              <ErpSelect
                id="user-status-filter"
                value={statusFilterDraft}
                onChange={setStatusFilterDraft}
                options={[
                  { value: "all", label: "All statuses" },
                  { value: "active", label: "Active" },
                  { value: "invited", label: "Invited" },
                  { value: "disabled", label: "Disabled" },
                ]}
              />
            </div>
          </>
        }
        primaryAction={
          <div className="erp-toolbar-primary-actions">
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={() => {
                setWorkerLoginError("");
                setWorkerEmployeeId("");
                setWorkerEmail("");
                setWorkerTemporaryPassword("");
                setWorkerPasswordVisible(false);
                setWorkerLoginFieldErrors({});
                setWorkerLoginError("");
                setCreatedWorkerAccount(null);
                setIsWorkerLoginDrawerOpen(true);
              }}
            >
              <PlusIcon size={16} />
                <span>Create Employee Login</span>
              </button>
              <button
                type="button"
                className="erp-btn erp-btn--primary"
                onClick={() => {
                  setActivationUrl("");
                  setErrorMessage("");
                  setFieldErrors({});
                  setIsDrawerOpen(true);
                }}
              >
                <PlusIcon size={16} />
                <span>Invite Staff</span>
              </button>
            </div>
          }
        dateRange={tableDateRange}
        onDateRangeChange={setTableDateRange}
      />

      <div className="erp-card">
        <div className="erp-table-container">
          <DataTable
            caption="Staff user accounts"
            columns={columns}
            loading={isLoading}
            dateRange={tableDateRange}
            emptyMessage={isLoading ? "Loading staff accounts..." : "No staff accounts found."}
            getRowKey={(row) => row.id}
            rows={filteredUsers}
          />
        </div>

      </div>

      <ErpDrawer
        isOpen={isWorkerLoginDrawerOpen}
        onClose={closeWorkerLoginDrawer}
        title={createdWorkerAccount ? "Employee Login Created" : "Create Employee Login"}
        subtitle="Each employee gets a separate email login and can only open wash entries assigned to their employee record."
      >
        {createdWorkerAccount ? (
          <div className="erp-drawer-form">
            <div className="erp-form-grid">
              <div className="erp-alert erp-alert--success erp-field-group--full" role="status">
                Account created for <strong>{createdWorkerAccount.displayName}</strong>. They can sign in using these credentials.
              </div>
              <div className="erp-field-group erp-field-group--full">
                <label htmlFor="created-worker-email">Login ID (email)</label>
                <input
                  id="created-worker-email"
                  className="erp-input"
                  readOnly
                  value={createdWorkerAccount.email}
                />
              </div>
              <div className="erp-field-group erp-field-group--full">
                <label htmlFor="created-worker-password">Login password</label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    id="created-worker-password"
                    className="erp-input"
                    readOnly
                    type={workerPasswordVisible ? "text" : "password"}
                    value={workerTemporaryPassword}
                  />
                  <button
                    type="button"
                    className="erp-btn erp-btn--secondary"
                    onClick={() => setWorkerPasswordVisible((visible) => !visible)}
                    aria-label={workerPasswordVisible ? "Hide login password" : "Show login password"}
                  >
                    {workerPasswordVisible ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                  </button>
                </div>
                <span style={{ color: "#475569", fontSize: "11.5px" }}>
                  Share the login ID and password securely. This password remains valid until it is changed.
                </span>
              </div>
            </div>
            <div className="erp-drawer-actions">
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={() => void copyWorkerCredentials()}
              >
                Copy Login Details
              </button>
              <button
                type="button"
                className="erp-btn erp-btn--primary"
                onClick={closeWorkerLoginDrawer}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form className="erp-drawer-form" onSubmit={handleCreateEmployeeLogin} noValidate>
            <div className="erp-form-grid">
              {employeeOptions.length > 0 ? (
                <div className={`erp-field-group erp-field-group--full ${workerLoginFieldErrors.employeeId ? "erp-field-group--error" : ""}`}>
                  <label htmlFor="worker-login-employee">
                    Employee / Washer <span className="erp-required-star">*</span>
                  </label>
                  <ErpSelect
                    id="worker-login-employee"
                    value={workerEmployeeId}
                    options={employeeOptions}
                    placeholder="Select an active employee..."
                    required
                    hasError={Boolean(workerLoginFieldErrors.employeeId)}
                    onChange={(value) => {
                      setWorkerEmployeeId(value);
                      setWorkerLoginFieldErrors((current) => ({ ...current, employeeId: "" }));
                    }}
                  />
                  {workerLoginFieldErrors.employeeId && (
                    <span className="erp-field-error-msg">{workerLoginFieldErrors.employeeId}</span>
                  )}
                </div>
              ) : (
                <div className="erp-alert erp-alert--warning erp-field-group--full" role="status">
                  No unlinked active employees are available. Add or activate an employee record first.
                </div>
              )}
              <div className={`erp-field-group erp-field-group--full ${workerLoginFieldErrors.email ? "erp-field-group--error" : ""}`}>
                <label htmlFor="worker-login-email">
                  Login ID (email) <span className="erp-required-star">*</span>
                </label>
                <input
                  id="worker-login-email"
                  className={`erp-input ${workerLoginFieldErrors.email ? "erp-input--error" : ""}`}
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  placeholder="employee@company.com"
                  required
                  value={workerEmail}
                  onChange={(event) => {
                    setWorkerEmail(event.target.value);
                    setWorkerLoginFieldErrors((current) => ({ ...current, email: "" }));
                  }}
                />
                {workerLoginFieldErrors.email && (
                  <span className="erp-field-error-msg">{workerLoginFieldErrors.email}</span>
                )}
              </div>
              <div className={`erp-field-group erp-field-group--full ${workerLoginFieldErrors.password ? "erp-field-group--error" : ""}`}>
                <label htmlFor="worker-login-password">
                  Login password <span className="erp-required-star">*</span>
                </label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    id="worker-login-password"
                    className={`erp-input ${workerLoginFieldErrors.password ? "erp-input--error" : ""}`}
                    type={workerPasswordVisible ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={5}
                    maxLength={128}
                    required
                    placeholder="At least 5 characters"
                    value={workerTemporaryPassword}
                    onChange={(event) => {
                      setWorkerTemporaryPassword(event.target.value);
                      setWorkerLoginFieldErrors((current) => ({ ...current, password: "" }));
                    }}
                  />
                  <button
                    type="button"
                    className="erp-btn erp-btn--secondary"
                    onClick={() => setWorkerPasswordVisible((visible) => !visible)}
                    aria-label={workerPasswordVisible ? "Hide login password" : "Show login password"}
                  >
                    {workerPasswordVisible ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                  </button>
                </div>
                {workerLoginFieldErrors.password && (
                  <span className="erp-field-error-msg">{workerLoginFieldErrors.password}</span>
                )}
                <span style={{ color: "#475569", fontSize: "11.5px" }}>
                  At least 5 characters. This will remain the employee&apos;s sign-in password.
                </span>
              </div>
              {workerLoginError && (
                <div className="erp-alert erp-alert--danger erp-field-group--full" role="alert">
                  {workerLoginError}
                </div>
              )}
            </div>
            <div className="erp-drawer-actions">
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                disabled={isCreatingWorkerLogin}
                onClick={closeWorkerLoginDrawer}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="erp-btn erp-btn--primary"
                disabled={isCreatingWorkerLogin || employeeOptions.length === 0}
              >
                {isCreatingWorkerLogin ? "Creating Login..." : "Create Employee Login"}
              </button>
            </div>
          </form>
        )}
      </ErpDrawer>

      {/* Invite User Slide-over Drawer */}
      <ErpDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title="Invite New Staff Member"
        subtitle="Invited staff will receive a one-time activation link to set their password."
      >
        <form className="erp-drawer-form" onSubmit={handleInvite} noValidate>
          <div className="erp-form-grid">
            <div className={`erp-field-group erp-field-group--full ${fieldErrors.displayName ? "erp-field-group--error" : ""}`}>
              <label htmlFor="invite-name">
                Full Name <span className="erp-required-star">*</span>
              </label>
              <input
                id="invite-name"
                className={`erp-input ${fieldErrors.displayName ? "erp-input--error" : ""}`}
                maxLength={100}
                minLength={2}
                placeholder="e.g. Ramesh Patel"
                required
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (fieldErrors.displayName) {
                    setFieldErrors((prev) => {
                      const n = { ...prev };
                      delete n.displayName;
                      return n;
                    });
                  }
                }}
              />
              {fieldErrors.displayName && (
                <span className="erp-field-error-msg">{fieldErrors.displayName}</span>
              )}
            </div>

            <div className={`erp-field-group erp-field-group--full ${fieldErrors.email ? "erp-field-group--error" : ""}`}>
              <label htmlFor="invite-email">
                Work Email <span className="erp-required-star">*</span>
              </label>
              <input
                id="invite-email"
                type="email"
                className={`erp-input ${fieldErrors.email ? "erp-input--error" : ""}`}
                autoComplete="off"
                placeholder="e.g. ramesh@tanker.local"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => {
                      const n = { ...prev };
                      delete n.email;
                      return n;
                    });
                  }
                }}
              />
              {fieldErrors.email && (
                <span className="erp-field-error-msg">{fieldErrors.email}</span>
              )}
            </div>

            <div className={`erp-field-group erp-field-group--full ${fieldErrors.role ? "erp-field-group--error" : ""}`}>
              <label htmlFor="invite-role">
                Assigned Role <span className="erp-required-star">*</span>
              </label>
              <ErpSelect
                id="invite-role"
                value={role}
                hasError={Boolean(fieldErrors.role)}
                options={roleOptions}
                placeholder="Select role permissions..."
                onChange={(val) => {
                  setRole(val as UserRole);
                  if (fieldErrors.role) {
                    setFieldErrors((prev) => {
                      const n = { ...prev };
                      delete n.role;
                      return n;
                    });
                  }
                }}
              />
              {fieldErrors.role && (
                <span className="erp-field-error-msg">{fieldErrors.role}</span>
              )}
            </div>
          </div>

          {errorMessage && (
            <div className="erp-alert erp-alert--danger" role="alert" style={{ marginTop: "12px" }}>
              {errorMessage}
            </div>
          )}
          {activationUrl && (
            <div
              className="erp-card"
              style={{
                marginTop: "16px",
                padding: "16px",
                background: "#f0fdfa",
                borderColor: "#99f6e4",
              }}
            >
              <p style={{ margin: "0 0 6px", fontSize: "13px", fontWeight: 700, color: "#920364" }}>
                Activation Link Generated:
              </p>
              <div
                style={{
                  wordBreak: "break-all",
                  background: "#ffffff",
                  padding: "8px 12px",
                  borderRadius: "6px",
                  border: "1px solid #ccfbf1",
                  fontSize: "12px",
                  color: "#920364",
                  fontWeight: 600,
                }}
              >
                {activationUrl}
              </div>
              <p style={{ margin: "6px 0 0", fontSize: "11px", color: "#64748b" }}>
                Share this secure link with the user. Valid for 24 hours.
              </p>
            </div>
          )}

          <div className="erp-drawer-actions">
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={() => setIsDrawerOpen(false)}
            >
              Close
            </button>
            <button
              type="submit"
              className="erp-btn erp-btn--primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Creating Invitation..." : "Send Invitation"}
            </button>
          </div>
        </form>
      </ErpDrawer>

      {/* Edit Staff Account Modal (Role, Name & Optional Password) */}
      {editUser && (
        <div
          className="modal-overlay"
          onClick={() => !isSavingUser && setEditUser(null)}
          style={{ zIndex: 9999 }}
        >
          <div
            className="modal"
            style={{ maxWidth: "480px", width: "95%" }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="modal-header">
              <div>
                <h2 className="modal-title" style={{ fontSize: "15px", fontWeight: 700, color: "#0f172a" }}>
                  Edit Staff Account
                </h2>
                <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                  Update details, authorization role, or set a new password.
                </p>
              </div>
              <button
                type="button"
                className="quick-master-close-btn"
                onClick={() => setEditUser(null)}
                aria-label="Close"
              >
                <XIcon size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px", padding: "18px 20px" }}>
              {editError && (
                <div className="erp-alert erp-alert--danger" role="alert">
                  {editError}
                </div>
              )}

              <div className="erp-field-group">
                <label>
                  Staff Full Name <span className="erp-required-star">*</span>
                </label>
                <input
                  type="text"
                  className="erp-input"
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  placeholder="e.g. Ramesh Patel"
                  required
                />
              </div>

              <div className="erp-field-group">
                <label>Email Address (Account Identifier)</label>
                <input
                  type="email"
                  className="erp-input"
                  value={editUser.email}
                  disabled
                  style={{ background: "#f8fafc", color: "#64748b", cursor: "not-allowed" }}
                />
              </div>

              <div className="erp-field-group">
                <label>
                  Assigned Authorization Role <span className="erp-required-star">*</span>
                </label>
                {editUser.employeeId ? (
                  <div className="erp-type-badge">Washer / Employee · Linked access</div>
                ) : (
                  <ErpSelect
                    value={editRole}
                    options={roleOptions}
                    onChange={setEditRole}
                    placeholder="Select role..."
                  />
                )}
              </div>

              <div className="erp-field-group">
                <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>Set New Password (Optional)</span>
                  <span style={{ fontSize: "11px", color: "#64748b", fontWeight: 400 }}>Leave blank to keep current</span>
                </label>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <input
                    type={editShowPassword ? "text" : "password"}
                    className="erp-input"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="Enter new password (min 5 chars)..."
                    style={{ paddingRight: "40px" }}
                  />
                  <button
                    type="button"
                    onClick={() => setEditShowPassword((p) => !p)}
                    style={{
                      position: "absolute",
                      right: "8px",
                      background: "none",
                      border: "none",
                      color: "#64748b",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      padding: "4px",
                    }}
                    title={editShowPassword ? "Hide password" : "Show password"}
                  >
                    {editShowPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                  </button>
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                disabled={isSavingUser}
                onClick={() => setEditUser(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="erp-btn erp-btn--primary"
                disabled={isSavingUser}
                onClick={() => void handleSaveEditUser()}
              >
                {isSavingUser ? "Saving Changes..." : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Direct Reset Password Modal */}
      {passwordUser && (
        <div
          className="modal-overlay"
          onClick={() => !isResettingPassword && setPasswordUser(null)}
          style={{ zIndex: 9999 }}
        >
          <div
            className="modal"
            style={{ maxWidth: "440px", width: "95%" }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="modal-header">
              <div>
                <h2 className="modal-title" style={{ fontSize: "15px", fontWeight: 700, color: "#0f172a", display: "flex", alignItems: "center", gap: "8px" }}>
                  <LockIcon size={16} color="#920364" />
                  Reset Staff Password
                </h2>
                <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                  Set a direct sign-in password for <strong>{passwordUser.displayName}</strong> ({passwordUser.email}).
                </p>
              </div>
              <button
                type="button"
                className="quick-master-close-btn"
                onClick={() => setPasswordUser(null)}
                aria-label="Close"
              >
                <XIcon size={16} />
              </button>
            </div>

                  <form
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleDirectResetPassword();
                    }}
                  >
                    <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: "14px", padding: "18px 20px" }}>
                      <div className={`erp-field-group ${resetPasswordError ? "erp-field-group--error" : ""}`}>
                        <label>
                          New Login Password <span className="erp-required-star">*</span>
                        </label>
                        <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                          <input
                            type={resetShowPassword ? "text" : "password"}
                            className={`erp-input ${resetPasswordError ? "erp-input--error" : ""}`}
                            value={resetPasswordVal}
                            minLength={5}
                            maxLength={128}
                            onChange={(e) => {
                              setResetPasswordVal(e.target.value);
                              if (resetPasswordError) setResetPasswordError("");
                            }}
                            placeholder="Enter new password (min 5 chars)..."
                            autoFocus
                            style={{ paddingRight: "40px" }}
                          />
                          <button
                            type="button"
                            onClick={() => setResetShowPassword((p) => !p)}
                            style={{
                              position: "absolute",
                              right: "8px",
                              background: "none",
                              border: "none",
                              color: "#64748b",
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              padding: "4px",
                            }}
                            title={resetShowPassword ? "Hide password" : "Show password"}
                          >
                            {resetShowPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                          </button>
                        </div>
                        {resetPasswordError ? (
                          <span className="erp-field-error-msg">{resetPasswordError}</span>
                        ) : (
                          <p style={{ margin: "4px 0 0", fontSize: "11.5px", color: "#64748b" }}>
                            {passwordUser.employeeId
                              ? "The employee can sign in immediately with this password."
                              : "The user can log in immediately with this password."}
                          </p>
                        )}
                      </div>
                    </div>

                      <div className="modal-footer">
                        <button
                          type="button"
                          className="erp-btn erp-btn--secondary"
                          disabled={isResettingPassword}
                          onClick={() => setPasswordUser(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="erp-btn erp-btn--primary"
                          disabled={isResettingPassword}
                          style={{ background: "#920364", color: "#fff" }}
                        >
                          {isResettingPassword ? "Updating Password..." : "Update Password"}
                        </button>
                      </div>
                  </form>
                </div>
        </div>
            )
}

            {
              activationUser && (
                <div
                  className="modal-overlay"
                  onClick={() => {
                    if (!isActivating) {
                      setActivationUser(null);
                      setActivationShowPassword(false);
                    }
                  }}
                >
                  <section
                    aria-labelledby="activate-user-title"
                    aria-modal="true"
                    className="modal"
                    style={{ maxWidth: "440px", width: "95%" }}
                    onClick={(event) => event.stopPropagation()}
                    role="dialog"
                  >
                    <div className="modal-header">
                      <h2 className="modal-title" id="activate-user-title">
                        Activate {activationUser.displayName}
                      </h2>
                      <button
                        type="button"
                        className="quick-master-close-btn"
                        disabled={isActivating}
                        onClick={() => {
                          setActivationUser(null);
                          setActivationShowPassword(false);
                        }}
                        aria-label="Close"
                      >
                        <XIcon size={16} />
                      </button>
                    </div>
                    <form
                      noValidate
                      onSubmit={(event) => {
                        event.preventDefault();
                        void handleActivateUser();
                      }}
                    >
                      <div className="modal-body">
                        <div className={`erp-field-group ${activationPasswordError ? "erp-field-group--error" : ""}`}>
                          <label htmlFor="activate-user-password">
                            {activationUser.employeeId ? "Employee password" : "Login password"}{" "}
                            <span className="erp-required-star">*</span>
                          </label>
                          <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                            <input
                              id="activate-user-password"
                              autoComplete="new-password"
                              className={`erp-input ${activationPasswordError ? "erp-input--error" : ""}`}
                              maxLength={128}
                              minLength={5}
                              onChange={(event) => {
                                setTemporaryPassword(event.target.value);
                                setActivationPasswordError("");
                              }}
                              placeholder="Enter password (min 5 chars)..."
                              required
                              style={{ paddingRight: "40px" }}
                              type={activationShowPassword ? "text" : "password"}
                              value={temporaryPassword}
                            />
                            <button
                              type="button"
                              onClick={() => setActivationShowPassword((prev) => !prev)}
                              aria-label={activationShowPassword ? "Hide password" : "Show password"}
                              title={activationShowPassword ? "Hide password" : "Show password"}
                              style={{
                                position: "absolute",
                                right: "8px",
                                background: "none",
                                border: "none",
                                color: "#64748b",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                padding: "4px",
                              }}
                            >
                              {activationShowPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                            </button>
                          </div>
                          {activationPasswordError && (
                            <span className="erp-field-error-msg">{activationPasswordError}</span>
                          )}
                        </div>
                        <p style={{ margin: "8px 0 0", color: "#64748b", fontSize: "12px" }}>
                          At least 5 characters. This will be the{" "}
                          {activationUser.employeeId ? "employee's" : "user's"} sign-in password. Share it securely.
                        </p>
                        {activationError && (
                          <div className="erp-alert erp-alert--danger" role="alert" style={{ marginTop: "12px" }}>
                            {activationError}
                          </div>
                        )}
                      </div>
                      <div className="modal-footer">
                        <button
                          className="erp-btn erp-btn--secondary"
                          disabled={isActivating}
                          onClick={() => {
                            setActivationUser(null);
                            setActivationShowPassword(false);
                          }}
                          type="button"
                        >
                          Cancel
                        </button>
                        <button
                          className="erp-btn erp-btn--primary"
                          disabled={isActivating}
                          type="submit"
                        >
                          {isActivating ? "Activating..." : "Activate account"}
                        </button>
                      </div>
                    </form>
                  </section>
                </div>
              )
            }

            {
              pendingDeleteUser && (
                <div
                  className="modal-overlay"
                  onClick={() => !isDeleting && setPendingDeleteUser(null)}
                >
                  <div
                    aria-describedby="delete-user-description"
                    aria-labelledby="delete-user-title"
                    aria-modal="true"
                    className="modal"
                    onClick={(event) => event.stopPropagation()}
                    role="dialog"
                  >
                    <div className="modal-header">
                      <h2 className="modal-title" id="delete-user-title">
                        Delete user account?
                      </h2>
                    </div>
                    <div className="modal-body">
                      <p id="delete-user-description">
                        Permanently delete {pendingDeleteUser.displayName} ({pendingDeleteUser.email})?
                        Their active sessions will be revoked.
                      </p>
                      {deleteErrorMessage && (
                        <div className="erp-alert erp-alert--danger" role="alert">
                          {deleteErrorMessage}
                        </div>
                      )}
                    </div>
                    <div className="modal-footer">
                      <button
                        className="btn btn-secondary"
                        disabled={isDeleting}
                        onClick={() => setPendingDeleteUser(null)}
                        type="button"
                      >
                        Cancel
                      </button>
                      <button
                        className="btn btn-danger"
                        disabled={isDeleting}
                        onClick={() => void handleDeleteUser()}
                        type="button"
                      >
                        {isDeleting ? "Deleting..." : "Delete permanently"}
                      </button>
                    </div>
                  </div>
                </div>
              )
            }
          </div >
          );
}
