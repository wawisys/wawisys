import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, createEmailVerificationToken } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { oauthProvider } from "@better-auth/oauth-provider";
import {
  hashPassword,
  schema,
  upgradePasswordHash,
  userBlockReason,
  verifyPassword,
} from "@wawisys/db";
import { checkAuthLimitFor } from "./auth-limit";
import { db } from "./db";
import { env } from "./env";
import { hashOAuthToken, MCP_RESOURCE } from "./oauth-resource";
import { clientSecretStorage } from "./secret-box";
import { buttonMail, sendMail } from "./mail";
import { createTenantFromSignup } from "./signup";

const MAGIC_LINK_MINUTES = 15;
const VERIFY_HOURS = 24;
const RESET_MINUTES = 60;

/** Hinweis nach einer Passwortänderung – fällt auf, wenn ein Fremder das Passwort geändert hat */
export async function sendPasswordChangedMail(email: string): Promise<void> {
  await sendMail({
    to: email,
    subject: "Dein wawisys-Passwort wurde geändert",
    ...buttonMail({
      heading: "Passwort geändert",
      intro:
        "Das Passwort für dein wawisys-Konto wurde gerade geändert. Alle anderen Anmeldungen sind abgemeldet.",
      button: "Zur Anmeldung",
      url: `${env.APP_URL}/login`,
      outro:
        "Warst du das nicht? Setze dein Passwort sofort über „Passwort vergessen?“ neu und schreib uns an hello@wawisys.com.",
    }),
  });
}

async function sendVerificationMail(email: string, url: string): Promise<void> {
  await sendMail({
    to: email,
    subject: "Bitte bestätige deine E-Mail-Adresse",
    ...buttonMail({
      heading: "Willkommen bei wawisys",
      intro: "Bestätige deine Adresse, dann legen wir deine Firma und deinen Shop an.",
      button: "Adresse bestätigen",
      url,
      outro: `Der Link gilt ${VERIFY_HOURS} Stunden. Hast du dich nicht registriert, ignoriere diese Mail.`,
    }),
  });
}

/**
 * Registrierung mit einer Adresse, die es schon gibt. Better Auth antwortet dann absichtlich wie
 * bei einer neuen Adresse (niemand soll so herausfinden, wer ein Konto hat) – und verschickt
 * ohne diesen Hook gar nichts. Wer sich also ein zweites Mal registriert, weil die erste Mail
 * fehlte, bekäme nie eine. Darum: unbestätigt → Bestätigungslink neu, bestätigt → Hinweis.
 */
async function onExistingUserSignUp({
  user,
}: {
  user: { id: string; email: string; emailVerified: boolean };
}): Promise<void> {
  if (!user.emailVerified) {
    const token = await createEmailVerificationToken(
      env.AUTH_SECRET,
      user.email,
      undefined,
      VERIFY_HOURS * 60 * 60,
      { userId: user.id },
    );
    await sendVerificationMail(
      user.email,
      `${env.APP_URL}/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent("/")}`,
    );
    return;
  }
  await sendMail({
    to: user.email,
    subject: "Du hast schon ein wawisys-Konto",
    ...buttonMail({
      heading: "Du hast schon ein Konto",
      intro:
        "Mit dieser Adresse gibt es bereits ein Konto bei wawisys. Melde dich einfach an – mit deinem Passwort oder einem Anmeldelink per Mail.",
      button: "Zur Anmeldung",
      url: `${env.APP_URL}/login`,
      outro: "Hast du dich nicht registriert, ignoriere diese Mail.",
    }),
  });
}

