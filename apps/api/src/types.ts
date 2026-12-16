import type { AppDatabase } from './db/client.js';
import type { EmailService } from './services/email.js';
import type { PaymentProvider } from './services/payment.js';
import type { StorageService } from './services/storage.js';
import type { EnvBindings } from './config/env.js';

export interface AuthUser {
  id: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  role: string;
  bio: string | null;
  skills: string[];
  virtualBalanceCents: number;
  disputesCount: number;
  createdAt: string;
}

export interface AppRuntimeConfig {
  expertEmail: string;
  appOrigin: string;
  airwallexClientId: string | null;
  airwallexApiKey: string | null;
  airwallexEnv: 'demo' | 'prod';
  turnstileSecretKey: string | null;
  resendApiKey: string | null;
  emailFrom: string;
}

export interface AppVariables {
  db: AppDatabase;
  storage: StorageService;
  payment: PaymentProvider;
  email: EmailService;
  config: AppRuntimeConfig;
  user: AuthUser | null;
}

export type AppEnv = {
  Bindings: EnvBindings;
  Variables: AppVariables;
};
