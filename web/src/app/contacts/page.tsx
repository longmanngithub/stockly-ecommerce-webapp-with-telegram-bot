"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Mail, Phone, Plus, User } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { EmptyState } from "@/components/ui/EmptyState";
import { PhotoUploader } from "@/components/ui/PhotoUploader";
import { PopoverSelect } from "@/components/ui/PopoverSelect";
import { SkeletonBox, SkeletonProvider } from "@/components/ui/Skeleton";
import { SlideDrawer } from "@/components/ui/SlideDrawer";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { CardGrid } from "@/components/views/CardGrid";
import { KanbanBoard } from "@/components/views/KanbanBoard";
import { ViewToolbar, exportRowsToCsv, type ViewMode } from "@/components/views/ViewToolbar";
import { api, parseApiError, type Partner } from "@/lib/api";

export default function ContactsPage() {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>("card");
  const [typeFilter, setTypeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [urlReady, setUrlReady] = useState(false);
  const [loading, setLoading] = useState(true);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Partner | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [partnerType, setPartnerType] = useState<"customer" | "vendor" | "both">("customer");
  const [isCompany, setIsCompany] = useState(false);
  const [vat, setVat] = useState("");
  const [street, setStreet] = useState("");
  const [city, setCity] = useState("");
  const [countryCode, setCountryCode] = useState("US");
  const [creditLimit, setCreditLimit] = useState("0");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [notes, setNotes] = useState("");

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadPartners = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.listPartners({
        partner_type: typeFilter || undefined,
        search: search.trim() || undefined,
      });
      setPartners((res.data || []).filter((p) => p.active !== false));
    } catch (err) {
      setError(parseApiError(err, "Unable to load contacts directory"));
    } finally {
      setLoading(false);
    }
  }, [typeFilter, search]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get("search");
      if (q) setSearch(q);
      const t = sp.get("type");
      if (t === "customer" || t === "vendor" || t === "both") setTypeFilter(t);
    }
    setUrlReady(true);
  }, []);

  useEffect(() => {
    if (!urlReady) return;
    void loadPartners();
  }, [urlReady, loadPartners]);

  function openCreate() {
    setEditing(null);
    setName("");
    setEmail("");
    setPhone("");
    setPartnerType("customer");
    setIsCompany(false);
    setVat("");
    setStreet("");
    setCity("");
    setCountryCode("US");
    setCreditLimit("0");
    setAvatarUrl("");
    setNotes("");
    setDrawerOpen(true);
  }

  async function openEdit(p: Partner) {
    let target = p;
    if (p.pii_masked) {
      try {
        target = await api.getPartner(p.id, true);
      } catch {
        target = p;
      }
    }
    setEditing(target);
    setName(target.name);
    setEmail(target.email || "");
    setPhone(target.phone || "");
    setPartnerType(target.partner_type || "customer");
    setIsCompany(Boolean(target.is_company));
    setVat(target.vat || "");
    setStreet(target.street || "");
    setCity(target.city || "");
    setCountryCode(target.country_code || "US");
    setCreditLimit(String(target.credit_limit ?? 0));
    setAvatarUrl(target.avatar_url || "");
    setNotes(target.notes || "");
    setDrawerOpen(true);
  }

  async function saveContact(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = {
        name: name.trim(),
        email: email.trim() || null,
        phone: phone.trim() || null,
        partner_type: partnerType,
        is_company: isCompany,
        vat: vat.trim() || null,
        street: street.trim() || null,
        city: city.trim() || null,
        country_code: countryCode.trim().toUpperCase() || "US",
        credit_limit: Number(creditLimit) || 0,
        avatar_url: avatarUrl.trim() || null,
        notes: notes.trim() || null,
      };
      if (editing) {
        await api.updatePartner(editing.id, payload);
        setNotice(`[UPDATED] Contact ${name.trim()} saved`);
      } else {
        await api.createPartner(payload);
        setNotice(`[CREATED] Contact ${name.trim()} added`);
      }
      setDrawerOpen(false);
      await loadPartners();
    } catch (err) {
      setError(parseApiError(err, "Unable to save contact"));
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(p: Partner) {
    setBusy(true);
    try {
      await api.archivePartner(p.id);
      setNotice(`[ARCHIVED] Contact ${p.name}`);
      await loadPartners();
    } catch (err) {
      setError(parseApiError(err, "Failed to archive contact"));
    } finally {
      setBusy(false);
    }
  }

  const kanbanCols = [
    { key: "customer", label: "Customers", items: partners.filter((p) => (p.partner_type || "customer") === "customer") },
    { key: "vendor", label: "Vendors", items: partners.filter((p) => p.partner_type === "vendor") },
    { key: "both", label: "Dual Partners", items: partners.filter((p) => p.partner_type === "both") },
  ];

  return (
    <AppShell
      title="Contacts"
      subtitle="Unified customer and vendor directory with tax IDs, credit limits, and order linkage"
    >
      <SkeletonProvider loading={loading && partners.length === 0}>
        <div className="space-y-6">
          {notice && <div className="py-2.5 border-b border-[var(--success)]/40 text-xs font-mono text-[var(--success)]">{notice}</div>}
          {error && <div className="py-2.5 border-b border-[var(--accent)]/40 text-xs font-mono text-[var(--accent)]">[ERROR: {error}]</div>}

          <ViewToolbar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search name, email, VAT, city..."
            activeFilter={typeFilter}
            onFilterChange={setTypeFilter}
            filters={[
              { value: "", label: "All Contacts" },
              { value: "customer", label: "Customers" },
              { value: "vendor", label: "Vendors" },
            ]}
            modes={["card", "list", "kanban"]}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onExportCsv={() =>
              exportRowsToCsv(
                "contacts.csv",
                ["Name", "Type", "Email", "Phone", "VAT", "City", "Country", "Orders", "Invoices"],
                partners.map((p) => [p.name, p.partner_type || "customer", p.email || "", p.phone || "", p.vat || "", p.city || "", p.country_code, p.orders_count || 0, p.invoices_count || 0])
              )
            }
            actions={
              <button type="button" onClick={openCreate} className="nd-btn-primary h-9 min-h-[36px] px-4 text-xs">
                <Plus className="w-4 h-4" /> New Contact
              </button>
            }
          />

          <SkeletonBox className="w-full">
            {viewMode === "kanban" && (
              <KanbanBoard
                columns={kanbanCols}
                onCardClick={openEdit}
                renderCard={(p) => (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm text-[var(--text-display)] truncate">{p.name}</span>
                      {p.is_company ? <Building2 className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" /> : <User className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />}
                    </div>
                    <div className="text-xs font-mono text-[var(--text-secondary)] truncate">{p.email || "No email"}</div>
                    <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                      {p.city ? `${p.city}, ` : ""}{p.country_code} · {p.orders_count || 0} orders
                    </div>
                  </>
                )}
              />
            )}

            {viewMode === "card" && (
              <CardGrid
                items={partners}
                keyExtractor={(p) => p.id}
                emptyText="No contacts found"
                emptyDescription="Try clearing the search query or create a new customer or vendor contact."
                emptyAction={
                  search || typeFilter ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        setTypeFilter("");
                      }}
                      className="nd-btn-secondary h-9 px-4 text-xs"
                    >
                      Clear Filters
                    </button>
                  ) : undefined
                }
                renderCard={(p) => (
                  <div className="nd-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        {p.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.avatar_url} alt={p.name} loading="lazy" className="w-11 h-11 rounded-full object-cover border border-[var(--border-visible)] shrink-0" />
                        ) : (
                          <span className="w-11 h-11 rounded-full border border-[var(--border-visible)] flex items-center justify-center font-mono text-xs font-bold text-[var(--text-display)] shrink-0">
                            {p.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-sm text-[var(--text-display)] truncate">{p.name}</div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <StatusBadge value={p.partner_type === "vendor" ? "purchase" : "assigned"} label={(p.partner_type || "customer").toUpperCase()} />
                            {p.vat && <span className="text-[10px] font-mono text-[var(--text-secondary)]">{p.vat}</span>}
                          </div>
                        </div>
                      </div>
                      <ActionMenu
                        label={`Actions for ${p.name}`}
                        items={[
                          { label: "Edit Contact", onSelect: () => openEdit(p) },
                          { label: "Archive", tone: "danger", onSelect: () => void handleArchive(p) },
                        ]}
                      />
                    </div>
                    <div className="space-y-1 text-xs font-mono text-[var(--text-secondary)]">
                      {p.email && <div className="flex items-center gap-1.5 truncate"><Mail className="w-3.5 h-3.5 shrink-0" /> {p.email}</div>}
                      {p.phone && <div className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 shrink-0" /> {p.phone}</div>}
                      <div>{p.city ? `${p.city}, ` : ""}{p.country_code}</div>
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <Link href={`/orders?search=${encodeURIComponent(p.name)}`} className="text-[11px] underline text-[var(--text-display)]">
                          Orders ({p.orders_count || 0}) →
                        </Link>
                        <Link href={`/invoicing?search=${encodeURIComponent(p.name)}`} className="text-[11px] underline text-[var(--text-display)]">
                          Invoices ({p.invoices_count || 0}) →
                        </Link>
                        <Link href={`/crm?partner_id=${p.id}`} className="text-[11px] underline text-[var(--text-display)]">
                          CRM ({p.leads_count || 0}) →
                        </Link>
                      </div>
                    </div>
                  </div>
                )}
              />
            )}

            {viewMode === "list" && (
              !loading && partners.length === 0 ? (
                <EmptyState
                  icon={User}
                  title="No contacts found"
                  description="Try clearing the filter or add a new customer or vendor contact."
                  action={
                    search || typeFilter ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch("");
                          setTypeFilter("");
                        }}
                        className="nd-btn-secondary h-9 px-4 text-xs"
                      >
                        Clear Filters
                      </button>
                    ) : undefined
                  }
                />
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {partners.map((p) => (
                    <div key={p.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <button type="button" onClick={() => openEdit(p)} className="text-left min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm text-[var(--text-display)]">{p.name}</span>
                          <StatusBadge value={p.partner_type === "vendor" ? "purchase" : "assigned"} label={(p.partner_type || "customer").toUpperCase()} />
                        </div>
                        <div className="text-xs font-mono text-[var(--text-secondary)]">
                          {p.email || "—"} · {p.phone || "—"} · {p.city || "—"}, {p.country_code} · {p.orders_count || 0} orders · {p.leads_count || 0} CRM
                        </div>
                      </button>
                      <div className="flex items-center gap-2">
                        <Link href={`/orders?search=${encodeURIComponent(p.name)}`} className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                          Orders ({p.orders_count || 0})
                        </Link>
                        <Link href={`/invoicing?search=${encodeURIComponent(p.name)}`} className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                          Invoices ({p.invoices_count || 0})
                        </Link>
                        <Link href={`/crm?partner_id=${p.id}`} className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                          CRM ({p.leads_count || 0})
                        </Link>
                        <button type="button" onClick={() => openEdit(p)} className="nd-btn-secondary h-9 min-h-[36px] px-3 text-[11px]">
                          Edit
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </SkeletonBox>
        </div>
      </SkeletonProvider>

      <SlideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? `Edit · ${editing.name}` : "Create Contact"}
        subtitle="Customer, Vendor, or Company record"
      >
        <form onSubmit={saveContact} className="space-y-4">
          <PhotoUploader value={avatarUrl} onChange={setAvatarUrl} folder="contacts" label="Contact Avatar / Logo" />
          <label className="block space-y-1.5">
            <span className="label-tech">Name *</span>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="label-tech">Type</span>
              <PopoverSelect
                value={partnerType}
                onChange={(v) => setPartnerType(v as "customer" | "vendor" | "both")}
                options={[
                  { value: "customer", label: "Customer" },
                  { value: "vendor", label: "Vendor" },
                  { value: "both", label: "Both" },
                ]}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="label-tech">VAT / Tax ID</span>
              <input value={vat} onChange={(e) => setVat(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="label-tech">Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" />
            </label>
            <label className="block space-y-1.5">
              <span className="label-tech">Phone</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="block space-y-1 col-span-2">
              <span className="label-tech">City</span>
              <input value={city} onChange={(e) => setCity(e.target.value)} className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm" />
            </label>
            <label className="block space-y-1">
              <span className="label-tech">Country</span>
              <input maxLength={4} value={countryCode} onChange={(e) => setCountryCode(e.target.value.toUpperCase())} className="w-full h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="label-tech">Credit Limit ($)</span>
            <input type="number" step="0.01" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} className="w-full h-11 px-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm font-mono" />
          </label>
          <label className="block space-y-1.5">
            <span className="label-tech">Internal Notes</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full p-3 rounded-[10px] border border-[var(--border-visible)] bg-transparent text-sm" />
          </label>
          <button type="submit" disabled={busy} className="nd-btn-primary w-full h-11 justify-center">
            {busy ? "Saving..." : editing ? "Save Changes" : "Create Contact"}
          </button>
        </form>
      </SlideDrawer>
    </AppShell>
  );
}
