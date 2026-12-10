import { getBusinessAccent, getBusinessFeatures, getCategories, getPaymentMethods } from "@/features/catalog/data";
import { CategoryCreateForm, PaymentCreateForm } from "@/features/catalog/settings-forms";
import { SortableSettingsList } from "@/features/catalog/sortable-settings-list";
import { AccountPasswordForm } from "@/features/auth/account-password-form";
import { AccentThemePicker } from "@/features/catalog/accent-theme-picker";
import { AppUpdateCard } from "@/components/pwa/app-update-card";
import { BusinessCurrencyForm } from "@/features/currency/business-currency-form";
import { getCurrencyDisplayConfig } from "@/features/currency/data";
import { SettingsTabs } from "@/features/settings/settings-tabs";
import { getPricingConfig } from "@/features/pricing/data";
import { GlobalPricingForm } from "@/features/pricing/global-pricing-form";
import { ReleaseHistory } from "@/features/updates/release-history";
import { requireBusinessMember } from "@/lib/auth/session";
import { TeamSettings } from "@/features/team/team-settings";

export default async function SettingsPage() {
  const profile = await requireBusinessMember();
  if (profile.role === "seller") return <div><h2 className="text-2xl font-bold">Mi cuenta</h2><SecuritySettings /><UpdatesSettings /></div>;
  const features = await getBusinessFeatures();
  return (
    <div className="min-w-0">
      <p className="text-sm text-muted">Personaliza tu negocio y administra tus preferencias</p>
      <h2 className="mt-1 text-2xl font-bold">Configuración</h2>
      <SettingsTabs
        general={<GeneralSettings />}
        currencies={features.enable_multicurrency ? <CurrencySettings /> : undefined}
        security={<SecuritySettings />}
        pricing={<PricingSettings />}
        updates={<UpdatesSettings />}
        team={<TeamSettings />}
      />
    </div>
  );
}

const currencyLabels: Record<string, string> = {
  USD: "Dólares (USD)",
  VES: "Bolívares (VES)",
  COP: "Pesos colombianos (COP)",
  EUR: "Euros (EUR)",
};

async function GeneralSettings() {
  const [categories, methods, accentTheme, features, currencyConfig] = await Promise.all([
    getCategories(),
    getPaymentMethods(),
    getBusinessAccent(),
    getBusinessFeatures(),
    getCurrencyDisplayConfig(),
  ]);
  const formatCurrencyOption = (code: string) => currencyLabels[code] ?? code;
  const cashCurrencies = [
    {
      value: "",
      code: currencyConfig.baseCurrency,
      label: `${formatCurrencyOption(currencyConfig.baseCurrency)} · Moneda base`,
    },
    ...(features.enable_multicurrency
      ? currencyConfig.currencies.map((currency) => ({
          value: currency.currency_code,
          code: currency.currency_code,
          label: currency.is_enabled
            ? formatCurrencyOption(currency.currency_code)
            : `${formatCurrencyOption(currency.currency_code)} · activar en Monedas`,
        }))
      : []),
  ];
  return (
    <>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="min-w-0 overflow-hidden rounded-2xl border bg-surface p-4 sm:p-5"><h3 className="font-bold">Categorías</h3><p className="mb-5 mt-1 text-sm text-muted">Organiza el catálogo de productos.</p><CategoryCreateForm /><SortableSettingsList items={categories} key={categories.map((item) => item.id).join()} kind="categories" /></section>
        <section className="min-w-0 overflow-hidden rounded-2xl border bg-surface p-4 sm:p-5"><h3 className="font-bold">Métodos de pago</h3><p className="mb-5 mt-1 text-sm text-muted">Define las opciones para registrar ventas.</p><PaymentCreateForm cashCurrencies={cashCurrencies} /><SortableSettingsList cashCurrencies={cashCurrencies} items={methods} key={methods.map((item) => `${item.id}:${item.is_cash}:${item.cash_currency ?? ""}`).join()} kind="payment_methods" /></section>
      </div>
      <AccentThemePicker initialTheme={accentTheme} />
    </>
  );
}

function UpdatesSettings() {
  return (
    <div className="max-w-xl">
      <AppUpdateCard />
      <ReleaseHistory />
    </div>
  );
}

function SecuritySettings() {
  return (
    <section className="mt-6 max-w-xl rounded-2xl border bg-surface p-5">
      <h3 className="font-bold">Seguridad de la cuenta</h3>
      <p className="mb-5 mt-1 text-sm text-muted">Cambia la contraseña utilizada para ingresar al sistema.</p>
      <AccountPasswordForm />
    </section>
  );
}

async function PricingSettings() {
  const config = await getPricingConfig();
  return (
    <section className="mt-6 max-w-2xl rounded-2xl border bg-surface p-4 sm:p-5">
      <h3 className="font-bold">Precios</h3>
      <p className="mt-1 text-sm text-muted">Define el incremento sobre el costo para los productos vinculados al porcentaje global.</p>
      <GlobalPricingForm config={config} />
    </section>
  );
}

async function CurrencySettings() {
  const currencyConfig = await getCurrencyDisplayConfig();
  return (
    <section className="mt-6 rounded-2xl border bg-surface p-4 sm:p-5">
      <h3 className="font-bold">Monedas</h3>
      <p className="mt-1 text-sm text-muted">El precio base permanece en {currencyConfig.baseCurrency}. Configura las equivalencias que quieres mostrar.</p>
      {currencyConfig.baseCurrency !== "USD" && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">La conversión automática VES/COP requiere USD como moneda base.</p>}
      <div className="mt-5 grid gap-4">
        {currencyConfig.currencies.map((currency) => <BusinessCurrencyForm currency={currency} key={currency.id} />)}
      </div>
    </section>
  );
}
