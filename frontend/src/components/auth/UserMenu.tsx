"use client";

import { useState } from "react";
import Button from "../ui/Button";
import styles from "./UserMenu.module.css";

export interface AppUser {
  name: string;
  role: "admin" | "user";
}

/** Nom + rôle de la personne connectée, et déconnexion. */
export default function UserMenu({ user }: { user: AppUser }) {
  const [busy, setBusy] = useState(false);

  const logout = async () => {
    setBusy(true);
    try {
      await fetch("/auth/logout", { method: "POST" });
    } finally {
      window.location.assign("/login");
    }
  };

  return (
    <div className={styles.menu}>
      <span className={styles.who} title={user.role === "admin" ? "Administrateur : gère les mots-clés" : "Utilisateur : consultation et audit"}>
        <span className={styles.name}>{user.name}</span>
        <span className={`${styles.role} ${user.role === "admin" ? styles.admin : ""}`}>{user.role === "admin" ? "Admin" : "Utilisateur"}</span>
      </span>
      <Button id="btn-logout" variant="ghost" size="sm" loading={busy} onClick={logout}>
        Se déconnecter
      </Button>
    </div>
  );
}
