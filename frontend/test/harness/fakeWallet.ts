/**
 * Fake wallet module standing in for the passkey kit in tests (issue #273).
 * Each call can be configured to succeed, be cancelled or fail.
 */
import {
  setWalletAdapterForTests,
  SignInCancelledError,
  type Session,
  type WalletAdapter,
} from "../../src/wallet/index";

export type WalletCallMode = "ok" | "cancel" | "fail";

export interface FakeWalletOptions {
  session?: Session;
  signIn?: WalletCallMode;
  signXdr?: WalletCallMode;
  assertMoneyAction?: WalletCallMode;
}

export interface FakeWalletCalls {
  signIn: number;
  signXdr: Array<{ unsignedXdr: string; walletAddress: string }>;
  assertMoneyAction: Array<{ walletAddress: string }>;
  signOut: number;
}

export const TEST_SESSION: Session = {
  token: "test-token",
  walletAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  passkeyContractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
};

function fail(call: string): never {
  throw new Error(`Fake wallet: ${call} failed`);
}

export function createFakeWallet(options: FakeWalletOptions = {}) {
  const calls: FakeWalletCalls = { signIn: 0, signXdr: [], assertMoneyAction: [], signOut: 0 };
  let session: Session | undefined = options.session ?? TEST_SESSION;

  const adapter: WalletAdapter = {
    getSession: () => session,
    signIn: async () => {
      calls.signIn += 1;
      const mode = options.signIn ?? "ok";
      if (mode === "cancel") throw new SignInCancelledError();
      if (mode === "fail") fail("signIn");
      session = TEST_SESSION;
      return session;
    },
    signOut: () => {
      calls.signOut += 1;
      session = undefined;
    },
    signXdr: async (unsignedXdr, walletAddress) => {
      calls.signXdr.push({ unsignedXdr, walletAddress });
      const mode = options.signXdr ?? "ok";
      if (mode === "cancel") throw new SignInCancelledError();
      if (mode === "fail") fail("signXdr");
      return `signed:${unsignedXdr}`;
    },
    assertMoneyAction: async (activeSession) => {
      calls.assertMoneyAction.push({ walletAddress: activeSession.walletAddress });
      const mode = options.assertMoneyAction ?? "ok";
      if (mode === "cancel") throw new SignInCancelledError();
      if (mode === "fail") fail("assertMoneyAction");
      return "fake-assertion-token";
    },
  };

  setWalletAdapterForTests(adapter);

  return {
    calls,
    adapter,
    setMode: (mode: Partial<Pick<FakeWalletOptions, "signIn" | "signXdr" | "assertMoneyAction">>) => {
      Object.assign(options, mode);
    },
    restore: () => setWalletAdapterForTests(undefined),
  };
}
