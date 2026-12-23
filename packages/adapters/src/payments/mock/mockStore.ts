// Where the mock provider keeps its objects. In-memory for tests; a JSON file for local dev, where the api (creates
// sessions, verifies webhooks) and the worker (captures, refunds) are separate processes and must see the same
// objects. The file is read fresh on every call and replaced atomically (write temp file, then rename), so a reader
// never sees a half-written file. Two processes writing at the same instant can still lose one update — acceptable
// for a local mock, never used in staging or production.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { emptyMockState, type MockPaymentsState } from "./mockState.ts";

export interface MockPaymentsStore {
  /** A copy of the latest state. */
  read(): MockPaymentsState;
  /** Runs `fn` on a copy of the latest state and saves it only if `fn` returns (a throw leaves the store unchanged). */
  transact<T>(fn: (state: MockPaymentsState) => T): T;
}

export class InMemoryMockPaymentsStore implements MockPaymentsStore {
  #state: MockPaymentsState = emptyMockState();

  read(): MockPaymentsState {
    return structuredClone(this.#state);
  }

  transact<T>(fn: (state: MockPaymentsState) => T): T {
    const draft = structuredClone(this.#state);
    const result = fn(draft);
    this.#state = draft;
    return structuredClone(result);
  }
}

export const MOCK_PAYMENTS_FILE_NAME = "mock-payments.json";

function isState(value: unknown): value is MockPaymentsState {
  return typeof value === "object" && value !== null && (value as { version?: unknown }).version === 1;
}

export class FileMockPaymentsStore implements MockPaymentsStore {
  readonly path: string;
  readonly #dir: string;

  constructor(directory: string) {
    this.#dir = directory;
    this.path = join(directory, MOCK_PAYMENTS_FILE_NAME);
    mkdirSync(directory, { recursive: true });
  }

  read(): MockPaymentsState {
    let text: string;
    try {
      text = readFileSync(this.path, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return emptyMockState();
      throw err;
    }
    const parsed: unknown = JSON.parse(text);
    if (!isState(parsed)) throw new Error(`Mock payments store ${MOCK_PAYMENTS_FILE_NAME} has an unknown format; delete it to reset`);
    return parsed;
  }

  transact<T>(fn: (state: MockPaymentsState) => T): T {
    const draft = this.read();
    const result = fn(draft);
    const temp = join(this.#dir, `.${MOCK_PAYMENTS_FILE_NAME}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
    writeFileSync(temp, JSON.stringify(draft), { encoding: "utf8", mode: 0o600 });
    renameSync(temp, this.path);
    return structuredClone(result);
  }
}
