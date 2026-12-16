"use client";

import { useState } from "react";
import Button from "../ui/Button";
import { Field, TextInput } from "../ui/Field";
import styles from "./LoginForm.module.css";

export default function LoginForm({ next }: { next: string }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error || "Connexion impossible pour le moment. Réessayez.");
        setBusy(false);
        return;
      }
      window.location.assign(next);
    } catch {
      setError("Le serveur ne répond pas. Vérifiez la connexion puis réessayez.");
      setBusy(false);
    }
  };

  return (
    <main className={styles.page}>
      <form className={styles.card} onSubmit={submit} noValidate>
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20">
              <path d="M3 12h2l2-6 3 12 3-9 2 6 2-3h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <div>
            <h1>Detectaud</h1>
            <p>Connectez-vous pour accéder aux audits d&apos;appels.</p>
          </div>
        </div>

        <Field label="Identifiant" htmlFor="login-username">
          <TextInput
            id="login-username"
            name="username"
            autoComplete="username"
            autoFocus
            required
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <Field label="Mot de passe" htmlFor="login-password">
          <TextInput
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError(null);
            }}
          />
        </Field>

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <Button id="btn-login" type="submit" variant="primary" loading={busy} disabled={!username.trim() || !password}>
          Se connecter
        </Button>
      </form>
    </main>
  );
}
