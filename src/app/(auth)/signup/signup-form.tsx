"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { LegalDeclaration } from "@/components/legal-declaration";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { signup, type AuthActionState } from "../actions";

const initialState: AuthActionState = {};

export function SignupForm() {
  const t = useTranslations("auth");
  const [state, formAction, pending] = useActionState(signup, initialState);
  if (state.checkEmail) {
    return (
      <div className="flex flex-col gap-2 text-center">
        <h1 className="font-serif text-xl font-semibold">
          {t("signup.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("signup.checkEmail")}</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-serif text-xl font-semibold">
          {t("signup.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("signup.description")}
        </p>
      </div>

      <LegalDeclaration />
      <fieldset className="flex min-w-0 flex-col gap-4">
        <Field label={t("signup.invitation")} htmlFor="invitation">
          <Input id="invitation" name="invitation" type="text" required autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </Field>
        <Field label={t("signup.email")} htmlFor="email">
          <Input id="email" name="email" type="email" required autoComplete="email" />
        </Field>

        <Field
          label={t("signup.username")}
          htmlFor="username"
          hint={t("signup.usernameHint")}
        >
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">
              @
            </span>
            <Input
              id="username"
              name="username"
              type="text"
              required
              minLength={3}
              maxLength={30}
              pattern="[a-z0-9_]{3,30}"
              autoComplete="off"
              className="w-full pl-7 font-mono"
            />
          </div>
        </Field>

        <Field
          label={t("signup.password")}
          htmlFor="password"
          hint={t("signup.passwordHint")}
        >
          <Input
            id="password"
            name="password"
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
          />
        </Field>
      </fieldset>

      {state.error && (
        <p className="text-sm text-status-dropped">{t(`errors.${state.error}`)}</p>
      )}

      <Button
        type="submit"
        disabled={pending}
        className="mt-2 w-full"
      >
        {pending ? t("signup.submitting") : t("signup.submit")}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        {t("signup.hasAccount")}{" "}
        <Link href="/login" className="font-medium text-accent underline">
          {t("signup.loginLink")}
        </Link>
      </p>
    </form>
  );
}
