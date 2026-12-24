import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../lib/supabaseConfig.js'

/**
 * Where every API route gets its Supabase address and keys.
 *
 * SUPABASE_SECRET_KEY skips row level security and stays on the server. The
 * older name is read only until that one is set.
 */
export function supabaseEnv() {
  return {
    supabaseUrl: process.env.REACT_APP_SUPABASE_URL || SUPABASE_URL,
    publicKey: SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY || process.env.REACT_APP_SUPABASE_SERVICE_KEY || '',
  }
}