export const auth = betterAuth({
  baseURL: env.APP_URL,
  secret: env.AUTH_SECRET,
  trustedOrigins: [env.APP_URL],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  // Besucher-IP für Better Auths eigenes Limit: bei mittwald setzt der Ingress X-Real-IP, der
  // letzte Eintrag in X-Forwarded-For ist ein geteilter Proxy (packages/db/src/rate-limit.ts)
  advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip"] } },
  rateLimit: {
    enabled: env.NODE_ENV === "production",
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-in/magic-link": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 5 },
      "/reset-password": { window: 60, max: 10 },
      "/change-password": { window: 60, max: 10 },
    },
  },
  // Token zum Zurücksetzen nur als Hash speichern (wie beim Anmeldelink): Wer die Datenbank
  // lesen kann, soll damit kein Passwort neu setzen können.
  verification: {
    storeIdentifier: { default: "plain", overrides: { "reset-password:": "hashed" } },
  },
  user: {
    // Nur bei der Registrierung gesetzt, danach liest sie nur afterEmailVerification
    additionalFields: {
      signupCompany: { type: "string", required: false, input: true },
      signupSlug: { type: "string", required: false, input: true },
    },
  },
  // "/update-user": Sonst ließen sich Name, Bild und die Registrierungsfelder nachträglich setzen.
  // Die übrigen laufen nur über unsere Server-Actions (auth.api.* direkt, am Router vorbei): dort
  // zählt die Bremse je E-Mail-Adresse (auth-limit.ts) und die Registrierung speichert die
  // Zustimmung zu AGB und AVV. Über HTTP gingen beide verloren.
  disabledPaths: [
    "/update-user",
    "/sign-up/email",
    "/sign-in/magic-link",
    "/request-password-reset",
    "/reset-password",
    "/change-password",
    "/send-verification-email",
    "/change-email",
    "/delete-user",
    "/verify-password",
  ],
  emailAndPassword: {
    enabled: true,
    // Erst nach Klick auf den Bestätigungslink anmelden – und erst dann entsteht der Tenant.
    requireEmailVerification: true,
    // Selbst gehostet nach dem ersten Konto geschlossen (SIGNUP_ENABLED=false)
    disableSignUp: !env.SIGNUP_ENABLED,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    // Argon2id statt Better Auths scrypt (SECURITY.md); alte scrypt-Hashes werden weiter geprüft
    password: { hash: hashPassword, verify: verifyPassword },
    onExistingUserSignUp,
    // Passwort vergessen: Link auf unsere eigene Seite, der Token steht in der Adresse
    resetPasswordTokenExpiresIn: RESET_MINUTES * 60,
    sendResetPassword: async ({ user, token }) => {
      await sendMail({
        to: user.email,
        subject: "Neues Passwort für wawisys festlegen",
        ...buttonMail({
          heading: "Passwort zurücksetzen",
          intro: `Mit diesem Link legst du ein neues Passwort fest. Er gilt ${RESET_MINUTES} Minuten und nur einmal.`,
          button: "Neues Passwort festlegen",
          url: `${env.APP_URL}/passwort-neu?token=${encodeURIComponent(token)}`,
          outro:
            "Hast du das nicht angefordert, ignoriere diese Mail – dein Passwort bleibt dann unverändert.",
        }),
      });
    },
    onPasswordReset: async ({ user }) => {
      // Das Passwort ist schon gespeichert – fehlt nur der Hinweis, nicht scheitern
      // (sendMail protokolliert den Grund)
      await sendPasswordChangedMail(user.email).catch(() => undefined);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: VERIFY_HOURS * 60 * 60,
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerificationMail(user.email, url);
    },
    afterEmailVerification: async (user) => {
      await createTenantFromSignup(user.id);
    },
  },
  hooks: {
    // Anmeldung mit Passwort über HTTP (/api/auth/sign-in/email – braucht der e2e-Test) bekommt
    // dieselbe Bremse je E-Mail-Adresse wie das Formular. Direkte auth.api-Aufrufe aus den
    // Server-Actions haben kein ctx.request und sind dort schon gezählt.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email" || !ctx.request) return;
      const email: unknown = (ctx.body as { email?: unknown } | undefined)?.email;
      const limited = await checkAuthLimitFor(
        "sign-in",
        typeof email === "string" ? email.trim().toLowerCase() : "",
        ctx.request.headers,
      );
      if (limited) throw new APIError("TOO_MANY_REQUESTS", { message: limited });
    }),
    // Nach erfolgreicher Passwort-Anmeldung einen alten scrypt-Hash durch Argon2id ersetzen
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const session = ctx.context.newSession;
      const password: unknown = (ctx.body as { password?: unknown } | undefined)?.password;
      if (!session || typeof password !== "string") return;
      try {
        await upgradePasswordHash(db, session.user.id, password);
      } catch (error) {
        // Anmeldung nicht scheitern lassen; nächster Versuch beim nächsten Login
        console.error(
          "[auth] Passwort-Hash umstellen:",
          error instanceof Error ? error.name : error,
        );
      }
    }),
  },
  databaseHooks: {
    // Vom Betreiber gesperrt (Sprint B): keine neue Sitzung, egal ob Passwort oder Anmeldelink
    session: {
      create: {
        before: async (session) => {
          if (await userBlockReason(db, session.userId))
            throw new APIError("FORBIDDEN", {
              message: "Dieses Konto ist gesperrt. Bei Fragen: hello@wawisys.com",
            });
          return { data: session };
        },
      },
    },
    user: {
      create: {
        before: async (user) => {
          const email = user.email.toLowerCase();
          const name = user.name?.trim() || email.split("@")[0] || email;
          return { data: { ...user, email, name } };
        },
      },
    },
  },
  plugins: [
    magicLink({
      expiresIn: MAGIC_LINK_MINUTES * 60,
      storeToken: "hashed",
      // Der Anmeldelink meldet nur an; Konten entstehen über die Registrierung.
      disableSignUp: true,
      sendMagicLink: async ({ email, url }) => {
        await sendMail({
          to: email,
          subject: "Dein Anmeldelink für wawisys",
          ...buttonMail({
            heading: "Anmelden bei wawisys",
            intro: `Mit diesem Link meldest du dich an. Er gilt ${MAGIC_LINK_MINUTES} Minuten.`,
            button: "Jetzt anmelden",
            url,
            outro: "Hast du den Link nicht angefordert, ignoriere diese Mail.",
          }),
        });
      },
    }),
    // Claude-Connector (ENTSCHEIDUNGEN.md, Punkt 26): offene Registrierung, PKCE, Tokens nur als
    // Hash, gültig nur für /mcp. Zustimmung mit Firmenwahl unter /oauth/consent.
    oauthProvider({
      loginPage: "/login",
      consentPage: "/oauth/consent",
      disableJwtPlugin: true,
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      scopes: ["openid", "profile", "email", "offline_access"],
      resources: [MCP_RESOURCE],
      clientRegistrationDefaultResources: [MCP_RESOURCE],
      storeTokens: { hash: (token: string) => hashOAuthToken(token) },
      // Client-Secrets mit ENCRYPTION_KEYS statt Better Auths Verschlüsselung mit AUTH_SECRET
      storeClientSecret: clientSecretStorage,
    }),
    nextCookies(), // muss das letzte Plugin sein
  ],
});

export type Session = typeof auth.$Infer.Session;
