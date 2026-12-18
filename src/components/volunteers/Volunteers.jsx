import VolunteersMain from './VolunteersMain'

export default function Volunteers({ org, session, autoOpenInvite, addToSession, onNavigate }) {
  return <VolunteersMain org={org} session={session} autoOpenInvite={autoOpenInvite} addToSession={addToSession} onNavigate={onNavigate} />
}
