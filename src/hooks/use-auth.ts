"use client";
import { useEffect, useState, useCallback } from "react";

export interface MeUser { id: string; name: string; email: string; avatarUrl?: string | null }
export interface MeMembership { role: "OWNER" | "ADMIN" | "MEMBER" | "GUEST"; organization: { id: string; name: string; slug: string } }

interface MeResponse { user: MeUser | null; memberships?: MeMembership[] }

export function useAuth() {
  const [user, setUser] = useState<MeUser | null>(null);
  const [memberships, setMemberships] = useState<MeMembership[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      const data: MeResponse = await res.json();
      setUser(data.user);
      setMemberships(data.memberships ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  return { user, memberships, loading, refresh };
}
