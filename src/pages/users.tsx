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
  RefreshIcon,
  XIcon,
} from "@/components/common/Icons";
import {
  activateUserAccount,
  ApiError,
  deleteUserAccount,
  getRolePermissions,
  getUsers,
  inviteUser,
  resetUserPassword,
  updateUser,
  updateUserRole,
} from "@/lib/api";
import type { RolePermissionSet, UserRecord, UserRole } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { exportToCsv, printDataDocument, PrintColumn } from "@/lib/export-utils";
import { toast } from "react-toastify";

export default function UsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<RolePermissionSet[]>([]);
  // The built-in Owner / Admin role, reported by the API rather than hard-coded.
  const [ownerRole, setOwnerRole] = useState<{ role: UserRole; name: string } | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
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
  const [passwordUser, setPasswordUser] = useState<UserRecord | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState("");
  const [resetShowPassword, setResetShowPassword] = useState(false);
  const [resetPasswordError, setResetPasswordError] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [activationUser, setActivationUser] = useState<UserRecord | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [activationError, setActivationError] = useState("");
  const [isActivating, setIsActivating] = useState(false);

  const loadUsers = useCallback(async () => {
    try {
      setIsLoading(true);
      const [result, roleResult] = await Promise.all([
        getUsers(),
        getRolePermissions(),
      ]);
      setUsers(result.users);
      setRoles(roleResult.roles);
      setOwnerRole(roleResult.ownerRole ?? null);
      setRole((current) =>
        current && roleResult.roles.some((item) => item.role === current)
          ? current
          : roleResult.roles[0]?.role ?? "",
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
    if (!role) {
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
      setRole(roles[0]?.role ?? "");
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
    if (editPassword && editPassword.trim().length < 6) {
      setEditError("New password must be at least 6 characters.");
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
    if (!resetPasswordVal || resetPasswordVal.trim().length < 6) {
      setResetPasswordError("Password must be at least 6 characters.");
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
        `${activationUser.displayName} is active. They must change the temporary password at sign-in.`,
      );
      setActivationUser(null);
      setTemporaryPassword("");
    } catch (error) {
      setActivationError(
        error instanceof ApiError ? error.message : "Could not activate user.",
      );
    } finally {
      setIsActivating(false);
    }
  }

  const roleOptions: SelectOption[] = [
    ...(ownerRole ? [{ value: ownerRole.role, label: ownerRole.name }] : []),
    ...roles.map((item) => ({ value: item.role, label: item.name })),
  ];

  const roleName = useCallback(
    (roleId: UserRole) => {
      if (ownerRole && roleId === ownerRole.role) return ownerRole.name;
      return roles.find((item) => item.role === roleId)?.name ?? roleId;
    },
    [roles, ownerRole],
  );

  // Filtered users
  const filteredUsers = useMemo(() => {
    if (!search) return users;
    const q = search.toLowerCase();
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        roleName(u.role).toLowerCase().includes(q),
    );
  }, [users, search, roleName]);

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

  const handleExportCsv = () => {
    if (filteredUsers.length === 0) return;
    const headers = ["Staff Name", "Email Address", "System Role", "Status", "Created Date"];
    const rows = filteredUsers.map((u) => [
      u.displayName || "-",
      u.email,
      u.role.toUpperCase(),
      u.status.toUpperCase(),
      u.createdAt ? new Date(u.createdAt).toLocaleDateString("en-IN") : "-",
    ]);
    exportToCsv(`staff_directory_${new Date().toISOString().slice(0, 10)}`, headers, rows);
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

  const handlePrint = () => {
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
      action: "print",
    });
  };

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="User & Staff Accounts"
        description="Invite terminal operators, accountants and managers with role-based access control."
        actions={
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={() => void loadUsers()}
              disabled={isLoading}
            >
              <RefreshIcon size={16} />
              <span>Refresh</span>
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
      />
      {errorMessage && !isDrawerOpen && !roleUser && (
        <div className="erp-alert erp-alert--danger" role="alert">
          {errorMessage}
        </div>
      )}

      <ErpStatsGrid stats={stats} />

      {/* Main Table Card */}
      <div className="erp-card">
        <ErpToolbar
          title="Staff Directory"
          count={filteredUsers.length}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by name, email, or role..."
          onExportCsv={filteredUsers.length > 0 ? handleExportCsv : undefined}
          onExportPdf={filteredUsers.length > 0 ? handleExportPdf : undefined}
          onPrint={filteredUsers.length > 0 ? handlePrint : undefined}
        />

        <div className="erp-table-container">
          <DataTable
            caption="Staff user accounts"
            columns={columns}
            emptyMessage={isLoading ? "Loading staff accounts..." : "No staff accounts found."}
            getRowKey={(row) => row.id}
            rows={filteredUsers}
          />
        </div>

      </div>

      {/* Invite User Slide-over Drawer */}
      <ErpDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title="Invite New Staff Member"
        subtitle="Invited staff will receive a one-time activation link to set their password."
      >
        <form className="erp-drawer-form" onSubmit={handleInvite}>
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
              <p style={{ margin: "0 0 6px", fontSize: "13px", fontWeight: 700, color: "#0f766e" }}>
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
                  color: "#0f766e",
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
                <ErpSelect
                  value={editRole}
                  options={roleOptions}
                  onChange={setEditRole}
                  placeholder="Select role..."
                />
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
                    placeholder="Enter new password (min 6 chars)..."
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
                  <LockIcon size={16} color="#0f766e" />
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
                            onChange={(e) => {
                              setResetPasswordVal(e.target.value);
                              if (resetPasswordError) setResetPasswordError("");
                            }}
                            placeholder="Enter new password (min 6 chars)..."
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
                            Must be at least 6 characters. The user can log in immediately with this password.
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
                          style={{ background: "#0f766e", color: "#fff" }}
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
                  onClick={() => !isActivating && setActivationUser(null)}
                >
                  <section
                    aria-labelledby="activate-user-title"
                    aria-modal="true"
                    className="modal"
                    onClick={(event) => event.stopPropagation()}
                    role="dialog"
                  >
                    <div className="modal-header">
                      <h2 className="modal-title" id="activate-user-title">
                        Activate {activationUser.displayName}
                      </h2>
                    </div>
                    <div className="modal-body">
                      <label className="form-group">
                        <span className="form-label">Temporary password</span>
                        <input
                          autoComplete="new-password"
                          className="form-input"
                          maxLength={128}
                          minLength={12}
                          onChange={(event) => setTemporaryPassword(event.target.value)}
                          required
                          type="password"
                          value={temporaryPassword}
                        />
                      </label>
                      <p style={{ margin: "8px 0 0", color: "#64748b", fontSize: "12px" }}>
                        Share it securely. The user must change it at first sign-in.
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
                        onClick={() => setActivationUser(null)}
                        type="button"
                      >
                        Cancel
                      </button>
                      <button
                        className="erp-btn erp-btn--primary"
                        disabled={isActivating || temporaryPassword.length < 12}
                        onClick={() => void handleActivateUser()}
                        type="button"
                      >
                        {isActivating ? "Activating..." : "Activate account"}
                      </button>
                    </div>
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
