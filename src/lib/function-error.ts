import { FunctionsHttpError } from '@supabase/supabase-js';

/** The `code` an Edge Function answered with, `generic` if it sent none, or `network` if no answer arrived. */
export async function functionErrorCode(err: unknown): Promise<string> {
  if (!(err instanceof FunctionsHttpError)) return 'network';
  try {
    const body: unknown = await err.context.json();
    if (body && typeof body === 'object' && 'code' in body && typeof body.code === 'string') return body.code;
  } catch {
    // no JSON body: generic
  }
  return 'generic';
}
