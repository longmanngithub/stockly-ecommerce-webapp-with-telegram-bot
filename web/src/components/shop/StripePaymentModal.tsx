"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadStripe, type Appearance } from "@stripe/stripe-js";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { CheckCircle2, CreditCard, Lock, ShieldCheck, X } from "lucide-react";
import { api, parseApiError } from "@/lib/api";
import { acquireScrollLock, releaseScrollLock } from "@/lib/scrollLock";

export interface StripeModalState {
  orderName: string;
  paymentId: string;
  clientSecret: string;
  publishableKey: string;
  amount: number;
  paid?: boolean;
}

function useResolvedDarkTheme(): boolean {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");

    const check = () => {
      const explicit = document.documentElement.getAttribute("data-theme");
      if (explicit === "dark") {
        setIsDark(true);
      } else if (explicit === "light") {
        setIsDark(false);
      } else {
        setIsDark(mq.matches);
      }
    };

    check();
    const obs = new MutationObserver(check);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    mq.addEventListener("change", check);
    return () => {
      obs.disconnect();
      mq.removeEventListener("change", check);
    };
  }, []);

  return isDark;
}

function StripeCheckoutForm({
  orderName,
  paymentId,
  amount,
  onSuccess,
  onCancel,
}: {
  orderName: string;
  paymentId: string;
  amount: number;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const result = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
      });

      if (result.error) {
        setError(result.error.message || "Payment authorization declined.");
        return;
      }

      const piStatus = result.paymentIntent?.status;
      if (piStatus && piStatus !== "succeeded" && piStatus !== "processing") {
        setError(`Payment authorization incomplete (status: ${piStatus}). No charge was captured.`);
        return;
      }

      const piId = result.paymentIntent?.id || paymentId;
      let verified;
      try {
        verified = await api.verifyStripeIntent(piId, orderName);
      } catch (verifyErr) {
        // Fallback status check if proxy timed out while fulfillment completed on the backend
        try {
          verified = await api.getPaymentStatus(orderName);
        } catch {
          throw verifyErr;
        }
        if (!verified.paid) {
          throw verifyErr;
        }
      }

      if (verified.paid) {
        onSuccess();
      } else {
        setError(`Payment status is "${verified.status}". Order will not be confirmed until payment succeeds.`);
      }
    } catch (err) {
      setError(parseApiError(err, "Unable to confirm card payment"));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="p-3.5 rounded-[10px] border border-[var(--border-visible)] bg-[var(--surface-raised)]">
        <PaymentElement
          options={{
            layout: "tabs",
          }}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-[8px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)]"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          disabled={submitting}
          onClick={onCancel}
          className="h-11 rounded-[6px] border border-[var(--border-visible)] bg-transparent text-[var(--text-display)] hover:bg-[var(--surface-raised)] font-mono text-xs uppercase tracking-[0.06em] transition-colors disabled:opacity-45"
        >
          CANCEL
        </button>
        <button
          type="submit"
          disabled={submitting || !stripe || !elements}
          className="h-11 rounded-[6px] bg-[var(--surface-invert)] text-[var(--text-on-invert)] hover:opacity-90 font-mono text-xs font-semibold uppercase tracking-[0.06em] inline-flex items-center justify-center gap-2 transition-opacity disabled:opacity-45"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>{submitting ? "AUTHORIZING..." : `PAY $${Number(amount).toFixed(2)}`}</span>
        </button>
      </div>
    </form>
  );
}

