import { TruckIcon } from "@/components/common/Icons";

export default function AppInitialLoader() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "radial-gradient(circle at 50% 30%, #f0fdfa 0%, #f8fafc 70%)",
        padding: "24px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          maxWidth: "360px",
          width: "100%",
          padding: "36px 28px",
          borderRadius: "16px",
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          boxShadow: "0 20px 40px -15px rgba(15, 23, 42, 0.08), 0 0 1px rgba(15, 23, 42, 0.08)",
          animation: "erpFadeIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
        }}
      >
        {/* Animated Brand Emblem */}
        <div
          style={{
            width: "56px",
            height: "56px",
            borderRadius: "14px",
            background: "linear-gradient(135deg, #0f766e 0%, #0d9488 100%)",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 10px 25px -5px rgba(15, 118, 110, 0.35)",
            marginBottom: "16px",
            position: "relative",
          }}
        >
          <TruckIcon size={28} />
          <span
            style={{
              position: "absolute",
              inset: "-3px",
              borderRadius: "17px",
              border: "2px solid rgba(20, 184, 166, 0.3)",
              animation: "erpPing 2s cubic-bezier(0, 0, 0.2, 1) infinite",
            }}
          />
        </div>

        {/* Brand Text */}
        <h1
          style={{
            margin: 0,
            fontSize: "17px",
            fontWeight: 800,
            letterSpacing: "0.5px",
            color: "#0f172a",
          }}
        >
          TANKER WASH
        </h1>
        <p
          style={{
            margin: "3px 0 24px",
            fontSize: "11px",
            fontWeight: 600,
            letterSpacing: "1.2px",
            color: "#64748b",
            textTransform: "uppercase",
          }}
        >
          Enterprise Management
        </p>

        {/* Smooth Loader Bar */}
        <div
          style={{
            width: "100%",
            height: "4px",
            background: "#f1f5f9",
            borderRadius: "999px",
            overflow: "hidden",
            position: "relative",
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width: "45%",
              background: "linear-gradient(90deg, #0f766e, #14b8a6, #2dd4bf)",
              borderRadius: "999px",
              animation: "erpShimmer 1.4s ease-in-out infinite",
            }}
          />
        </div>

        {/* Subtle status label */}
        <span
          style={{
            marginTop: "14px",
            fontSize: "12px",
            fontWeight: 500,
            color: "#94a3b8",
            letterSpacing: "-0.01em",
          }}
        >
          Loading workspace...
        </span>
      </div>

      <style jsx global>{`
        @keyframes erpFadeIn {
          from {
            opacity: 0;
            transform: scale(0.97) translateY(8px);
          }
          to {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
        @keyframes erpShimmer {
          0% {
            left: -45%;
          }
          50% {
            left: 55%;
          }
          100% {
            left: 105%;
          }
        }
        @keyframes erpPing {
          0% {
            transform: scale(1);
            opacity: 0.8;
          }
          75%,
          100% {
            transform: scale(1.15);
            opacity: 0;
          }
        }
      `}</style>
    </main>
  );
}
