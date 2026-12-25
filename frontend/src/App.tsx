import { Link, Route, Routes } from "react-router";

import { LOCALES, LOCALE_LABELS, type Locale } from "./i18n/catalogue";
import { useI18n } from "./i18n/I18nProvider";

import { LandingPage } from "./pages/landing/LandingPage";
import { DiscoverPage } from "./pages/discover/DiscoverPage";
import { ProviderProfilePage } from "./pages/provider/ProviderProfilePage";
import { ProfileEditorPage } from "./pages/panel/ProfileEditorPage";
import { AvailabilityPage } from "./pages/panel/AvailabilityPage";
import { BookingsPage } from "./pages/panel/BookingsPage";
import { CashOutPage } from "./pages/panel/CashOutPage";
import { BookingPage } from "./pages/booking/BookingPage";
import { ProofPage } from "./pages/proof/ProofPage";
import { MyBookingsPage } from "./pages/my-bookings/MyBookingsPage";
import { EventsPage } from "./pages/me-events/EventsPage";
import { SessionsPage } from "./pages/me-sessions/SessionsPage";
import { ResolutionsPage } from "./pages/admin/ResolutionsPage";
import { ApplicationsPage } from "./pages/admin/ApplicationsPage";
import { ApplyPage } from "./pages/apply/ApplyPage";
import { RequireAdmin, RequireSession } from "./session/SessionProvider";

/** The minimal top bar every screen shares (Task list): brand, and the
 * escrow-provenance note DESIGN.md/EXPERIENCE.md require to be visible
 * even before any booking exists. */
function TopBar() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div className="top-bar">
      <Link to="/" className="top-bar__brand">
        Pactly
      </Link>
      <span className="top-bar__escrow-note">{t("app.escrowNote")}</span>
      <nav className="top-bar__nav">
        <Link to="/discover">{t("app.discover")}</Link>
        <Link to="/me/bookings">{t("app.myBookings")}</Link>
        <Link to="/me/events">{t("app.myEvents")}</Link>
        <Link to="/me/sessions">{t("app.devices")}</Link>
        <Link to="/panel/bookings">{t("app.providerPanel")}</Link>
        <Link to="/providers/apply" className="button-ghost">
          {t("app.listYourShop")}
        </Link>
        <label className="top-bar__language">
          <span className="visually-hidden">{t("app.language")}</span>
          <select
            aria-label={t("app.language")}
            value={locale}
            onChange={(event) => setLocale(event.target.value as Locale)}
          >
            {LOCALES.map((option) => (
              <option key={option} value={option}>
                {LOCALE_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
      </nav>
    </div>
  );
}

export function App() {
  return (
    <>
      <TopBar />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/discover" element={<DiscoverPage />} />
        <Route path="/providers/apply" element={<ApplyPage />} />
        <Route path="/providers/:id" element={<ProviderProfilePage />} />
        <Route path="/book/:providerId" element={<BookingPage />} />
        <Route path="/bookings/:bookingId/resume" element={<RequireSession><BookingPage /></RequireSession>} />
        <Route path="/proof/:id" element={<ProofPage />} />
        <Route path="/me/bookings" element={<RequireSession><MyBookingsPage /></RequireSession>} />
        <Route path="/me/events" element={<RequireSession><EventsPage /></RequireSession>} />
        <Route path="/me/sessions" element={<RequireSession><SessionsPage /></RequireSession>} />
        <Route path="/panel/profile" element={<RequireSession><ProfileEditorPage /></RequireSession>} />
        <Route path="/panel/availability" element={<RequireSession><AvailabilityPage /></RequireSession>} />
        <Route path="/panel/bookings" element={<RequireSession><BookingsPage /></RequireSession>} />
        <Route path="/panel/cash-out" element={<RequireSession><CashOutPage /></RequireSession>} />
        <Route path="/admin/resolutions" element={<RequireAdmin><ResolutionsPage /></RequireAdmin>} />
        <Route path="/admin/applications" element={<RequireAdmin><ApplicationsPage /></RequireAdmin>} />
      </Routes>
    </>
  );
}
