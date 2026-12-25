"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ComponentProps, type FormEvent } from "react";
import { Input } from "../../components/ui/input";
import { Label } from "../../components/ui/label";
import { ApiError } from "../../lib/api";
import { setAccessToken } from "../../lib/session";
import { disconnectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { ActionButton, useActionPhase } from "../ui/action-button";
import { swap } from "../ui/motion";
import { Notice } from "../ui/presentation";
import { AuthLayout } from "./AuthLayout";
import { rolePages, type Auth } from "./session";

export type AccountRole = "SHIPPER" | "CARRIER";
type Field = "displayName" | "email" | "password" | "role";
type Errors = Partial<Record<Field, string>>;

const roles: { value: AccountRole; title: string; description: string; steps: string[] }[] = [
  {
    value: "SHIPPER", title: "Shipper", description: "I have freight to move.",
    steps: ["Post a load with its cities, ready time and deadline.", "Compare offers and counter the ones that are close.",
      "Follow the truck, then pay one invoice in the Stripe sandbox."],
  },
  {
    value: "CARRIER", title: "Carrier", description: "I have trucks to fill.",
    steps: ["Add your MC number, safety rating and insurance certificate.", "An admin reads them. You can bid once you are approved.",
      "Haul the load, upload proof of delivery and see your payout statement."],
  },
];

function validate(field: Field, value: string, register: boolean): string | undefined {
  if (field === "email") {
    if (!value.trim()) return "Enter your email address.";
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? undefined : "Check the address. It should look like name@company.com.";
  }
  if (field === "password") {
    if (!value) return "Enter your password.";
    if (register && value.length < 12) return `Use at least 12 characters. This has ${value.length}.`;
    return register && value.length > 128 ? "Use 128 characters or fewer." : undefined;
  }
  if (field === "displayName") {
    if (!value.trim()) return "Enter a name or company.";
    return value.trim().length > 100 ? "Use 100 characters or fewer." : undefined;
  }
  return value ? undefined : "Choose how you will use FreightLink.";
}

function FormField({ label, hint, error, ...props }: ComponentProps<typeof Input> & { name: Field; label: string; hint?: string; error?: string }) {
  const noteId = `${props.name}-note`;
  const note = error ?? hint;
  return <div className="grid gap-1.5">
    <Label htmlFor={props.name}>{label}</Label>
    <Input id={props.name} aria-invalid={Boolean(error)} aria-describedby={note ? noteId : undefined} {...props} />
    {note && <p id={noteId} className={error ? "text-sm text-bad" : "text-sm text-ink-muted"}>{note}</p>}
  </div>;
}

export function AuthPage({ mode, initialRole }: { mode: "register" | "login"; initialRole?: AccountRole }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [phase, setPhase] = useActionPhase();
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState("");
  const [role, setRole] = useState(initialRole);
  const { json } = useRequestScope();
  const register = mode === "register";
  const fieldNames: Field[] = register ? ["role", "displayName", "email", "password"] : ["email", "password"];
  const explained = roles.find(({ value }) => value === role) ?? roles[0];

  function check(field: Field, value: string) {
    setErrors((current) => ({ ...current, [field]: validate(field, value, register) }));
  }

  // Check a field when it is left. Once it shows an error, recheck on every keystroke so it clears immediately.
  const checks = (field: Field) => ({
    name: field,
    error: errors[field],
    onBlur: (event: { target: HTMLInputElement }) => { if (event.target.value) check(field, event.target.value); },
    onChange: (event: { target: HTMLInputElement }) => { if (errors[field]) check(field, event.target.value); },
  });

  function focusField(field: Field) {
    const control = form.current?.elements.namedItem(field);
    (control instanceof RadioNodeList ? control[0] as HTMLInputElement : control as HTMLInputElement | null)?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase === "busy") return;
    const fields = new FormData(event.currentTarget);
    const next: Errors = {};
    for (const field of fieldNames) next[field] = validate(field, String(fields.get(field) ?? ""), register);
    setErrors(next);
    const firstInvalid = fieldNames.find((field) => next[field]);
    if (firstInvalid) { focusField(firstInvalid); return; }

    setPhase("busy");
    setError("");
    const credentials = { email: fields.get("email"), password: fields.get("password") };
    const body = register ? { ...credentials, displayName: fields.get("displayName"), role: fields.get("role") } : credentials;

    json<Auth>(`/auth/${mode}`, {
      init: { method: "POST", body: JSON.stringify(body) },
      onSuccess: ({ data }) => {
        setPhase("done");
        disconnectSocket();
        setAccessToken(data.accessToken);
        router.replace(rolePages[data.user.role].path);
      },
      onError: (failure) => {
        setPhase("idle");
        if (failure instanceof ApiError && failure.code === "EMAIL_IN_USE") {
          setErrors({ email: failure.message });
          focusField("email");
        } else setError(failure instanceof ApiError ? failure.message : "FreightLink could not be reached. Try again.");
      },
    });
  }

  const aside = <>
    <h2 className="text-lg font-medium">{register ? `What happens next for a ${explained.title.toLowerCase()}` : "One shipment, seen from both sides"}</h2>
    {register ? <AnimatePresence mode="wait" initial={false}>
      <motion.ol key={explained.value} className="mt-5 max-w-md border-t border-night-line"
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={swap}>
        {explained.steps.map((step) => <li key={step} className="border-b border-night-line py-3 text-night-muted">{step}</li>)}
      </motion.ol>
    </AnimatePresence> : <p className="mt-3 max-w-md text-night-muted">
      The shipper and the carrier work from the same offers, checkpoints and invoice. When one side acts, the other sees it without reloading.
    </p>}
  </>;

  return <MotionConfig reducedMotion="user"><AuthLayout aside={aside}>
    <h1 className="text-xl font-semibold">{register ? "Create an account" : "Sign in"}</h1>
    <p className="mt-2 text-ink-muted">
      {register ? "Already have one? " : "New to FreightLink? "}
      <Link className="font-medium text-cobalt underline-offset-4 hover:underline" href={register ? "/login" : "/register"}>
        {register ? "Sign in" : "Create an account"}
      </Link>
    </p>

    <form ref={form} method="post" noValidate onSubmit={submit} aria-busy={phase === "busy"} className="mt-8 grid gap-5">
      {register && <fieldset aria-describedby={errors.role ? "role-note" : undefined}>
        <legend className="mb-1.5 font-medium">Account type</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {roles.map(({ value, title, description }) => <label key={value}
            className="relative block rounded-lg border border-line-control p-3 outline-offset-2 outline-ring hover:bg-canvas has-checked:border-cobalt has-checked:bg-cobalt-soft has-focus-visible:outline-2">
            <input type="radio" name="role" value={value} checked={role === value} className="peer sr-only"
              onChange={() => { setRole(value); setErrors((current) => ({ ...current, role: undefined })); }} />
            <span aria-hidden="true" className="absolute top-3.5 right-3 size-3.5 rounded-full border border-line-control bg-surface peer-checked:border-[4px] peer-checked:border-cobalt" />
            <span className="block font-medium">{title}</span>
            <span className="block text-sm text-ink-muted">{description}</span>
          </label>)}
        </div>
        {errors.role && <p id="role-note" className="mt-1.5 text-sm text-bad">{errors.role}</p>}
      </fieldset>}
      {register && <FormField label="Name or company" autoComplete="name" {...checks("displayName")} />}
      <FormField label="Email" type="email" autoComplete="username" {...checks("email")} />
      <FormField label="Password" type="password" autoComplete={register ? "new-password" : "current-password"}
        hint={register ? "12 to 128 characters." : undefined} {...checks("password")} />
      {error && <Notice>{error}</Notice>}
      <ActionButton type="submit" size="lg" phase={phase}>{register ? "Create account" : "Sign in"}</ActionButton>
    </form>
  </AuthLayout></MotionConfig>;
}
