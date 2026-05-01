"use client";

import Link from "next/link";
import { useState } from "react";
import { AdminHeader } from "../../admin/lib/components/AdminHeader/AdminHeader";

type SettingsTab = "profile" | "company";
type Role = "owner" | "admin" | "member";
type PermissionUser = {
  id: string;
  email: string;
  role: "Owner" | "Admin" | "Member";
};

const COMPANY_PERMISSION_USERS: PermissionUser[] = [
  { id: "1", email: "justin@mill-all.com", role: "Owner" },
  { id: "2", email: "genesis@mill-all.com", role: "Admin" },
  { id: "3", email: "yuliia@mill-all.com", role: "Member" },
  { id: "4", email: "volodymyr@mill-all.com", role: "Member" },
  { id: "5", email: "agustina@mill-all.com", role: "Member" },
  { id: "6", email: "alex@mill-all.com", role: "Member" },
  { id: "7", email: "jacquelint@mill-all.com", role: "Admin" },
];

export default function SponsorSettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>("company");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [permissionUsers, setPermissionUsers] = useState<PermissionUser[]>(
    COMPANY_PERMISSION_USERS
  );
  const [editUser, setEditUser] = useState<PermissionUser | null>(null);
  const [editRole, setEditRole] = useState<PermissionUser["role"]>("Member");
  const [deleteUser, setDeleteUser] = useState<PermissionUser | null>(null);

  function openEditModal(user: PermissionUser) {
    setEditUser(user);
    setEditRole(user.role);
  }

  function saveEditedRole() {
    if (!editUser) return;
    setPermissionUsers((prev) =>
      prev.map((u) => (u.id === editUser.id ? { ...u, role: editRole } : u))
    );
    setEditUser(null);
  }

  function confirmDeleteUser() {
    if (!deleteUser) return;
    setPermissionUsers((prev) => prev.filter((u) => u.id !== deleteUser.id));
    setDeleteUser(null);
  }

  return (
    <div className="min-h-screen bg-white">
      <AdminHeader logoHref="/sponsor" />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <Link href="/sponsor" className="text-sm text-blue-700 hover:underline">
          ← Back to Dashboard
        </Link>

        <h2 className="h2-general mt-3">Settings</h2>

        <div className="mt-6 border-b border-[#EDEEF1]">
          <button
            type="button"
            onClick={() => setActiveTab("profile")}
            className={`mr-6 border-b-2 pb-2 text-sm font-medium transition-colors ${
              activeTab === "profile"
                ? "border-primary text-primary"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            Profile
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("company")}
            className={`border-b-2 pb-2 text-sm font-medium transition-colors ${
              activeTab === "company"
                ? "border-primary text-primary"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            Company
          </button>
        </div>

        {activeTab === "profile" && (
          <div className="mt-6 rounded-xl border border-[#EDEEF1] bg-white p-5">
            <p className="body-small text-gray-600">
              Profile settings will be available here.
            </p>
          </div>
        )}

        {activeTab === "company" && (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-[#EDEEF1] bg-white p-5 lg:col-span-4">
              <h3 className="text-base font-semibold text-gray-900">Add New User</h3>

              <div className="mt-4">
                <label htmlFor="user-email" className="form-label">
                  Email
                </label>
                <input
                  id="user-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="form-input"
                />
              </div>

              <div className="mt-4">
                <label htmlFor="user-role" className="form-label">
                  Role
                </label>
                <select
                  id="user-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as Role)}
                  className="form-input"
                >
                  <option value="owner">Owner</option>
                  <option value="admin">Admin</option>
                  <option value="member">Member</option>
                </select>
              </div>

              <button type="button" className="btn-primary mt-5 w-full">
                Add New User
              </button>

              <div className="mt-5 rounded-lg bg-[#F9FAFB] p-4">
                <p className="text-sm font-semibold text-gray-900">Permissions:</p>
                <p className="mt-2 text-sm text-gray-700">
                  <span className="font-semibold">Owner</span>: Send invites, Assign a role,
                  Submit ranking
                </p>
                <p className="mt-1 text-sm text-gray-700">
                  <span className="font-semibold">Admin</span>: Send invites, Submit ranking
                </p>
                <p className="mt-1 text-sm text-gray-700">
                  <span className="font-semibold">Member</span>: Submit ranking
                </p>
              </div>
            </div>

            <div className="lg:col-span-8">
              <h3 className="text-base font-semibold text-gray-900">Permissions</h3>
              <div className="mt-4 overflow-hidden rounded-md border border-[#D1D5DB]">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-[#E5E7EB]">
                      <th className="border-r border-[#D1D5DB] px-3 py-3 text-left text-sm font-medium text-gray-900">
                        Email
                      </th>
                      <th className="border-r border-[#D1D5DB] px-3 py-3 text-left text-sm font-medium text-gray-900">
                        Role
                      </th>
                      <th className="w-[96px] px-3 py-3 text-left text-sm font-medium text-gray-900">
                        &nbsp;
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {permissionUsers.map((user) => (
                      <tr key={user.id} className="bg-white">
                        <td className="border-r border-t border-[#E5E7EB] px-3 py-3 text-sm text-gray-700">
                          {user.email}
                        </td>
                        <td className="border-r border-t border-[#E5E7EB] px-3 py-3 text-sm text-gray-900">
                          {user.role}
                        </td>
                        <td className="border-t border-[#E5E7EB] px-3 py-3">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              aria-label={`Edit ${user.email}`}
                              className="text-gray-700 hover:text-gray-900"
                              onClick={() => openEditModal(user)}
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="16"
                                height="16"
                                viewBox="0 0 16 16"
                                fill="none"
                                aria-hidden
                              >
                                <path
                                  d="M11.574 1.73453C11.958 1.35057 12.5806 1.35057 12.9646 1.73453L14.2655 3.03545C14.6494 3.4194 14.6494 4.042 14.2655 4.42595L5.10834 13.5831C4.92395 13.7675 4.68624 13.8896 4.42906 13.9322L1.86195 14.3573C1.52966 14.4123 1.24562 14.1282 1.30063 13.796L1.72579 11.2288C1.76837 10.9717 1.8905 10.7339 2.07489 10.5496L11.574 1.73453ZM12.2575 2.44164L3.02844 11.6707C2.94941 11.7497 2.89707 11.8516 2.87882 11.9618L2.64759 13.3579L4.04368 13.1267C4.15387 13.1084 4.25575 13.0561 4.33477 12.977L13.5584 3.75336L12.2575 2.44164Z"
                                  fill="currentColor"
                                />
                              </svg>
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${user.email}`}
                              className="text-gray-700 hover:text-gray-900"
                              onClick={() => setDeleteUser(user)}
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                width="16"
                                height="16"
                                viewBox="0 0 16 16"
                                fill="none"
                                aria-hidden
                              >
                                <path
                                  d="M5.33333 2.00008C5.33333 1.2637 5.93029 0.666748 6.66667 0.666748H9.33333C10.0697 0.666748 10.6667 1.2637 10.6667 2.00008V2.66675H14C14.3682 2.66675 14.6667 2.96522 14.6667 3.33341C14.6667 3.7016 14.3682 4.00008 14 4.00008H13.3333V13.3334C13.3333 14.0698 12.7364 14.6667 12 14.6667H4C3.26362 14.6667 2.66667 14.0698 2.66667 13.3334V4.00008H2C1.63181 4.00008 1.33333 3.7016 1.33333 3.33341C1.33333 2.96522 1.63181 2.66675 2 2.66675H5.33333V2.00008ZM6.66667 2.66675H9.33333V2.00008H6.66667V2.66675ZM4 4.00008V13.3334H12V4.00008H4ZM6 6.00008C6.36819 6.00008 6.66667 6.29856 6.66667 6.66675V11.3334C6.66667 11.7016 6.36819 12.0001 6 12.0001C5.63181 12.0001 5.33333 11.7016 5.33333 11.3334V6.66675C5.33333 6.29856 5.63181 6.00008 6 6.00008ZM10.6667 6.66675C10.6667 6.29856 10.3682 6.00008 10 6.00008C9.63181 6.00008 9.33333 6.29856 9.33333 6.66675V11.3334C9.33333 11.7016 9.63181 12.0001 10 12.0001C10.3682 12.0001 10.6667 11.7016 10.6667 11.3334V6.66675Z"
                                  fill="currentColor"
                                />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h4 className="text-lg font-semibold text-gray-900">Edit Role</h4>
            <p className="mt-1 text-sm text-gray-600">{editUser.email}</p>

            <div className="mt-4">
              <label htmlFor="edit-role" className="form-label">
                Role
              </label>
              <select
                id="edit-role"
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as PermissionUser["role"])}
                className="form-input"
              >
                <option value="Owner">Owner</option>
                <option value="Admin">Admin</option>
                <option value="Member">Member</option>
              </select>
            </div>

            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setEditUser(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="button" onClick={saveEditedRole} className="btn-primary">
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h4 className="text-lg font-semibold text-center text-gray-900">Delete User</h4>
            <p className="mt-2 text-sm text-center text-gray-600">
              Are you sure you want to remove <span className="font-medium">{deleteUser.email}</span>
              ?
            </p>

            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setDeleteUser(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteUser}
                className="rounded-full bg-[#9F1A1A] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
