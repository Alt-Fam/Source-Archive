declare module 'better-sqlite3' {
  type BindParameter = string | number | bigint | Buffer | null;

  interface RunResult {
    changes: number;
    lastInsertRowid: number | bigint;
  }

  interface Statement<BindParameters extends unknown[] = unknown[], Result = unknown> {
    run(...params: BindParameters): RunResult;
    get(...params: BindParameters): Result | undefined;
    all(...params: BindParameters): Result[];
  }

  interface Database {
    pragma(command: string): unknown;
    exec(sql: string): this;
    close(): void;
    transaction<T extends (...args: never[]) => unknown>(fn: T): T;
    prepare<BindParameters extends unknown[] = unknown[], Result = unknown>(
      sql: string
    ): Statement<BindParameters, Result>;
  }

  class DatabaseConstructor implements Database {
    constructor(filename: string);
    pragma(command: string): unknown;
    exec(sql: string): this;
    close(): void;
    transaction<T extends (...args: never[]) => unknown>(fn: T): T;
    prepare<BindParameters extends unknown[] = unknown[], Result = unknown>(
      sql: string
    ): Statement<BindParameters, Result>;
  }

  export type { Database, RunResult, Statement, BindParameter };
  export default DatabaseConstructor;
}
