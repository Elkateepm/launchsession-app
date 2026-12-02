import VolunteersMain from './VolunteersMain'

export default function Volunteers({ org, session, autoOpenInvite, addToSession }) {
  return <VolunteersMain org={org} session={session} autoOpenInvite={autoOpenInvite} addToSession={addToSession} />
}
