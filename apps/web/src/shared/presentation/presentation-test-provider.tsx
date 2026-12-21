import { render } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { AppToastProvider } from "./app-toast-provider.tsx";
import { I18nProvider } from "./i18n/i18n-provider.tsx";

/** Match the app's localized feedback without mounting its query or persistence layers. */
export function PresentationTestProvider({
  children,
  ...props
}: ComponentProps<typeof I18nProvider>) {
  return (
    <I18nProvider {...props}>
      <AppToastProvider>{children}</AppToastProvider>
    </I18nProvider>
  );
}

export function renderWithFeedback(ui: ReactNode) {
  return render(ui, {
    wrapper: ({ children }) => (
      <PresentationTestProvider initialLocale="es">{children}</PresentationTestProvider>
    ),
  });
}
