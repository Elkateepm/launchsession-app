// What deleting a session does, in one place for every screen that offers it.
// Mirrors supabase/migrations/20261209230000_session_delete_cascade.sql.
export const DELETE_SESSION_WARNING =
  'This deletes the session everywhere: its register and attendance, team and volunteer bookings, ' +
  'reflection and follow-ups, notes, tasks, outcomes and room or kit bookings.\n\n' +
  'Injury reports, safeguarding records, form replies, payments, photos and messages are kept, no longer linked to the session.\n\n' +
  "This can't be undone."
