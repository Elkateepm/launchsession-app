// What a sign-up told us about their vetting: a certificate photo or number
// on file, a check in progress, a 'yes' with nothing to show, or nothing.
export function dbsInfo(a) {
  if (a?.dbs_certificate_path || a?.dbs_number) return 'on_file'
  if (a?.dbs_status === 'in_progress') return 'in_progress'
  if (a?.dbs_status === 'yes') return 'said_yes'
  return 'none'
}
