import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import {
  acceptInvitation,
  changePassword as changePasswordRequest,
  getCurrentUser,
  login,
  logout,
} from "@/lib/api";
import type { AuthUser, PermissionMap } from "@/lib/api";

export type PermissionAction =
  | "view"
  | "create"
  | "update"
  | "delete"
  | "deactivate"
  | "approve"
  | "export";

interface AuthContextValue {
  user: AuthUser | null;
  permissions: PermissionMap;
  isLoading: boolean;
  /** True when the signed-in user may perform `action` on `moduleName`. */
  can: (moduleName: string, action: PermissionAction) => boolean;
  /** "global" (all records), "own" (only their own) or null (no access). */
  viewScope: (moduleName: string) => "global" | "own" | null;
  signIn: (email: string, password: string) => Promise<void>;
  activateAccount: (token: string, password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permissions, setPermissions] = useState<PermissionMap>({});
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    getCurrentUser()
      .then(({ user: currentUser, permissions: perms }) => {
        if (!active) return;
        setUser(currentUser);
        setPermissions(perms ?? {});
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
        setPermissions({});
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const result = await login(email, password);
      setUser(result.user);
      setPermissions(result.permissions ?? {});
    },
    [],
  );

  const activateAccount = useCallback(
    async (token: string, password: string) => {
      const result = await acceptInvitation(token, password);
      setUser(result.user);
      setPermissions(result.permissions ?? {});
    },
    [],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const result = await changePasswordRequest(currentPassword, newPassword);
      setUser(result.user);
    },
    [],
  );

  const signOut = useCallback(async () => {
    try {
      await logout();
    } finally {
      setUser(null);
      setPermissions({});
    }
  }, []);

  const viewScope = useCallback(
    (moduleName: string): "global" | "own" | null => {
      if (user?.role === "owner_admin" || user?.role === "admin") {
        return "global";
      }
      const actions = permissions[moduleName] ?? [];
      if (actions.includes("view_global") || actions.includes("read")) return "global";
      if (actions.includes("view_own")) return "own";
      return null;
    },
    [user?.role, permissions],
  );

  const can = useCallback(
    (moduleName: string, action: PermissionAction) => {
      // Owner and Admin roles hold absolute full permissions across all modules
      if (user?.role === "owner_admin" || user?.role === "admin") {
        return true;
      }
      const actions = permissions[moduleName] ?? [];
      if (action === "view") {
        return (
          actions.includes("view_global") ||
          actions.includes("view_own") ||
          actions.includes("read") ||
          actions.includes("view")
        );
      }
      return actions.includes(action) || (action === "update" && actions.includes("edit"));
    },
    [user?.role, permissions],
  );

  const value = useMemo(
    () => ({ user, permissions, isLoading, can, viewScope, signIn, activateAccount, changePassword, signOut }),
    [user, permissions, isLoading, can, viewScope, signIn, activateAccount, changePassword, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return context;
}
