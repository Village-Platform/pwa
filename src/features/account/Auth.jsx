import { Link, useLocation, useNavigate } from "react-router-dom";
import Icon from "../../components/Icon.jsx";
import { Api } from "../../api/endpoints";
import { useForm } from "../../lib/useForm";
import { track } from "../../lib/analytics";
import { session } from "../../lib/session";
import { fullName, phoneDigits, validPhone } from "../../lib/format";
import { S } from "../../lib/strings";
import { BrandLogo, ErrorBanner, FormField, GoldButton } from "../../components/ui.jsx";

// <form onSubmit> handler for a useForm form.
const onSubmit = (form) => (e) => {
  e.preventDefault();
  form.save();
};

// Login and Register return to the screen that asked for them (location.state.from), like Android.
function useFinish(event) {
  const nav = useNavigate();
  const from = useLocation().state?.from || "/account";
  return (payload) => {
    track(event, { method: "phone" });
    session.signIn(payload.data);
    nav(from, { replace: true });
  };
}

export function Login() {
  const finish = useFinish("login");
  const location = useLocation();
  const form = useForm({
    initial: { phone: "", password: "" },
    validate: (v) => {
      const errs = {};
      if (!validPhone(v.phone)) errs.phone = S.errorPhoneInvalid;
      if (!v.password) errs.password = S.errorPasswordRequired;
      return errs;
    },
    submit: (v) => Api.login(v.phone.trim(), v.password),
    onSuccess: finish,
  });
  const { values: f, set, errors } = form;

  return (
    <AuthLayout title={S.loginTitle} subtitle={S.loginHint} showLogo onSubmit={onSubmit(form)}>
      <FormField
        label={S.phoneNumber}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        dir="ltr"
        placeholder={S.phonePlaceholder}
        value={f.phone}
        onChange={(e) => set({ phone: phoneDigits(e.target.value) })}
        error={errors.phone}
      />
      <FormField
        label={S.password}
        type="password"
        autoComplete="current-password"
        placeholder={S.passwordPlaceholder}
        value={f.password}
        onChange={(e) => set({ password: e.target.value })}
        error={errors.password}
      />
      <ErrorBanner error={form.error} />
      <GoldButton type="submit" disabled={form.busy} className="w-full">
        {form.busy ? S.loading : S.login}
      </GoldButton>
      <SwitchLink question={S.noAccountQ} action={S.createAccountLink} to="/register" state={location.state} />
    </AuthLayout>
  );
}

export function Register() {
  const finish = useFinish("sign_up");
  const location = useLocation();
  const form = useForm({
    initial: { firstName: "", lastName: "", phone: "", email: "", password: "", password_confirmation: "" },
    // The server names one `name`: its errors belong under the first name.
    fieldMap: { name: "firstName" },
    validate: (f) => {
      const errs = {};
      if (!f.firstName.trim()) errs.firstName = S.errorNameRequired;
      if (!validPhone(f.phone)) errs.phone = S.errorPhoneInvalid;
      if (f.password.length < 8) errs.password = S.errorPasswordShort;
      if (f.password !== f.password_confirmation) errs.password_confirmation = S.errorPasswordMismatch;
      return errs;
    },
    submit: (f) =>
      Api.register({
        name: fullName(f.firstName, f.lastName),
        phone: f.phone.trim(),
        email: f.email.trim() || undefined,
        password: f.password,
        password_confirmation: f.password_confirmation,
      }),
    onSuccess: finish,
  });
  const { values: f, set, errors } = form;
  const bind = (k) => ({
    value: f[k],
    onChange: (e) => set({ [k]: k === "phone" ? phoneDigits(e.target.value) : e.target.value }),
    error: errors[k],
  });

  return (
    <AuthLayout title={S.registerTitle} subtitle={S.registerHint} onSubmit={onSubmit(form)}>
      <div className="grid grid-cols-2 gap-2.5">
        <FormField
          label={S.firstName}
          autoComplete="given-name"
          placeholder={S.firstNamePlaceholder}
          {...bind("firstName")}
        />
        <FormField
          label={S.lastName}
          autoComplete="family-name"
          placeholder={S.lastNamePlaceholder}
          {...bind("lastName")}
        />
      </div>
      <FormField
        label={S.emailOptional}
        type="email"
        autoComplete="email"
        dir="ltr"
        placeholder={S.emailPlaceholder}
        {...bind("email")}
      />
      <FormField
        label={S.phoneNumber}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        dir="ltr"
        placeholder={S.phonePlaceholder}
        {...bind("phone")}
      />
      <FormField
        label={S.password}
        type="password"
        autoComplete="new-password"
        placeholder={S.errorPasswordShort}
        {...bind("password")}
      />
      <FormField
        label={S.passwordConfirmation}
        type="password"
        autoComplete="new-password"
        {...bind("password_confirmation")}
      />
      <ErrorBanner error={form.error} />
      <GoldButton type="submit" disabled={form.busy} className="w-full">
        {form.busy ? S.loading : S.createAccount}
      </GoldButton>
      <SwitchLink question={S.haveAccountQ} action={S.login} to="/login" state={location.state} />
    </AuthLayout>
  );
}

/**
 * Android AuthLayout: only a back button on top (no title bar), the logo when asked, then the title
 * and subtitle at the start, and the form, 24px from the sides.
 */
function AuthLayout({ title, subtitle, showLogo = false, onSubmit, children }) {
  const nav = useNavigate();
  return (
    <div className="min-h-dvh bg-page pt-safe pb-6">
      <button
        type="button"
        onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}
        className="ms-1 mt-1 size-12 grid place-items-center rounded-full text-ink active:bg-surface2"
        aria-label={S.back}
      >
        <Icon name="back" />
      </button>
      <form onSubmit={onSubmit} className="px-6 space-y-3 max-w-md mx-auto" noValidate>
        {showLogo && (
          <div className="flex justify-center py-1">
            <BrandLogo className="h-[104px]" />
          </div>
        )}
        <div>
          <h1 className="text-[22px] leading-7 font-black text-ink">{title}</h1>
          <p className="text-xs font-bold text-muted">{subtitle}</p>
        </div>
        {children}
      </form>
    </div>
  );
}

/** «معندكش حساب؟ اعمل حساب»: a muted question and a bold link (Android SwitchLink). */
function SwitchLink({ question, action, to, state }) {
  return (
    <p className="flex items-center justify-center gap-1 text-xs text-muted">
      {question}
      <Link to={to} replace state={state} className="px-3 py-2.5 text-sm font-bold text-ink rounded-full">
        {action}
      </Link>
    </p>
  );
}
