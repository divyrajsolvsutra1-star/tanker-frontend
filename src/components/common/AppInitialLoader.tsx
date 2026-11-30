import React from "react";

export default function AppInitialLoader() {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: "#f8fafc",
        zIndex: 99999,
        gap: "16px",
      }}
      role="status"
      aria-label="Loading application..."
    >
      {/* Proper Normal Rounded Circular Spinner Animation */}
      <div
        style={{
          width: "44px",
          height: "44px",
          borderRadius: "50%",
          border: "3.5px solid #e2e8f0",
          borderTopColor: "#0f766e",
          borderRightColor: "#14b8a6",
          animation: "erp-spin 0.8s linear infinite",
        }}
      />
      <span
        style={{
          fontSize: "13px",
          fontWeight: 600,
          color: "#475569",
          letterSpacing: "0.2px",
        }}
      >
        Loading...
      </span>
    </div>
  );
}