export function StripePaymentModal({
  modal,
  onClose,
  onPaid,
}: {
  modal: StripeModalState | null;
  onClose: () => void;
  onPaid: (orderName: string) => void;
}) {
  const [paidNow, setPaidNow] = useState(false);
  const isDark = useResolvedDarkTheme();

  useEffect(() => {
    setPaidNow(Boolean(modal?.paid));
  }, [modal?.paymentId, modal?.paid]);

  useEffect(() => {
    if (!modal) return;
    acquireScrollLock();
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onEsc);
    return () => {
      releaseScrollLock();
      document.removeEventListener("keydown", onEsc);
    };
  }, [modal, onClose]);

  const stripePromise = useMemo(() => {
    const key = modal?.publishableKey?.trim() || "";
    return key ? loadStripe(key) : null;
  }, [modal?.publishableKey]);

  const appearance = useMemo<Appearance>(() => {
    if (isDark) {
      const darkAppearance: Appearance = {
        theme: "night",
        variables: {
          colorPrimary: "#FFFFFF",
          colorBackground: "#1A1A1A",
          colorText: "#FFFFFF",
          colorTextSecondary: "#A3A3A3",
          colorTextPlaceholder: "#737373",
          colorDanger: "#D71921",
          borderRadius: "8px",
          fontFamily: "Space Mono, ui-monospace, monospace",
        },
        rules: {
          ".Input": {
            backgroundColor: "#111111",
            border: "1px solid #333333",
            color: "#FFFFFF",
          },
          ".Input:focus": {
            border: "1px solid #FFFFFF",
            boxShadow: "none",
          },
          ".Label": {
            color: "#A3A3A3",
            fontSize: "11px",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
          },
          ".Tab": {
            backgroundColor: "#111111",
            border: "1px solid #333333",
            color: "#A3A3A3",
          },
          ".Tab--selected": {
            backgroundColor: "#262626",
            borderColor: "#FFFFFF",
            color: "#FFFFFF",
          },
          ".TabLabel": {
            color: "inherit",
          },
        },
      };
      return darkAppearance;
    }
    const lightAppearance: Appearance = {
      theme: "stripe",
      variables: {
        colorPrimary: "#111111",
        colorBackground: "#FFFFFF",
        colorText: "#111111",
        colorTextSecondary: "#595959",
        colorDanger: "#D71921",
        borderRadius: "8px",
        fontFamily: "Space Mono, ui-monospace, monospace",
      },
      rules: {
        ".Input": {
          border: "1px solid #D4D4D4",
        },
        ".Input:focus": {
          border: "1px solid #111111",
          boxShadow: "none",
        },
        ".Label": {
          color: "#595959",
          fontSize: "11px",
          textTransform: "uppercase",
          letterSpacing: "0.06em",
        },
      },
    };
    return lightAppearance;
  }, [isDark]);

  if (!modal || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="In-App Stripe Sandbox Payment"
    >
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-xs touch-none anim-fade-in"
        onClick={onClose}
      />

      <div
        data-scroll-lock-allow="true"
        style={{ paddingBottom: "calc(3.25rem + var(--app-safe-bottom, 0px))" }}
        className="relative z-10 w-full sm:max-w-md max-h-[92vh] overflow-y-auto overscroll-contain rounded-t-[16px] sm:rounded-[14px] border border-[var(--border-visible)] bg-[var(--surface)] text-[var(--text-primary)] p-5 sm:p-6 space-y-4 anim-modal-in"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="label-tech flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" />
              <span>STRIPE SANDBOX · IN-APP CHECKOUT</span>
            </div>
            <h2 className="font-doto text-xl font-bold text-[var(--text-display)] mt-1">
              Order {modal.orderName}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close Stripe payment modal"
            onClick={onClose}
            className="h-9 w-9 rounded-full border border-[var(--border-visible)] text-[var(--text-display)] hover:bg-[var(--surface-raised)] flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-baseline justify-between border-y border-[var(--border)] py-3">
          <span className="label-tech">AMOUNT DUE (USD)</span>
          <span className="font-doto text-2xl font-bold tabular-nums text-[var(--text-display)]">
            ${Number(modal.amount).toFixed(2)}
          </span>
        </div>

        {paidNow ? (
          <div className="p-4 rounded-[10px] border border-[var(--success)]/40 bg-[var(--success)]/10 text-xs font-mono text-[var(--success)] space-y-2 text-center">
            <CheckCircle2 className="w-6 h-6 mx-auto" />
            <div className="font-bold uppercase">Payment Received &amp; Order Confirmed</div>
            <div>Warehouse inventory is reserved for {modal.orderName}.</div>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 w-full h-11 rounded-[6px] bg-[var(--surface-invert)] text-[var(--text-on-invert)] font-mono text-xs font-semibold uppercase tracking-[0.06em]"
            >
              DONE
            </button>
          </div>
        ) : !modal.publishableKey || !stripePromise ? (
          <div className="p-4 rounded-[10px] border border-[var(--accent)]/40 bg-[var(--accent-subtle)] text-xs font-mono text-[var(--accent)] space-y-2">
            <div className="font-bold uppercase">Publishable Key Not Configured</div>
            <p className="leading-relaxed">
              Add your Stripe Sandbox Publishable Key (<code>pk_test_...</code>) in Super Admin → Integrations to render the in-app Payment Element.
            </p>
          </div>
        ) : (
          <Elements
            key={`${modal.clientSecret}:${isDark ? "dark" : "light"}`}
            stripe={stripePromise}
            options={{
              clientSecret: modal.clientSecret,
              appearance,
            }}
          >
            <StripeCheckoutForm
              orderName={modal.orderName}
              paymentId={modal.paymentId}
              amount={modal.amount}
              onSuccess={() => {
                setPaidNow(true);
                onPaid(modal.orderName);
              }}
              onCancel={onClose}
            />
          </Elements>
        )}

        <div className="flex items-center justify-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.06em] text-[var(--text-secondary)] pr-6">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Encrypted inside Telegram &amp; Webview</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
