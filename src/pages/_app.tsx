import "@/styles/globals.css";
import "@/styles/erp.css";
import "@/styles/tanker-hero.css";
import "@/styles/responsive.css";
import "react-toastify/dist/ReactToastify.css";
import { useEffect } from "react";
import type { AppProps } from "next/app";
import Head from "next/head";
import { Montserrat } from "next/font/google";
import { useRouter } from "next/router";
import Link from "next/link";
import { ToastContainer } from "react-toastify";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import Layout from "@/components/Layout";
import ForcePasswordChange from "@/components/ForcePasswordChange";
import RouteProgressBar from "@/components/common/RouteProgressBar";
import AppInitialLoader from "@/components/common/AppInitialLoader";

const montserrat = Montserrat({
  display: "swap",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-montserrat",
});

const routeModules: Record<string, string> = {
  "/daily-sales": "washEntries",
  "/returns": "washStatuses",
  "/customers": "customers",
  "/vehicles": "vehicles",
  "/wash-entries": "washEntries",
  "/wash-types": "washTypesRates",
  "/wash-areas": "washAreas",
  "/ledger": "customerLedger",
  "/adjustments": "adjustmentPayments",
  "/bank-accounts": "cashBank",
  "/expenses": "expenses",
  "/expense-categories": "expenses",
  "/employees": "employees",
  "/salary": "salary",
  "/accounting": "accounting",
  "/reports": "reports",
  "/users": "userManagement",
  "/roles": "userManagement",
  "/audit": "auditLogs",
  "/settings": "auditLogs",
};

export default function App({ Component, pageProps }: AppProps) {
  return (
    <div className={`${montserrat.variable} app-font-root`}>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      {/* Dropdowns and row menus portal onto document.body, outside this
          wrapper - :root keeps them on the same font. */}
      <style
        dangerouslySetInnerHTML={{
          __html: `:root{--font-montserrat:${montserrat.style.fontFamily};}`,
        }}
      />
      <AuthProvider>
        <RouteProgressBar />
        <AuthenticatedApp Component={Component} pageProps={pageProps} />
        <ToastContainer
          position="top-right"
          autoClose={3500}
          hideProgressBar={false}
          newestOnTop
          closeOnClick
          rtl={false}
          pauseOnFocusLoss
          draggable
          pauseOnHover
          theme="light"
          style={{ zIndex: 99999, fontSize: "13.5px", fontFamily: "var(--font-montserrat), sans-serif" }}
        />
      </AuthProvider>
    </div>
  );
}

function AuthenticatedApp({
  Component,
  pageProps,
}: Pick<AppProps, "Component" | "pageProps">) {
  const router = useRouter();
  const { user, isLoading, can } = useAuth();
  const isPublicRoute =
    router.pathname === "/login" ||
    router.pathname === "/activate";

  useEffect(() => {
    if (!isPublicRoute && !isLoading && !user) {
      void router.replace("/login");
    }
  }, [isPublicRoute, isLoading, router, user]);

  if (!isPublicRoute && (isLoading || !user)) {
    return <AppInitialLoader />;
  }

  if (user?.mustChangePassword && !user.employeeId) {
    return <ForcePasswordChange />;
  }

  const requiredModule = routeModules[router.pathname];
  const dashboardDenied = router.pathname === "/dashboard" && Boolean(user?.employeeId);
  const permissionDenied =
    Boolean(user) &&
    !isPublicRoute &&
    (dashboardDenied ||
      (requiredModule !== undefined && !can(requiredModule, "view")));

  if (permissionDenied) {
    return (
      <Layout>
        <div className="erp-card" role="alert" style={{ maxWidth: "640px", margin: "48px auto", padding: "28px", textAlign: "center" }}>
          <h2 style={{ color: "#0f172a", fontSize: "18px", fontWeight: 700 }}>
            Access restricted
          </h2>
          <p style={{ color: "#475569", margin: "10px 0 18px" }}>
            {dashboardDenied
              ? "Dashboard access is not available for linked employee accounts."
              : "Your role does not have view permission for this module. Ask an Owner/Admin to update your role permissions."}
          </p>
          {user?.employeeId && can("washEntries", "view") && (
            <Link className="erp-btn erp-btn--primary" href="/wash-entries">
              Open assigned wash entries
            </Link>
          )}
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Component {...pageProps} />
    </Layout>
  );
}
