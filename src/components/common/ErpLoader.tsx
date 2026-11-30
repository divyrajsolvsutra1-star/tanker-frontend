import React from "react";

interface ErpLoaderProps {
  size?: "sm" | "md" | "lg";
  message?: string;
  variant?: "inline" | "card" | "fullscreen" | "table";
  className?: string;
}

export default function ErpLoader({
  size = "md",
  message = "Loading data...",
  variant = "card",
  className = "",
}: ErpLoaderProps) {
  const pixelSizes = {
    sm: 20,
    md: 32,
    lg: 48,
  };

  const px = pixelSizes[size];

  const spinner = (
    <div
      className="erp-loader-spinner"
      style={{
        width: `${px}px`,
        height: `${px}px`,
        borderRadius: "50%",
        border: `${Math.max(2, Math.round(px / 10))}px solid #e2e8f0`,
        borderTopColor: "#0f766e",
        borderRightColor: "#14b8a6",
        animation: "erp-spin 0.75s linear infinite",
        flexShrink: 0,
      }}
      aria-hidden="true"
    />
  );

  if (variant === "inline") {
    return (
      <span
        className={`erp-loader erp-loader--inline ${className}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          color: "#64748b",
          fontSize: size === "sm" ? "12px" : "13px",
        }}
        role="status"
      >
        {spinner}
        {message && <span>{message}</span>}
      </span>
    );
  }

  if (variant === "fullscreen") {
    return (
      <div
        className={`erp-loader erp-loader--fullscreen ${className}`}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(255, 255, 255, 0.85)",
          backdropFilter: "blur(4px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "14px",
          zIndex: 99999,
        }}
        role="status"
      >
        {spinner}
        {message && (
          <span style={{ color: "#0f172a", fontSize: "14px", fontWeight: 600 }}>
            {message}
          </span>
        )}
      </div>
    );
  }

  if (variant === "table") {
    return (
      <div
        className={`erp-loader erp-loader--table ${className}`}
        style={{
          padding: "36px 20px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "12px",
          color: "#64748b",
        }}
        role="status"
      >
        {spinner}
        {message && (
          <span style={{ fontSize: "13px", color: "#64748b", fontWeight: 500 }}>
            {message}
          </span>
        )}
      </div>
    );
  }

  // Default: variant === "card"
  return (
    <div
      className={`erp-loader erp-loader--card ${className}`}
      style={{
        padding: size === "lg" ? "48px 24px" : "32px 20px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "12px",
        width: "100%",
        textAlign: "center",
      }}
      role="status"
    >
      {spinner}
      {message && (
        <span style={{ fontSize: "13px", color: "#475569", fontWeight: 500 }}>
          {message}
        </span>
      )}
    </div>
  );
}
