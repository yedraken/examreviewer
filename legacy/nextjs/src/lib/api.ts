import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

/** Wrap a route handler so thrown errors become JSON { error } responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e: unknown) {
      if (e instanceof ZodError) {
        return NextResponse.json({ error: 'Invalid request', issues: e.issues }, { status: 400 });
      }
      const message = e instanceof Error ? e.message : String(e);
      console.error(e);
      return NextResponse.json({ error: message }, { status: 500 });
    }
  };
}
