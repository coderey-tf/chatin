"use client";

import { useState, useEffect, useCallback } from "react";
import { useToast } from "@/components/Toast";
import ConfirmModal from "@/components/ConfirmModal";
import Link from "next/link";

interface CustomerMember {
  id: string;
  customer_id: string;
  user_id: string | null;
  user_email: string;
  role: "owner" | "admin" | "agent";
  status: "active" | "invited" | string;
  created_at: string;
  full_name?: string | null;
  avatar_url?: string | null;
}

interface CustomerInfo {
  id: string;
  name: string;
  phone_number: string | null;
  phone_number_id: string | null;
  email: string | null;
}

export default function TeamManagementPage() {
  const toast = useToast();
  const [members, setMembers] = useState<CustomerMember[]>([]);
  const [customer, setCustomer] = useState<CustomerInfo | null>(null);
  const [loading, setLoading] = useState(true);

  // Invite Modal State
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"agent" | "admin">("agent");
  const [inviting, setInviting] = useState(false);

  // Edit Modal State
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<CustomerMember | null>(
    null,
  );
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState<"agent" | "admin">("agent");
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete Confirm Modal State
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [memberToDelete, setMemberToDelete] = useState<CustomerMember | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  // Fetch customer & team members
  const fetchData = useCallback(async () => {
    try {
      // 1. Fetch accessible customer
      const custRes = await fetch("/api/customers");
      const custData = await custRes.json();
      const customersList = Array.isArray(custData.data) ? custData.data : [];
      if (customersList.length > 0) {
        const activeCust = customersList[0];
        setCustomer(activeCust);

        // 2. Fetch team members for this customer
        const teamRes = await fetch(`/api/team?customer_id=${activeCust.id}`);
        const teamData = await teamRes.json();
        if (teamData.data) {
          setMembers(teamData.data);
        }
      }
    } catch (err) {
      console.error("Failed to load team data:", err);
      toast.error("Gagal memuat data tim");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Handle Invite Member
  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer || !inviteEmail.trim()) return;

    setInviting(true);
    try {
      const res = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_id: customer.id,
          email: inviteEmail.trim(),
          role: inviteRole,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengundang anggota");

      toast.success(`Anggota ${inviteEmail} berhasil ditambahkan!`);
      setInviteEmail("");
      setInviteRole("agent");
      setInviteModalOpen(false);
      fetchData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengundang anggota",
      );
    } finally {
      setInviting(false);
    }
  };

  // Handle Edit Member
  const openEditModal = (member: CustomerMember) => {
    setEditingMember(member);
    setEditEmail(member.user_email);
    setEditRole(member.role === "admin" ? "admin" : "agent");
    setEditModalOpen(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer || !editingMember) return;

    setSavingEdit(true);
    try {
      const res = await fetch(`/api/team/${editingMember.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_id: customer.id,
          user_email: editEmail.trim(),
          role: editRole,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengubah data anggota");

      toast.success("Data anggota tim berhasil diperbarui!");
      setEditModalOpen(false);
      setEditingMember(null);
      fetchData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengubah anggota",
      );
    } finally {
      setSavingEdit(false);
    }
  };

  // Handle Delete Member
  const openDeleteModal = (member: CustomerMember) => {
    setMemberToDelete(member);
    setDeleteModalOpen(true);
  };

  const confirmDeleteMember = async () => {
    if (!customer || !memberToDelete) return;

    setDeleting(true);
    try {
      const res = await fetch(
        `/api/team/${memberToDelete.id}?customer_id=${customer.id}`,
        {
          method: "DELETE",
        },
      );

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menghapus anggota");

      toast.success(
        `Akses untuk ${memberToDelete.user_email} berhasil dihapus`,
      );
      setDeleteModalOpen(false);
      setMemberToDelete(null);
      fetchData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menghapus anggota",
      );
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
          <p className="text-xs text-zinc-400">Memuat data tim & anggota...</p>
        </div>
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="text-center py-12 bg-zinc-900 border border-zinc-800 rounded-2xl p-8 max-w-lg mx-auto">
        <div className="text-4xl mb-3">🏢</div>
        <h2 className="text-xl font-bold text-white mb-2">
          Bisnis Belum Dihubungkan
        </h2>
        <p className="text-zinc-400 text-xs mb-6">
          Hubungkan akun WhatsApp Business Anda terlebih dahulu sebelum
          mengundang anggota tim.
        </p>
        <Link
          href="/dashboard/customers/new"
          className="bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold px-5 py-2.5 rounded-xl text-xs transition inline-block"
        >
          + Connect WhatsApp Business
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Top Header & Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <span>👥</span> Manajemen Tim & Karyawan
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Bagikan akses nomor WhatsApp, Live Inbox, dan data leads ke rekan
            kerja atau staf CS Anda.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setInviteModalOpen(true)}
          className="bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-zinc-950 font-bold px-4 py-2.5 rounded-xl text-xs transition flex items-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer w-fit"
        >
          <span className="text-sm font-black">+</span>
          <span>Undang Karyawan</span>
        </button>
      </div>

      {/* Shared Business Status Card */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-5 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-2xl">
            📱
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-bold text-white text-base">
                {customer.name}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                WABA Aktif 🟢
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Nomor WhatsApp Bersama:{" "}
              <strong className="font-mono text-emerald-400">
                {customer.phone_number || "Belum terhubung"}
              </strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-zinc-950/60 border border-zinc-800/80 px-4 py-2.5 rounded-xl text-xs">
          <div className="text-zinc-400">Total Anggota:</div>
          <div className="font-bold text-white bg-zinc-800 px-2.5 py-0.5 rounded-lg">
            {members.length} Orang
          </div>
        </div>
      </div>

      {/* Members Table */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl overflow-hidden shadow-xl">
        <div className="p-4 sm:p-5 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="font-bold text-white text-sm flex items-center gap-2">
            <span>🛡️</span> Daftar Anggota & Hak Akses
          </h3>
          <span className="text-xs text-zinc-400">
            Karyawan dapat login via Google OAuth
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-300">
            <thead className="bg-zinc-950/80 text-zinc-400 text-[11px] uppercase tracking-wider font-semibold border-b border-zinc-800">
              <tr>
                <th className="px-5 py-3.5">Nama & Akun Email</th>
                <th className="px-5 py-3.5">Peran / Role</th>
                <th className="px-5 py-3.5">Status Akses</th>
                <th className="px-5 py-3.5">Akses Fitur</th>
                <th className="px-5 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {members.map((member) => {
                const isOwner =
                  member.role === "owner" || member.id.startsWith("owner_");
                return (
                  <tr
                    key={member.id}
                    className="hover:bg-zinc-800/40 transition"
                  >
                    {/* User info */}
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-sm font-bold text-white overflow-hidden shrink-0">
                          {member.avatar_url ? (
                            <img
                              src={member.avatar_url}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            (member.full_name || member.user_email)
                              .charAt(0)
                              .toUpperCase()
                          )}
                        </div>
                        <div>
                          <div className="font-semibold text-white">
                            {member.full_name ||
                              member.user_email.split("@")[0]}
                          </div>
                          <div className="text-[11px] text-zinc-400 font-mono">
                            {member.user_email}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Role badge */}
                    <td className="px-5 py-4">
                      {isOwner ? (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          👑 Pemilik Utama
                        </span>
                      ) : member.role === "admin" ? (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-400 border border-blue-500/30">
                          ⚙️ Admin Bisnis
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-400 border border-purple-500/30">
                          💬 CS / Staf Agent
                        </span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-5 py-4">
                      {member.status === "active" || isOwner ? (
                        <span className="flex items-center gap-1.5 text-emerald-400 font-medium text-[11px]">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Aktif (Terhubung)
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-amber-400 font-medium text-[11px]">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                          Diundang (Belum Login)
                        </span>
                      )}
                    </td>

                    {/* Feature permissions summary */}
                    <td className="px-5 py-4 text-zinc-400 text-[11px]">
                      {isOwner || member.role === "admin" ? (
                        <span className="text-zinc-300">
                          Semua Fitur (Inbox, Leads, Bot, Tim)
                        </span>
                      ) : (
                        <span className="text-zinc-300">
                          Live Inbox & Data Leads
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="px-5 py-4 text-right">
                      {isOwner ? (
                        <span className="text-[11px] text-zinc-500 italic">
                          Akun Utama
                        </span>
                      ) : (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(member)}
                            className="px-2.5 py-1 text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs transition cursor-pointer"
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteModal(member)}
                            className="px-2.5 py-1 text-red-400 hover:text-red-300 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 rounded-lg text-xs transition cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Info Card on Google OAuth */}
      <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-5 text-xs text-zinc-400 space-y-2">
        <div className="font-bold text-white flex items-center gap-2">
          <span>💡</span> Panduan Akses Karyawan:
        </div>
        <ul className="list-disc list-inside space-y-1 text-zinc-400 leading-relaxed">
          <li>
            Karyawan yang diundang cukup membuka{" "}
            <strong className="text-white">chatin.coderey.dev/login</strong> dan
            login menggunakan email yang Anda daftarkan di atas.
          </li>
          <li>
            Bisa menggunakan tombol{" "}
            <strong className="text-emerald-400">"Masuk dengan Google"</strong>{" "}
            (1-klik) jika email yang diundang adalah akun Google/Gmail.
          </li>
          <li>
            Karyawan tidak perlu mengatur ulang nomor WhatsApp atau bot — mereka
            langsung masuk ke data bisnis yang sama secara realtime.
          </li>
        </ul>
      </div>

      {/* ── MODAL: UNDANG KARYAWAN ── */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <span>➕</span> Undang Anggota / Karyawan
              </h3>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="text-zinc-500 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleInviteSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Alamat Email Karyawan
                </label>
                <input
                  type="email"
                  required
                  placeholder="contoh: cs1@bisnis.com atau nama@gmail.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
                />
                <p className="text-[11px] text-zinc-500 mt-1">
                  Pastikan email ini sama dengan akun yang akan dipakai login
                  oleh karyawan.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Peran / Hak Akses (Role)
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setInviteRole("agent")}
                    className={`p-3 rounded-xl border text-left text-xs transition cursor-pointer ${
                      inviteRole === "agent"
                        ? "bg-purple-950/40 border-purple-500/50 text-white shadow-sm"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <div className="font-bold text-purple-400 mb-0.5">
                      💬 CS / Staf Agent
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Akses Live Inbox & Data Leads
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInviteRole("admin")}
                    className={`p-3 rounded-xl border text-left text-xs transition cursor-pointer ${
                      inviteRole === "admin"
                        ? "bg-blue-950/40 border-blue-500/50 text-white shadow-sm"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <div className="font-bold text-blue-400 mb-0.5">
                      ⚙️ Admin Bisnis
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Akses Penuh + Setting Bot & Tim
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white bg-zinc-800 rounded-xl transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={inviting}
                  className="bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold px-5 py-2 rounded-xl text-xs transition disabled:opacity-50"
                >
                  {inviting ? "Mengundang..." : "Kirim Undangan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: EDIT ANGGOTA ── */}
      {editModalOpen && editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                <span>✏️</span> Edit Anggota Tim
              </h3>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="text-zinc-500 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Alamat Email Karyawan
                </label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Peran / Hak Akses (Role)
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setEditRole("agent")}
                    className={`p-3 rounded-xl border text-left text-xs transition cursor-pointer ${
                      editRole === "agent"
                        ? "bg-purple-950/40 border-purple-500/50 text-white shadow-sm"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <div className="font-bold text-purple-400 mb-0.5">
                      💬 CS / Staf Agent
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Live Inbox & Data Leads
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditRole("admin")}
                    className={`p-3 rounded-xl border text-left text-xs transition cursor-pointer ${
                      editRole === "admin"
                        ? "bg-blue-950/40 border-blue-500/50 text-white shadow-sm"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <div className="font-bold text-blue-400 mb-0.5">
                      ⚙️ Admin Bisnis
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Akses Penuh & Setting
                    </div>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white bg-zinc-800 rounded-xl transition"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold px-5 py-2 rounded-xl text-xs transition disabled:opacity-50"
                >
                  {savingEdit ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL: CONFIRM DELETE ── */}
      <ConfirmModal
        isOpen={deleteModalOpen}
        title="Hapus Akses Anggota Tim?"
        message={`Apakah Anda yakin ingin mencabut akses untuk ${memberToDelete?.user_email}? Karyawan ini tidak akan dapat lagi melihat chat Live Inbox dan leads bisnis ini.`}
        confirmText="Ya, Hapus Akses"
        cancelText="Batal"
        variant="danger"
        loading={deleting}
        onConfirm={confirmDeleteMember}
        onCancel={() => setDeleteModalOpen(false)}
      />
    </div>
  );
}
