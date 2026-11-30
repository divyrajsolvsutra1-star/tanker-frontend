import React from "react";

interface ErpLoaderProps {
  size?: "sm" | "md" | "lg";
  message?: string;
  variant?: "inline" | "card" | "fullscreen" | "table";
  className?: string;
}

export default function ErpLoader({
  size = "md",
  message = "Loading...",
  variant = "card",
  className = "",
}: ErpLoaderProps) {
  const pixelSizes = {
    sm: 22,
    md: 36,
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
        border: `${size === "sm" ? 2.5 : size === "md" ? 3.5 : 4}px solid #e2e8f0`,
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
          background: "rgba(248, 250, 252, 0.8)",
          backdropFilter: "blur(2px)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "12px",
          zIndex: 99999,
        }}
        role="status"
      >
        {spinner}
        {message && (
          <span style={{ color: "#334155", fontSize: "13.5px", fontWeight: 600 }}>
            {message}
          </span>
        )}
      </div>
    );
  }

  // Pure clean rounded circular animation, no card background/box
  return (
    <div
      className={`erp-loader ${className}`}
      style={{
        padding: size === "lg" ? "40px 16px" : size === "sm" ? "16px 8px" : "28px 16px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "10px",
        width: "100%",
        textAlign: "center",
        background: "transparent",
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
