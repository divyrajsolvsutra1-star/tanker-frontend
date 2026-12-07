import { useRouter } from "next/router";
import Image from "next/image";
import { useAuth } from "@/lib/auth-context";
import Link from "next/link";
import { ReactNode, useEffect, useMemo, useState } from "react";
import {
  DashboardIcon,
  DailySalesIcon,
  ReturnsIcon,
  CustomersIcon,
  VehiclesIcon,
  WashEntriesIcon,
  WashTypesIcon,
  DropletIcon,
  LedgerIcon,
  BankAccountsIcon,
  ExpensesIcon,
  EmployeesIcon,
  SalaryIcon,
  AccountingIcon,
  ReportsIcon,
  UsersIcon,
  RolesIcon,
  AuditIcon,
  SettingsIcon,
  BellIcon,
  PlusIcon,
  ArrowUpIcon,
  MenuIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
} from "@/components/common/Icons";
import {
  QuickCustomerModal,
  QuickVehicleModal,
  QuickWashTypeModal,
  QuickBankAccountModal,
  QuickEmployeeModal,
  QuickExpenseCategoryModal,
  QuickMasterPaletteModal,
} from "@/components/quick-masters";

interface LayoutProps {
  children: ReactNode;
  title?: string;
  description?: string;
}

/** Turns a role key such as "entry_operator" into "Entry Operator". */
function formatRoleName(role?: string): string {
  if (!role) return "";
  return role
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

interface MenuItem {
  icon: ReactNode;
  label: string;
  href: string;
  /** `null` means the entry is outside the permission matrix. */
  module: string | null;
  /** Pinned, visually emphasised entry - the screen used all day. */
  highlight?: boolean;
}

interface MenuSection {
  section: string;
  items: MenuItem[];
}

const featuredMenuItem: MenuItem = {
  icon: <WashEntriesIcon size={17} />,
  label: "Wash Entries",
  href: "/wash-entries",
  module: "washEntries",
  highlight: true,
};

const menuItems: MenuSection[] = [
  {
    section: "MAIN",
    items: [
      { icon: <DashboardIcon size={17} />, label: "Dashboard", href: "/dashboard", module: null },
      { icon: <DailySalesIcon size={17} />, label: "Daily Sales", href: "/daily-sales", module: "washEntries" },
      { icon: <ReturnsIcon size={17} />, label: "Cancellations", href: "/returns", module: "washStatuses" },
    ],
  },
  {
    section: "OPERATIONS",
    items: [
      { icon: <CustomersIcon size={17} />, label: "Customers", href: "/customers", module: "customers" },
      { icon: <VehiclesIcon size={17} />, label: "Vehicles", href: "/vehicles", module: "vehicles" },
      { icon: <WashTypesIcon size={17} />, label: "Wash Types", href: "/wash-types", module: "washTypesRates" },
      { icon: <DropletIcon size={17} />, label: "Wash Areas", href: "/wash-areas", module: "washTypesRates" },
    ],
  },
  {
    section: "FINANCE",
    items: [
      { icon: <LedgerIcon size={17} />, label: "Ledger", href: "/ledger", module: "customerLedger" },
      { icon: <BankAccountsIcon size={17} />, label: "Bank Accounts", href: "/bank-accounts", module: "cashBank" },
      { icon: <ExpensesIcon size={17} />, label: "Expenses", href: "/expenses", module: "expenses" },
      { icon: <ExpensesIcon size={17} />, label: "Expense Categories", href: "/expense-categories", module: "expenses" },
      { icon: <EmployeesIcon size={17} />, label: "Employees", href: "/employees", module: "employees" },
      { icon: <SalaryIcon size={17} />, label: "Salary", href: "/salary", module: "salary" },
    ],
  },
  {
    section: "ACCOUNTING",
    items: [
      { icon: <AccountingIcon size={17} />, label: "Accounting", href: "/accounting", module: "accounting" },
      { icon: <ReportsIcon size={17} />, label: "Reports", href: "/reports", module: "reports" },
    ],
  },
  {
    section: "SETUP",
    items: [
      { icon: <UsersIcon size={17} />, label: "Users", href: "/users", module: "userManagement" },
      { icon: <RolesIcon size={17} />, label: "Roles", href: "/roles", module: "userManagement" },
      { icon: <AuditIcon size={17} />, label: "Audit Logs", href: "/audit", module: "auditLogs" },
      { icon: <SettingsIcon size={17} />, label: "Settings", href: "/settings", module: "auditLogs" },
    ],
  },
];

export default function Layout({ children, title }: LayoutProps) {
  const router = useRouter();
  const { user, signOut, can } = useAuth();

  // Global Quick Master States
  const [showPalette, setShowPalette] = useState(false);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [showWashTypeModal, setShowWashTypeModal] = useState(false);
  const [showBankModal, setShowBankModal] = useState(false);
  const [showEmployeeModal, setShowEmployeeModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  // Sidebar starts collapsed (icons only on desktop, off-canvas drawer on mobile/tablet).
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.innerWidth <= 900) {
      setSidebarOpen(false);
      return;
    }
    try {
      const saved = window.localStorage.getItem("tanker.sidebarOpen");
      if (saved === "true") setSidebarOpen(true);
    } catch {
      /* storage unavailable - keep default collapsed */
    }
  }, []);

  // Auto-close mobile drawer on route change or Escape key
  useEffect(() => {
    const closeOnMobile = () => {
      if (typeof window !== "undefined" && window.innerWidth <= 900) {
        setSidebarOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeOnMobile();
    };
    router.events.on("routeChangeStart", closeOnMobile);
    window.addEventListener("keydown", handleEsc);
    return () => {
      router.events.off("routeChangeStart", closeOnMobile);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [router.events]);

  const toggleSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try {
        if (typeof window === "undefined" || window.innerWidth > 900) {
          window.localStorage.setItem("tanker.sidebarOpen", String(next));
        }
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  useEffect(() => {
    const updateScrollControl = () => setShowScrollTop(window.scrollY > 420);
    const initialFrame = window.requestAnimationFrame(updateScrollControl);
    window.addEventListener("scroll", updateScrollControl, { passive: true });

    return () => {
      window.cancelAnimationFrame(initialFrame);
      window.removeEventListener("scroll", updateScrollControl);
    };
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (user?.employeeId) return;
      // Ignore if user is inside input, textarea, or select
      const target = e.target as HTMLElement | null;
      const isInput =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

      if (isInput) return;

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === "m") {
          e.preventDefault();
          setShowPalette((prev) => !prev);
        } else if (key === "c") {
          e.preventDefault();
          setShowCustomerModal(true);
        } else if (key === "v") {
          e.preventDefault();
          setShowVehicleModal(true);
        } else if (key === "t") {
          e.preventDefault();
          setShowWashTypeModal(true);
        } else if (key === "w") {
          e.preventDefault();
          void router.push("/wash-entries?action=new");
        } else if (key === "e") {
          e.preventDefault();
          void router.push("/expenses?action=new");
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [router, user?.employeeId]);

  const isPublicRoute = router.pathname === "/login" || router.pathname === "/activate";

  const currentItem = useMemo(() => {
    return [
      { ...featuredMenuItem, section: "MAIN" },
      ...menuItems.flatMap((s) => s.items.map((i) => ({ ...i, section: s.section }))),
    ]
      .find((i) => i.href === router.pathname);
  }, [router.pathname]);

  const showFeaturedMenuItem =
    user?.role === "owner_admin" || user?.role === "admin" || can("washEntries", "view");

  // Only show sections/items the signed-in role may actually open.
  const visibleMenu = useMemo(() => {
    const isFullAdmin = user?.role === "owner_admin" || user?.role === "admin";
    if (isFullAdmin) return menuItems;

    return menuItems
      .map((section) => ({
        ...section,
        items: section.items.filter((item) =>
          item.module === null
            ? !user?.employeeId && item.href === "/dashboard"
            : can(item.module, "view"),
        ),
      }))
      .filter((section) => section.items.length > 0);
  }, [user?.employeeId, user?.role, can]);

  if (isPublicRoute) {
    return <>{children}</>;
  }

  if (!user) {
    return null;
  }

  const handleSignOut = async () => {
    await signOut();
    await router.push("/login");
  };

  const displayTitle = title || currentItem?.label || "Dashboard";
  const displaySection = currentItem?.section || "Operations";

  return (
    <main className={`app-layout ${sidebarOpen ? "" : "app-layout--sidebar-collapsed"}`}>
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      {/* Collapsible sidebar: icons only when collapsed, full labels when open */}
      <aside className={`sidebar ${sidebarOpen ? "" : "sidebar--collapsed"}`}>
        <button
          type="button"
          className="sidebar-logo sidebar-toggle"
          onClick={toggleSidebar}
          title={sidebarOpen ? "Collapse menu" : "Expand menu"}
          aria-label={sidebarOpen ? "Collapse menu" : "Expand menu"}
          aria-expanded={sidebarOpen}
        >
          <div className="sidebar-brand">
            {sidebarOpen ? (
              <span className="sidebar-brand-logo-shell">
                <Image
                  src="/logo/croma-logo.png"
                  alt="Croma Quality Service"
                  width={600}
                  height={200}
                  priority
                  className="sidebar-brand-logo"
                />
              </span>
            ) : (
              <span className="sidebar-brand-logo-shell sidebar-brand-logo-shell--compact">
                <Image
                  src="/logo/croma-logo.png"
                  alt="Croma Quality Service"
                  width={600}
                  height={200}
                  priority
                  className="sidebar-brand-logo"
                />
              </span>
            )}
          </div>
        </button>

        {showFeaturedMenuItem && (
          <div className="sidebar-featured-entry">
            <Link
              href={featuredMenuItem.href}
              prefetch
              title={sidebarOpen ? undefined : featuredMenuItem.label}
              onMouseEnter={() => {
                void router.prefetch(featuredMenuItem.href);
              }}
              aria-current={router.pathname === featuredMenuItem.href ? "page" : undefined}
              className={`sidebar-link sidebar-link--highlight ${router.pathname === featuredMenuItem.href ? "active" : ""
                }`}
            >
              <span className="sidebar-icon">{featuredMenuItem.icon}</span>
              <span className="sidebar-text">{featuredMenuItem.label}</span>
              {sidebarOpen && (
                <span className="sidebar-featured-chevron" aria-hidden="true">
                  <ChevronRightIcon size={16} />
                </span>
              )}
            </Link>
          </div>
        )}

        <nav className="sidebar-menu">
          {visibleMenu.map((section) => (
            <div key={section.section} className="sidebar-section">
              <div className="sidebar-label">{section.section}</div>
              <ul className="sidebar-nav">
                {section.items.map((item) => {
                  const isActive = router.pathname === item.href;
                  return (
                    <li key={item.href} className="sidebar-item">
                      <Link
                        href={item.href}
                        prefetch
                        title={sidebarOpen ? undefined : item.label}
                        onMouseEnter={() => {
                          void router.prefetch(item.href);
                        }}
                        aria-current={isActive ? "page" : undefined}
                        className={`sidebar-link ${isActive ? "active" : ""} ${item.highlight && isActive ? "sidebar-link--highlight" : ""
                          }`}
                      >
                        <span className="sidebar-icon">{item.icon}</span>
                        <span className="sidebar-text">{item.label}</span>
                        {isActive && sidebarOpen && (
                          <span className="sidebar-link__chevron" aria-hidden="true">
                            <ChevronRightIcon size={15} />
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      <button
        type="button"
        className={`sidebar-edge-toggle ${sidebarOpen ? "" : "sidebar-edge-toggle--collapsed"}`}
        onClick={toggleSidebar}
        title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        aria-expanded={sidebarOpen}
      >
        {sidebarOpen ? <ChevronLeftIcon size={14} /> : <ChevronRightIcon size={14} />}
      </button>

      {/* Main Content Area */}
      <div className="main-content">
        {/* Modern Topbar matching Drixo ERP */}
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="topbar-menu-btn"
              onClick={toggleSidebar}
              title={sidebarOpen ? "Collapse menu" : "Open menu"}
              aria-label={sidebarOpen ? "Collapse menu" : "Open menu"}
              aria-expanded={sidebarOpen}
            >
              <MenuIcon size={18} />
            </button>
            <div className="topbar-breadcrumb">
              <span className="topbar-crumb-home" aria-hidden="true">
                <DashboardIcon size={15} />
              </span>
              <span className="topbar-section-pill">{displaySection}</span>
              <span className="topbar-sep">&rsaquo;</span>
              <span className="topbar-page-name">{displayTitle}</span>
            </div>
          </div>

          <div className="topbar-actions">
            {/* Quick Master & Action Button */}
            {!user.employeeId && (
              <button
                type="button"
                className="topbar-quick-master-btn"
                title="Quick Masters & Fast Actions (Alt + M)"
                onClick={() => setShowPalette(true)}
              >
                <PlusIcon size={14} />
                <span>Quick Master</span>
                <kbd className="topbar-shortcut-badge">Alt+M</kbd>
              </button>
            )}

            <button
              type="button"
              className="topbar-icon-btn"
              title="Notifications"
              aria-label="Notifications"
            >
              <BellIcon size={17} />
            </button>

            <div className="topbar-user-pill">
              <div className="topbar-avatar">
                {user.displayName?.[0]?.toUpperCase() || user.email?.[0]?.toUpperCase() || "A"}
              </div>
              <div className="topbar-user-info">
                <span className="topbar-user-name">
                  {user.displayName || user.email?.split("@")[0]}
                </span>
                <span className="topbar-user-role">{formatRoleName(user.role)}</span>
              </div>
              <span className="topbar-user-chevron" aria-hidden="true">
                <ChevronDownIcon size={15} />
              </span>
            </div>

            {can("auditLogs", "view") && (
              <Link href="/settings" className="topbar-btn-pill">
                Settings
              </Link>
            )}

            <button
              onClick={handleSignOut}
              className="topbar-btn-pill topbar-btn-pill--signout"
              type="button"
            >
              Sign out
            </button>
          </div>
        </header>

        <div className="page-container">
          {children}
        </div>
        {showScrollTop && (
          <button
            type="button"
            className="scroll-top-button"
            aria-label="Scroll to top"
            title="Back to top"
            onClick={() => {
              const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
            }}
          >
            <ArrowUpIcon size={18} />
          </button>
        )}
      </div>

      {/* Global Quick Action Palette Modal */}
      <QuickMasterPaletteModal
        isOpen={showPalette}
        onClose={() => setShowPalette(false)}
        onOpenCustomer={() => setShowCustomerModal(true)}
        onOpenVehicle={() => setShowVehicleModal(true)}
        onOpenWashType={() => setShowWashTypeModal(true)}
        onOpenBankAccount={() => setShowBankModal(true)}
        onOpenEmployee={() => setShowEmployeeModal(true)}
        onOpenExpenseCategory={() => setShowCategoryModal(true)}
      />

      {/* Global Quick Master Modals */}
      <QuickCustomerModal
        isOpen={showCustomerModal}
        onClose={() => setShowCustomerModal(false)}
        onSuccess={() => {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("erp:master-created", { detail: { type: "customer" } }));
          }
        }}
      />

      <QuickVehicleModal
        isOpen={showVehicleModal}
        onClose={() => setShowVehicleModal(false)}
        onSuccess={() => {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("erp:master-created", { detail: { type: "vehicle" } }));
          }
        }}
      />

      <QuickWashTypeModal
        isOpen={showWashTypeModal}
        onClose={() => setShowWashTypeModal(false)}
        onSuccess={() => {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("erp:master-created", { detail: { type: "wash-type" } }));
          }
        }}
      />

      <QuickBankAccountModal
        isOpen={showBankModal}
        onClose={() => setShowBankModal(false)}
        onSuccess={() => {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("erp:master-created", { detail: { type: "bank-account" } }));
          }
        }}
      />

      <QuickEmployeeModal
        isOpen={showEmployeeModal}
        onClose={() => setShowEmployeeModal(false)}
        onSuccess={() => {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("erp:master-created", { detail: { type: "employee" } }));
          }
        }}
      />

      <QuickExpenseCategoryModal
        isOpen={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        onSuccess={() => {
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("erp:master-created", { detail: { type: "expense-category" } }));
          }
        }}
      />
    </main>
  );
}
