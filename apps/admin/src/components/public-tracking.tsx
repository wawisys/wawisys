import type { ReactNode } from "react";
import { toPublicConfig } from "@wawisys/consent";
import { ConsentHead, ConsentProvider, ConsentUI } from "@wawisys/consent/react";
import "@wawisys/consent/styles.css";
import { trackingConsent, trackingSettings } from "@/lib/tracking";
import { SignupConversion } from "./signup-conversion";

/**
 * Tracking auf Login und Registrieren (K4, ENTSCHEIDUNGEN 70): Banner und Dienste nur hier, nie im
 * eingeloggten Admin. Ohne Kennungen in der Umgebung nur die Seite selbst. `conversion` = Seite nach
 * der Registrierung (Google-Ads-Conversion „signup_completed“, Matomo-Ereignis).
 */
export function PublicTracking({
  children,
  conversion = false,
}: {
  children: ReactNode;
  conversion?: boolean;
}) {
  const tracking = trackingSettings();
  const consent = trackingConsent(tracking);
  if (!consent) return children;
  return (
    <>
      <ConsentHead config={consent} />
      <ConsentProvider config={toPublicConfig(consent)} logUrl={null}>
        {children}
        {conversion ? (
          <SignupConversion
            sendTo={
              tracking.adsId && tracking.signupLabel
                ? `${tracking.adsId}/${tracking.signupLabel}`
                : null
            }
          />
        ) : null}
        <ConsentUI shopName="wawisys" />
      </ConsentProvider>
    </>
  );
}
