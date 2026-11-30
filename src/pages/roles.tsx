import { useCallback, useEffect, useState } from "react";
import ErpPageHeader from "@/components/common/ErpPageHeader";
import ErpLoader from "@/components/common/ErpLoader";
import IconActionButton from "@/components/common/IconActionButton";
import {
  CheckCircleIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
} from "@/components/common/Icons";
import {
  ApiError,
  createRole,
  deleteRole,
  getRolePermissions,
  renameRole,
  saveRolePermissions,
} from "@/lib/api";
import type {
  RolePermissionsResponse,
  RolePermissionSet,
  UserRole,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { toast } from "react-toastify";

const moduleLabels: Record<string, string> = {
  dashboard: "Dashboard",
  customers: "Customers & Companies",
  vehicles: "Vehicles",
  washTypesRates: "Wash Types & Rates",
  washEntries: "Wash Entries",
  washStatuses: "Wash Statuses",
  receipts: "Receipts",
  customerLedger: "Customer Ledger",
  cashBank: "Cash & Bank",
  expenses: "Expenses",
  employees: "Employees & Salary",
  accounting: "Accounting",
  reports: "Reports & Export",
  userManagement: "User Management",
  auditLogs: "Activity Logs",
  backups: "Backups",
};

const actionLabels: Record<string, string> = {
  read: "View",
  create: "Create",
  update: "Edit",
  delete: "Delete",
  deactivate: "Deactivate",
  approve: "Approve",
  export: "Export",
};

export default function RolesPage() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<RolePermissionsResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [savingRole, setSavingRole] = useState<UserRole | null>(null);
  const [editingRole, setEditingRole] = useState<UserRole | null>(null);
  const [permissionsDraft, setPermissionsDraft] = useState<Record<string, string[]> | null>(null);
  const [roleNameDraft, setRoleNameDraft] = useState("");
  const [roleDialog, setRoleDialog] = useState<{ role: UserRole | null } | null>(null);
  const [savingRoleDefinition, setSavingRoleDefinition] = useState(false);
  const [roleToDelete, setRoleToDelete] = useState<RolePermissionSet | null>(null);
  const [deletingRole, setDeletingRole] = useState(false);

  const loadPermissions = useCallback(() => {
    setIsLoading(true);
    void getRolePermissions()
      .then((result) => {
        setSettings(result);
        setErrorMessage("");
      })
      .catch((error: unknown) => {
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : "Could not load role permissions.",
        );
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadPermissions);
  }, [loadPermissions]);

  function openPermissions(role: RolePermissionSet) {
    setEditingRole(role.role);
    setPermissionsDraft(
      Object.fromEntries(
        Object.entries(role.permissions).map(([moduleName, actions]) => [
          moduleName,
          [...actions],
        ]),
      ),
    );
  }

  function closePermissions() {
    setEditingRole(null);
    setPermissionsDraft(null);
  }

  const CRUD_ACTIONS = [
    { key: "read", label: "View" },
    { key: "create", label: "Create" },
    { key: "update", label: "Edit" },
    { key: "delete", label: "Delete" },
  ];

  function togglePermission(
    roleName: UserRole,
    moduleName: string,
    action: string,
    enabled: boolean,
  ) {
    if (editingRole !== roleName) return;
    setPermissionsDraft((current) => {
      if (!current) return current;
      const currentActions = current[moduleName] ?? [];
      let nextActions = [...currentActions];

      if (enabled) {
        nextActions.push(action);
        if (action === "read") nextActions.push("export");
        if (action === "update") nextActions.push("deactivate", "approve");
      } else {
        nextActions = nextActions.filter((item) => item !== action);
        if (action === "read") {
          nextActions = [];
        }
        if (action === "update") {
          nextActions = nextActions.filter((item) => item !== "deactivate" && item !== "approve");
        }
      }

      return {
        ...current,
        [moduleName]: Array.from(new Set(nextActions)),
      };
    });
  }

  function toggleModuleAll(
    roleName: UserRole,
    moduleName: string,
    enableAll: boolean,
  ) {
    if (editingRole !== roleName) return;
    setPermissionsDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        [moduleName]: enableAll
          ? ["read", "create", "update", "delete", "deactivate", "approve", "export"]
          : [],
      };
    });
  }

  async function savePermissions(role: RolePermissionSet) {
    setSavingRole(role.role);
    setErrorMessage("");

    try {
      const saved = await saveRolePermissions(role.role, role.permissions);
      setSettings((current) =>
        current
          ? {
              ...current,
              roles: current.roles.map((item) =>
                item.role === role.role ? saved : item,
              ),
            }
          : current,
      );
      toast.success(`${role.name} permissions saved successfully.`);
      closePermissions();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : "Could not save role permissions.",
      );
    } finally {
      setSavingRole(null);
    }
  }

  function openRoleDialog(role: RolePermissionSet | null) {
    setRoleDialog({ role: role?.role ?? null });
    setRoleNameDraft(role?.name ?? "");
    setErrorMessage("");
  }

  async function saveRoleDefinition() {
    if (!roleDialog) return;
    setSavingRoleDefinition(true);
    setErrorMessage("");

    try {
      if (roleDialog.role) {
        await renameRole(roleDialog.role, roleNameDraft);
        toast.success("Role updated successfully.");
      } else {
        await createRole(roleNameDraft);
        toast.success("Role created successfully.");
      }
      setRoleDialog(null);
      await loadPermissions();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : "Could not save this role.",
      );
    } finally {
      setSavingRoleDefinition(false);
    }
  }

  async function removeRole() {
    if (!roleToDelete) return;
    setDeletingRole(true);
    setErrorMessage("");

    try {
      await deleteRole(roleToDelete.role);
      setRoleToDelete(null);
      toast.success(`${roleToDelete.name} role deleted.`);
      await loadPermissions();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : "Could not delete this role.",
      );
    } finally {
      setDeletingRole(false);
    }
  }

  if (user?.role !== "owner_admin") {
    return (
      <div className="erp-module">
        <div className="erp-card" style={{ padding: "32px", textAlign: "center" }}>
          <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#0f172a" }}>Access Restricted</h2>
          <p style={{ color: "#64748b", margin: "8px 0 0" }}>
            Only Owner / Admin users have permission to configure security roles and permissions.
          </p>
        </div>
      </div>
    );
  }

  const selectedRole = settings?.roles.find((role) => role.role === editingRole);

  return (
    <div className="erp-module">
      <ErpPageHeader
        title="Role-Based Access Control"
        description="Configure granular module permissions and operational authorization matrices for each staff role."
        actions={
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={() => openRoleDialog(null)}
            >
              <PlusIcon size={16} />
              <span>Create role</span>
            </button>
            <button
              type="button"
              className="erp-btn erp-btn--secondary"
              onClick={() => void loadPermissions()}
              disabled={isLoading}
            >
              <RefreshIcon size={16} />
              <span>Reload Roles</span>
            </button>
          </div>
        }
      />

      {errorMessage && (
        <div className="erp-alert erp-alert--danger" role="alert">
          {errorMessage}
        </div>
      )}

      {isLoading ? (
        <ErpLoader message="Loading security matrices & staff roles..." />
      ) : settings ? (
        <div className="erp-card" style={{ overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr style={{ background: "#f8fafc", color: "#475569", fontSize: "12px" }}>
                  <th scope="col" style={{ padding: "14px 20px" }}>Role</th>
                  <th scope="col" style={{ padding: "14px 20px" }}>Assigned permissions</th>
                  <th scope="col" style={{ padding: "14px 20px", textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {settings.roles.length === 0 && (
                  <tr>
                    <td colSpan={3} style={{ padding: "24px", textAlign: "center", color: "#64748b" }}>
                      No roles yet. Create a role to get started.
                    </td>
                  </tr>
                )}
                {settings.roles.map((role) => {
                  const isOwnerAdmin = role.role === "owner_admin";
                  const grantedActions = Object.values(role.permissions).reduce(
                    (total, actions) => total + actions.length,
                    0,
                  );
                  const grantedModules = Object.values(role.permissions).filter(
                    (actions) => actions.length > 0,
                  ).length;

                  return (
                    <tr key={role.role} style={{ borderTop: "1px solid #e2e8f0" }}>
                      <th scope="row" style={{ padding: "16px 20px", color: "#0f172a", fontSize: "14px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span>{role.name}</span>
                          {isOwnerAdmin && (
                            <span className="erp-pill erp-pill--company" style={{ fontSize: "10.5px" }}>
                              Protected System Role
                            </span>
                          )}
                        </div>
                      </th>
                      <td style={{ padding: "16px 20px", color: "#64748b", fontSize: "13px" }}>
                        {isOwnerAdmin
                          ? "Full Access (Unrestricted)"
                          : `${grantedModules} modules - ${grantedActions} actions`}
                      </td>
                      <td style={{ padding: "16px 20px", textAlign: "right" }}>
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", flexWrap: "wrap" }}>
                          <IconActionButton
                            action="edit"
                            onClick={() => openRoleDialog(role)}
                            title={isOwnerAdmin ? "The Owner/Admin role cannot be edited." : "Edit role name"}
                            disabled={isOwnerAdmin}
                          />
                          <button
                            type="button"
                            className="erp-btn erp-btn--secondary"
                            onClick={() => openPermissions(role)}
                          >
                            Manage permissions
                          </button>
                          <IconActionButton
                            action="delete"
                            onClick={() => {
                              setErrorMessage("");
                              setRoleToDelete(role);
                            }}
                            title={isOwnerAdmin ? "The Owner/Admin role cannot be deleted." : "Delete role"}
                            disabled={isOwnerAdmin}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {selectedRole && settings && (
        <div
          className="modal-overlay"
          onClick={() => savingRole === null && closePermissions()}
        >
          <section
            aria-labelledby="role-permissions-title"
            aria-modal="true"
            className="modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            style={{ maxWidth: "1000px", width: "calc(100% - 32px)", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
          >
            <header className="modal-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px" }}>
              <div>
                <h2 className="modal-title" id="role-permissions-title">
                  {selectedRole.name} permissions
                </h2>
                <p style={{ margin: "6px 0 0", color: "#64748b", fontSize: "12px" }}>
                  Unchecked actions are denied. Dashboard data remains a read-only summary.
                </p>
              </div>
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={closePermissions}
                disabled={savingRole !== null}
                aria-label="Close permissions"
              >
                Close
              </button>
            </header>

            <div className="modal-body" style={{ overflowY: "auto" }}>
              {errorMessage && (
                <div className="erp-alert erp-alert--danger" role="alert" style={{ marginBottom: "12px" }}>
                  {errorMessage}
                </div>
              )}

              {selectedRole.role === "owner_admin" && (
                <div
                  className="erp-alert erp-alert--success"
                  style={{
                    marginBottom: "16px",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    color: "#166534",
                  }}
                >
                  <span style={{ fontSize: "16px" }}>🔒</span>
                  <div>
                    <strong>Protected System Role:</strong> Owner / Admin has permanent, unrestricted authorization to all modules and actions. These permissions cannot be edited or removed.
                  </div>
                </div>
              )}

              {/* 1. SEPARATE DASHBOARD CARD - Read-Only Access, NO CRUD Checkboxes */}
              {settings.modules.includes("dashboard") && (
                <div
                  style={{
                    background: "linear-gradient(135deg, #f0fdfa 0%, #e6fffa 100%)",
                    border: "1.5px solid #99f6e4",
                    borderRadius: "10px",
                    padding: "16px 20px",
                    marginBottom: "18px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "16px",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <strong style={{ fontSize: "14.5px", color: "#0f766e" }}>
                        Dashboard & Business Analytics Overview
                      </strong>
                      <span className="erp-pill erp-pill--company" style={{ fontSize: "11px" }}>
                        Live KPIs & Summary
                      </span>
                    </div>
                    <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#475569" }}>
                      Executive live stats, revenue summaries, vehicle queue counters, and liquidity. Dashboard has no create, edit or delete actions.
                    </p>
                  </div>

                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "13px",
                      fontWeight: 700,
                      color: (permissionsDraft?.["dashboard"] ?? []).includes("read") || selectedRole.role === "owner_admin" ? "#0f766e" : "#64748b",
                      background: "#ffffff",
                      padding: "8px 16px",
                      borderRadius: "8px",
                      border: `1.5px solid ${(permissionsDraft?.["dashboard"] ?? []).includes("read") || selectedRole.role === "owner_admin" ? "#0f766e" : "#cbd5e1"}`,
                      cursor: selectedRole.role === "owner_admin" ? "not-allowed" : "pointer",
                      boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
                      userSelect: "none",
                      opacity: selectedRole.role === "owner_admin" ? 0.85 : 1,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={(permissionsDraft?.["dashboard"] ?? []).includes("read") || selectedRole.role === "owner_admin"}
                      disabled={selectedRole.role === "owner_admin"}
                      onChange={(event) =>
                        togglePermission(
                          selectedRole.role,
                          "dashboard",
                          "read",
                          event.target.checked
                        )
                      }
                      style={{ accentColor: "#0f766e", width: "16px", height: "16px" }}
                    />
                    <span>Allow Dashboard Access</span>
                  </label>
                </div>
              )}

              {/* 2. OPERATIONAL & MASTER MODULES (Strictly View, Create, Edit, Delete) */}
              <div style={{ marginBottom: "10px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "13px", fontWeight: 700, color: "#1e293b", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  Operational & Master Modules Authorization (CRUD)
                </span>
                <span style={{ fontSize: "12px", color: "#64748b" }}>
                  Active/Inactive status and PDF/CSV export are accessible automatically with View permissions.
                </span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                  gap: "14px",
                }}
              >
                {settings.modules
                  .filter((m) => m !== "dashboard")
                  .map((moduleName) => {
                    const moduleActions = permissionsDraft?.[moduleName] ?? [];
                    const isOwnerAdmin = selectedRole.role === "owner_admin";
                    const allCrudChecked = isOwnerAdmin || CRUD_ACTIONS.every((a) => moduleActions.includes(a.key));

                    return (
                      <fieldset
                        key={moduleName}
                        style={{
                          minWidth: 0,
                          border: "1px solid #e2e8f0",
                          borderRadius: "8px",
                          padding: "12px 14px",
                          background: "#ffffff",
                        }}
                      >
                        <legend
                          style={{
                            padding: "0 6px",
                            fontSize: "13px",
                            fontWeight: 700,
                            color: "#0f172a",
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                          }}
                        >
                          <span>{moduleLabels[moduleName] ?? moduleName}</span>
                          {!isOwnerAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                toggleModuleAll(selectedRole.role, moduleName, !allCrudChecked)
                              }
                              style={{
                                border: "none",
                                background: "none",
                                color: allCrudChecked ? "#dc2626" : "#0f766e",
                                fontSize: "11px",
                                cursor: "pointer",
                                fontWeight: 600,
                                padding: "0 4px",
                              }}
                            >
                              {allCrudChecked ? "Clear" : "All"}
                            </button>
                          )}
                        </legend>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
                          {CRUD_ACTIONS.map((action) => {
                            const isChecked = isOwnerAdmin || moduleActions.includes(action.key);
                            return (
                              <label
                                key={action.key}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "6px",
                                  fontSize: "12px",
                                  color: isChecked ? "#0f766e" : "#64748b",
                                  background: isChecked ? "#f0fdfa" : "#f8fafc",
                                  border: `1.5px solid ${isChecked ? "#0f766e" : "#e2e8f0"}`,
                                  padding: "5px 10px",
                                  borderRadius: "6px",
                                  cursor: isOwnerAdmin ? "not-allowed" : "pointer",
                                  userSelect: "none",
                                  fontWeight: isChecked ? 700 : 500,
                                  transition: "all 0.15s ease",
                                  opacity: isOwnerAdmin ? 0.85 : 1,
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  disabled={isOwnerAdmin}
                                  onChange={(event) =>
                                    togglePermission(
                                      selectedRole.role,
                                      moduleName,
                                      action.key,
                                      event.target.checked,
                                    )
                                  }
                                  style={{ accentColor: "#0f766e", width: "14px", height: "14px" }}
                                />
                                {action.label}
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>
                    );
                  })}
              </div>
            </div>

            <footer className="modal-footer">
              <button
                type="button"
                className="erp-btn erp-btn--secondary"
                onClick={closePermissions}
                disabled={savingRole !== null}
              >
                Close
              </button>
              <button
                type="button"
                className="erp-btn erp-btn--primary"
                disabled={selectedRole.role === "owner_admin" || savingRole !== null}
                onClick={() =>
                  void savePermissions({
                    role: selectedRole.role,
                    name: selectedRole.name,
                    permissions: permissionsDraft ?? selectedRole.permissions,
                  })
                }
              >
                {selectedRole.role === "owner_admin"
                  ? "Permissions Locked (Full Access)"
                  : savingRole === selectedRole.role
                  ? "Saving..."
                  : "Save permissions"}
              </button>
            </footer>
          </section>
        </div>
      )}

      {roleDialog && (
        <div
          className="modal-overlay"
          onClick={() => !savingRoleDefinition && setRoleDialog(null)}
        >
          <form
            aria-labelledby="role-form-title"
            aria-modal="true"
            className="modal"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              void saveRoleDefinition();
            }}
            role="dialog"
          >
            <div className="modal-header">
              <h2 className="modal-title" id="role-form-title">
                {roleDialog.role ? "Edit role" : "Create role"}
              </h2>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label" htmlFor="role-name">Role name</label>
                <input
                  autoFocus
                  className="form-input"
                  id="role-name"
                  maxLength={60}
                  minLength={2}
                  onChange={(event) => setRoleNameDraft(event.target.value)}
                  required
                  value={roleNameDraft}
                />
              </div>
              {roleDialog.role && (
                <p style={{ margin: "8px 0 0", color: "#64748b", fontSize: "12px" }}>
                  Renaming keeps existing user assignments and permissions.
                </p>
              )}
              {errorMessage && (
                <div className="erp-alert erp-alert--danger" role="alert" style={{ marginTop: "12px" }}>
                  {errorMessage}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                className="erp-btn erp-btn--secondary"
                disabled={savingRoleDefinition}
                onClick={() => setRoleDialog(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="erp-btn erp-btn--primary"
                disabled={savingRoleDefinition}
                type="submit"
              >
                {savingRoleDefinition ? "Saving..." : "Save role"}
              </button>
            </div>
          </form>
        </div>
      )}

      {roleToDelete && (
        <div
          className="modal-overlay"
          onClick={() => !deletingRole && setRoleToDelete(null)}
        >
          <section
            aria-describedby="delete-role-description"
            aria-labelledby="delete-role-title"
            aria-modal="true"
            className="modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="modal-header">
              <h2 className="modal-title" id="delete-role-title">Delete role?</h2>
            </div>
            <div className="modal-body">
              <p id="delete-role-description">
                Permanently delete the {roleToDelete.name} role? Roles assigned to users cannot be deleted.
              </p>
              {errorMessage && (
                <div className="erp-alert erp-alert--danger" role="alert">
                  {errorMessage}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                className="erp-btn erp-btn--secondary"
                disabled={deletingRole}
                onClick={() => setRoleToDelete(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="erp-btn erp-btn--secondary"
                disabled={deletingRole}
                onClick={() => void removeRole()}
                type="button"
              >
                <TrashIcon size={16} />
                {deletingRole ? "Deleting..." : "Delete role"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
