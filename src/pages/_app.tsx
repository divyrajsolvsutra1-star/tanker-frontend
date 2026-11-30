import "@/styles/globals.css";
import "@/styles/erp.css";
import "react-toastify/dist/ReactToastify.css";
import { useEffect } from "react";
import type { AppProps } from "next/app";
import { Montserrat } from "next/font/google";
import { useRouter } from "next/router";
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

export default function App({ Component, pageProps }: AppProps) {
  return (
    <div className={`${montserrat.variable} app-font-root`}>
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
  const { user, isLoading } = useAuth();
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

  if (user?.mustChangePassword) {
    return <ForcePasswordChange />;
  }

  return (
    <Layout>
      <Component {...pageProps} />
    </Layout>
  );
}
