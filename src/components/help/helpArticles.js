// The help centre's articles. Content only: who sees what, search and wording
// live in lib/helpCentre.js.
//
// Writing one:
//   **Bold** is the exact name of a button, tab or page. Check it in the code
//     before you write it, and change it here when the screen changes.
//   {person} {people} {Person} {People} {session} {sessions} {Session}
//   {Sessions} {group} {Group} {Groups} become the organisation's own words.
//     Safeguarding wording stays fixed, as in lib/terminology.js.
//   who   who can use this, in the side menu's own terms (see isItemVisible in
//     navConfig): moduleKey, accessKey, adminOnly, managerOnly, id. Leave it
//     out for something everyone can do. `anyAccess` means the organisation
//     needs the module but the person needs no access to it.
//   popular  listed on the help centre's front page (the first six a person can read).
//   open  a button to the screen: { label, tab, payload }.
//   more  extra headed parts: { title, steps } or { title, text }.

export const HELP_TOPICS = [
  { id: 'start', label: 'Getting started', icon: 'home', summary: 'Finding your way around and signing in' },
  { id: 'sessions', label: '{Sessions} & projects', icon: 'sessions', summary: 'Plan, repeat and look back' },
  { id: 'registers', label: 'Registers', icon: 'registers', summary: 'Sign in, sign out and put mistakes right' },
  { id: 'people', label: '{People}', icon: 'children', summary: 'Profiles and sign-ups' },
  { id: 'team', label: 'Team & access', icon: 'team', summary: 'Invites, roles and who can open what' },
  { id: 'volunteers', label: 'Volunteers', icon: 'volunteers', summary: 'Invites, cover and hours' },
  { id: 'forms', label: 'Forms & messages', icon: 'forms', summary: 'Consent, feedback and newsletters' },
  { id: 'safety', label: 'Safeguarding & safety', icon: 'safeguarding', summary: 'Concerns, injuries, risk and medical' },
  { id: 'reports', label: 'Reports', icon: 'reports', summary: 'Figures for funders and your board' },
  { id: 'money', label: 'Payments & bookings', icon: 'payments', summary: 'Charges, pay links and kit' },
  { id: 'settings', label: 'Settings', icon: 'settings', summary: 'Your organisation, branding and plan' },
]

const SESSIONS = { id: 'planner', moduleKey: 'planner' }
const PROJECTS = { id: 'projects', accessKey: 'planner' }
const REGISTERS = { id: 'registers', moduleKey: 'registers' }
const PEOPLE = { id: 'children', accessKey: 'people' }
const TEAM = { id: 'team', managerOnly: true }
const VOLUNTEERS = { id: 'volunteers', moduleKey: 'volunteers' }
const FORMS = { id: 'forms', moduleKey: 'forms' }
const SAFEGUARDING = { id: 'safeguarding', moduleKey: 'safeguarding' }
const RISK = { id: 'risk_assessments', moduleKey: 'risk_assessments' }
const MEDICAL = { id: 'medical_alerts', moduleKey: 'medical_alerts' }
const REPORTS = { id: 'reports', moduleKey: 'reports' }
const PAYMENTS = { id: 'payments', moduleKey: 'payments' }
const ADMIN = { adminOnly: true }

const openSettings = (label, section) => ({ label, tab: 'settings', payload: { section } })

export const HELP_ARTICLES = [
  // ── Getting started ──
  {
    id: 'find-your-way-around', topic: 'start',
    title: 'Find your way around',
    summary: 'Where things are on a computer and on a phone.',
    keywords: 'menu navigation where is sidebar launch more create home lost',
    steps: [
      '**Home** shows today: what is on, who has arrived and what needs your attention. Tap anything in **Needs attention** to go straight to it.',
      'On a computer, every area is in the menu down the side. **Create** at the top starts something new from wherever you are.',
      'On a phone, the bar at the bottom holds **Home** and the areas you use most. **More** opens everything else, and the **Launch** button in the middle starts something new.',
      'On Home, use search to find a {person} or a {session} by name.',
    ],
    tip: 'You only see the areas you have been given. If something is missing, ask an admin to check your access.',
    open: { label: 'Go to Home', tab: 'home' },
  },
  {
    id: 'sign-in', topic: 'start',
    title: 'Sign in',
    summary: 'Find your organisation, then use your own email and password.',
    keywords: 'login log in password members cannot access account',
    steps: [
      'Go to **app.launchsession.co.uk/members**.',
      'Type the name of your organisation and press **Find my workspace**.',
      'Enter the email address your invite was sent to and your password, then press **Sign in**.',
      'On your own device, tick **Keep me signed in on this device**. Leave it unticked on a shared one.',
    ],
    tip: 'Set-up links in invite emails work once. If yours has already been used, sign in with the password you chose.',
    related: ['reset-password', 'two-step'],
  },
  {
    id: 'reset-password', topic: 'start', popular: true,
    title: 'Reset or change your password',
    summary: 'Forgotten it, or just want a new one.',
    keywords: 'forgot forgotten login locked out email link',
    more: [
      { title: 'You have forgotten it', steps: [
        'On the sign-in page press **Forgot password?**',
        'Enter your email address and press **Send reset link**.',
        'Open the email and follow the link. Check your spam folder if it has not arrived.',
        'Choose a new password and press **Update password**.',
      ] },
      { title: 'You are signed in', steps: [
        'Open your profile by pressing your name or photo.',
        'Under **Account**, press **Password**.',
        'Type the new password twice and press **Change password**.',
      ] },
      { title: 'Someone on your team is stuck', text: 'An owner or admin can open the person on **Team** and press **Send password reset link**.' },
    ],
  },
  {
    id: 'two-step', topic: 'start',
    title: 'Set up two-step sign-in',
    summary: 'A code from your phone as well as your password.',
    keywords: '2fa mfa authenticator code security lost phone new phone',
    steps: [
      'Get an authenticator app if you do not have one: Google Authenticator, Microsoft Authenticator or your iPhone’s Passwords app.',
      'Open your profile and find **Two-step sign-in**, then press **Set up**.',
      'Scan the code with your app. On the same phone, press **Add to my authenticator app** instead.',
      'Type the 6-digit code it shows and press **Turn on**.',
    ],
    more: [{ title: 'Lost or changed your phone', text: 'Ask another admin to open your name on **Team** and press **Reset** beside **Two-step sign-in**. Sign in with your password, then set it up again.' }],
    tip: 'Owners and admins need two-step sign-in to open LaunchSession.',
  },
  {
    id: 'your-profile', topic: 'start',
    title: 'Update your profile',
    summary: 'Your photo, contact details and light or dark mode.',
    keywords: 'picture photo phone emergency contact dbs pvg accessni dark mode theme appearance sign out',
    steps: [
      'Press your name or photo. On a computer it is at the bottom of the side menu: choose **My profile**.',
      'Tap your photo to change it.',
      'Add your phone number, an emergency contact and your criminal record check details (DBS in England and Wales, PVG in Scotland, AccessNI in Northern Ireland), and press **Save**.',
      'Under **Appearance**, choose **Light**, **Dark** or **Match device**. It only changes the app for you.',
    ],
  },
  {
    id: 'home-screen', topic: 'start',
    title: 'Put LaunchSession on your phone',
    summary: 'Open it full screen, like any other app.',
    keywords: 'install app download iphone android home screen full screen',
    more: [
      { title: 'iPhone', steps: ['Open LaunchSession in Safari.', 'Tap **Share** in Safari’s toolbar.', 'Choose **Add to Home Screen**.'] },
      { title: 'Android', steps: ['Open LaunchSession in Chrome.', 'Press **Install** when LaunchSession offers it, or choose the install option in Chrome’s menu.'] },
    ],
  },

  // ── Sessions and projects ──
  {
    id: 'plan-session', topic: 'sessions', popular: true, who: SESSIONS,
    title: 'Plan a {session}',
    summary: 'Its register is ready as soon as you save.',
    keywords: 'create new add schedule activity workshop trip event book',
    steps: [
      'Open **{Sessions}** and press **+ New {session}**.',
      'Choose the kind of {session}, or start from a template.',
      'Fill in the details: name, date, times, place, how many it holds and who is leading.',
      'Choose who it is for, the staff running it and any volunteer places.',
      'Say what it needs, such as a risk assessment or consent, and attach any forms.',
      'Check the review. Under **Save as**, choose whether to publish it, schedule it or keep it as a draft, then press the button at the bottom.',
    ],
    tip: 'A trip works the same way: choose **Trip** as the kind.',
    open: { label: 'Plan one now', tab: 'planner', payload: { autoOpenWizard: true } },
    related: ['change-session', 'running-order', 'risk-assessment'],
  },
  {
    id: 'change-session', topic: 'sessions', who: SESSIONS,
    title: 'Change, copy or delete a {session}',
    summary: 'Everything is behind the three dots on its card.',
    keywords: 'edit duplicate repeat weekly cancel remove template reuse',
    steps: [
      'Open **{Sessions}** and find it. Search by name or place if the list is long.',
      'Press **•••** on its card.',
      '**Edit** changes the details. **Duplicate** copies it so you can pick a new date.',
      '**Save as template** keeps it for next time. Find your templates under **Templates** at the top of the page.',
    ],
    tip: '**Delete** also deletes the attendance recorded for it, and cannot be undone.',
    open: { label: 'Open {Sessions}', tab: 'planner' },
  },
  {
    id: 'running-order', topic: 'sessions', who: SESSIONS,
    title: 'Build a running order',
    summary: 'Plan what happens minute by minute, then run it on the day.',
    keywords: 'session plan activities games library lesson timetable print',
    steps: [
      'On the {session}’s card, press **Build plan**.',
      'Start from a ready-made shape, pick activities from the library, or add your own.',
      'Set how long each part lasts and what it needs. Equipment collects under **What to bring**.',
      'Press **Save plan**.',
      'On the day, open the plan and choose **Run it** to see what is on now and what comes next.',
    ],
    open: { label: 'Open {Sessions}', tab: 'planner' },
  },
  {
    id: 'reflection', topic: 'sessions', who: SESSIONS,
    title: 'Write a reflection',
    summary: 'Capture what worked while it is fresh.',
    keywords: 'review feedback evaluate outcomes learning after session debrief',
    steps: [
      'After closing the register, press **Continue to reflection**. Or press **Add reflection** on the {session}’s card later.',
      'Rate how it went and tick the changes you saw.',
      'Add what worked, what to adapt, and any follow-up action with an owner and a date.',
      'Save it. Your answers feed into reports.',
    ],
    open: { label: 'Open {Sessions}', tab: 'planner' },
    related: ['ask-how-it-went'],
  },
  {
    id: 'calendar', topic: 'sessions', who: { id: 'calendar', moduleKey: 'calendar' },
    title: 'Use the calendar',
    summary: 'See the week or month, and add it to your own calendar.',
    keywords: 'google outlook apple ics sync month week dates diary',
    steps: [
      'Open **Calendar** and move between weeks or months with the arrows.',
      'Tap anything to see its details, staff and risk assessment.',
      'Press **+ Plan something** to add to it.',
      'To copy it into your own diary, open **More** and choose **Add to Google, Outlook or Apple calendar**. It downloads a file of what is planned now, so download it again after changes.',
    ],
    open: { label: 'Open Calendar', tab: 'calendar' },
  },
  {
    id: 'project', topic: 'sessions', who: PROJECTS,
    title: 'Set up a holiday club or project',
    summary: 'Many days at once, each with its own register.',
    keywords: 'holiday scheme residential programme haf multi-day summer easter half term',
    steps: [
      'Open **Projects** and press **+ New project**.',
      'Pick a school holiday, or type a name and choose the dates.',
      'Choose the days it runs. Tap a date to leave it out.',
      'Set the usual times and venue, then create the project. Any day can be changed afterwards.',
      'Open the project and add people under **{People}** and **Team**. They are carried into each day.',
    ],
    open: { label: 'Open Projects', tab: 'projects_list' },
  },

  // ── Registers ──
  {
    id: 'take-register', topic: 'registers', popular: true, who: REGISTERS,
    title: 'Take a register',
    summary: 'Staff, volunteers and the kiosk share one register. Open screens check for updates every five seconds.',
    keywords: 'attendance sign in sign out absent late arrive leave present collection',
    steps: [
      'Press **Open register** on the {session}, from Home or **{Sessions}**.',
      'Press **Sign in** beside each name. The first one starts the {session}.',
      'Search across all lists by name. Check the action beside the right person, then select them.',
      'Press **Absent** for anyone not coming and choose why.',
      'When they leave, press **Sign out**. Complete any collection and identity checks your organisation requires.',
    ],
    tip: 'Tapped the wrong name? Press **Undo** in the message that appears.',
    open: { label: 'Open Registers', tab: 'registers' },
    related: ['walk-in', 'kiosk', 'close-register', 'fix-register'],
  },
  {
    id: 'walk-in', topic: 'registers', who: REGISTERS,
    title: 'Add someone who turns up',
    summary: 'A walk-in, whether or not they are already on record.',
    keywords: 'walk-in unexpected new visitor not on list drop in',
    steps: [
      'In the open register, press **+ Walk-in**.',
      'Search for their name first, so they are not added twice.',
      'If they are new, press **Create temporary walk-in** and add their name, an emergency contact and consent for today.',
      'Press **Create & Sign In**. Fill in the rest of their profile afterwards.',
    ],
    open: { label: 'Open Registers', tab: 'registers' },
  },
  {
    id: 'close-register', topic: 'registers', who: REGISTERS,
    title: 'Close a register',
    summary: 'Everyone accounted for, then done.',
    keywords: 'finish end session still open complete',
    steps: [
      'Press **Close register** at the bottom of the register.',
      'Sign out anyone still shown as on site.',
      'For names nobody marked, tick to confirm they did not come and press **Mark remaining absent**.',
      'Press **Close register**.',
    ],
    tip: 'If it says **Staff only to close**, ask an admin or a staff member to do it.',
    open: { label: 'Open Registers', tab: 'registers' },
    related: ['reflection', 'fix-register'],
  },
  {
    id: 'fix-register', topic: 'registers', who: REGISTERS,
    title: 'Put a mistake right after closing',
    summary: 'Correct one person, or reopen the whole register.',
    keywords: 'wrong edit change correct attendance reopen past old history',
    steps: [
      'Open **Registers** and press **Past registers** (**History** on a phone).',
      'Open the register and press **Correct attendance**.',
      'Choose the person, what it should say and why, then press **Confirm correction**.',
    ],
    more: [{ title: 'Reopen it', text: 'Owners and admins can choose **Reopen register** under **More options**. You need to give a reason, and every change is recorded.' }],
    open: { label: 'Open Registers', tab: 'registers' },
  },
  {
    id: 'paper-register', topic: 'registers', who: REGISTERS,
    title: 'Use a paper register',
    summary: 'Print one for the day, then type it up.',
    keywords: 'print offline no signal wifi sheet',
    steps: [
      'Open the register, press **•••** and choose **Print a paper register**.',
      'Afterwards, press **Enter from paper** on Home or open the original register and choose **Enter from paper**. Staff can also do this in a closed register.',
      'Add any missing names, mark attendance and check the times against the sheet. You can attach a photo. Press **Save**. Closing an open register is a separate step.',
    ],
    open: { label: 'Open Registers', tab: 'registers' },
  },
  {
    id: 'kiosk', topic: 'registers', who: REGISTERS,
    title: 'Let people sign themselves in',
    summary: 'Turn a tablet into a sign-in screen at the door.',
    keywords: 'kiosk tablet self sign in ipad pin',
    steps: [
      'Open the {session} register on a supervised tablet. Choose **•••** then **Kiosk mode**.',
      'The first time, choose a 4-digit PIN. Only staff should know it.',
      'Type at least two letters of a name, then press **Sign in** or **Sign out**. If collection checks apply, ask staff to sign the person out on their register.',
      'Press **Staff exit** and enter the PIN to leave.',
    ],
    open: { label: 'Go to Home', tab: 'home' },
  },

  // ── Young people ──
  {
    id: 'add-person', topic: 'people', popular: true, who: PEOPLE,
    title: 'Add a {person}',
    summary: 'Fill it in yourself, or let the parent do it.',
    keywords: 'new child register enrol sign up join parent link sibling brother sister qr',
    steps: [
      'Open **{People}** and press **+ Add {person}**.',
      '**Fill it in now** if you have the details. Only a first name is needed to start, and brothers and sisters can be added together.',
      '**Send a link** to email the parent or carer, or copy a link for them.',
      '**Hand the phone over** to let the parent fill it in on your device.',
    ],
    tip: 'Forms filled in by parents wait under **Registration requests** until you approve them.',
    open: { label: 'Open {People}', tab: 'children' },
    related: ['approve-registration', 'import-people'],
  },
  {
    id: 'approve-registration', topic: 'people', who: PEOPLE,
    title: 'Approve a registration',
    summary: 'Check what a parent sent before it is added.',
    keywords: 'request pending parent form decline accept waiting',
    steps: [
      'Open **{People}** and choose **Registration requests**.',
      'Read through the details, medical information and consents.',
      'Press **Approve** to add them, or **Decline** with a reason only your team sees.',
    ],
    open: { label: 'See requests', tab: 'children', payload: { openRegistrationRequests: true } },
  },
  {
    id: 'import-people', topic: 'people', who: REGISTERS,
    title: 'Import a spreadsheet',
    summary: 'Bring everyone in at once from Excel or CSV.',
    keywords: 'upload excel csv bulk list move data google sheets',
    steps: [
      'Open **Registers** and press **Import register**.',
      'Drop in your file, or paste the rows. It takes up to 2,000 at a time.',
      'Check that each column has been matched to the right detail. Set any you do not want to skip.',
      'Press the import button. Anything that could not be used is listed for you.',
    ],
    tip: 'No spreadsheet yet? Press **Download Excel template**, or **Fill in on screen**.',
    open: { label: 'Open Registers', tab: 'registers' },
  },
  {
    id: 'edit-person', topic: 'people', who: PEOPLE,
    title: 'Update a profile',
    summary: 'Contacts, medical details, consents and photo.',
    keywords: 'change edit phone address allergy consent photo leave remove archive left',
    steps: [
      'Open **{People}** and choose their name.',
      'Press **Edit**, make your changes and press **Save**.',
      'Check the consents while you are there: photo, trip, medical and data sharing.',
    ],
    more: [{ title: 'They have left', text: 'Open **Registers**, choose **Everyone** and open their profile. Under **More actions**, press **Remove from register**. Their past attendance is kept.' }],
    open: { label: 'Open {People}', tab: 'children' },
  },
  {
    id: 'groups', topic: 'people', who: REGISTERS,
    title: 'Set up {Groups}',
    summary: 'Sort people by age, ability or team.',
    keywords: 'group bubble squad class team colour move assign',
    steps: [
      'Open **Registers**, press **Tools** and choose **Manage {Groups}**.',
      'Add each one with a name and a colour.',
      'To move several people at once, press **Select**, tick their names and choose where to move them.',
    ],
    open: { label: 'Open Registers', tab: 'registers' },
  },

  // ── Team and access ──
  {
    id: 'invite-team', topic: 'team', who: TEAM,
    title: 'Invite someone to your team',
    summary: 'By email, or with a link they can scan.',
    keywords: 'add staff colleague new starter account invitation resend role join link qr',
    steps: [
      'Open **Team** and press **+ Invite someone**.',
      'Add their name and email, and choose their role.',
      'If you are an admin, choose what they can open.',
      'Press **Send invite**. They get an email to choose a password.',
    ],
    more: [
      { title: 'Share a link instead', text: 'Choose **Share a link or QR**. Nobody gets in until you approve them on **Team** and choose their role.' },
      { title: 'They have not joined', text: 'Choose **Invited** on Team and press **Resend**.' },
    ],
    open: { label: 'Open Team', tab: 'team' },
    related: ['team-access'],
  },
  {
    id: 'team-access', topic: 'team', who: ADMIN,
    title: 'Choose who can open what',
    summary: 'Set it for a whole role, or for one person.',
    keywords: 'permissions access restrict view only hide module sensitive role',
    steps: [
      'Open **Settings**, then **Team access**.',
      'On **People**, choose someone and set each area to **Full**, **View** or **None**.',
      'On **Roles**, set what every manager or staff member gets.',
      '**History** shows who changed what.',
    ],
    tip: 'Staff cannot see sensitive areas such as safeguarding, medical alerts and payments until an admin turns them on.',
    open: openSettings('Open Team access', 'access'),
  },
  {
    id: 'roles', topic: 'team', who: TEAM,
    title: 'What each role can do',
    summary: 'Admin, manager, staff and volunteer.',
    keywords: 'role permission difference promote change owner',
    more: [
      { title: 'Owner and admin', text: 'Full access, including settings, billing and branding.' },
      { title: 'Manager', text: 'Everything staff can do, plus approving new people and managing the team.' },
      { title: 'Staff', text: 'Runs {sessions} and registers, and sees the {people} they work with.' },
      { title: 'Volunteer', text: 'Uses the volunteer portal for their {sessions}, messages and hours.' },
      { title: 'Change someone’s role', text: 'An owner or admin can open the person on **Team** and choose a new one under **Account role**.' },
    ],
    open: { label: 'Open Team', tab: 'team' },
  },
  {
    id: 'remove-team', topic: 'team', who: ADMIN,
    title: 'Remove someone who has left',
    summary: 'Stop them signing in to your organisation.',
    keywords: 'leaver delete account staff offboard',
    steps: [
      'Open **Settings**, then **People & invitations**.',
      'Find their name and press the bin beside it.',
      'Confirm that you want to remove them.',
    ],
    open: openSettings('Open People & invitations', 'users'),
  },
  {
    id: 'support-access', topic: 'team', who: ADMIN,
    title: 'Let LaunchSession look at your account',
    summary: 'Only when you say yes, and only for 24 hours.',
    keywords: 'support access approve permission privacy log engineer',
    steps: [
      'If we need to see a problem for ourselves, we ask first. The request appears on Home.',
      'Press **Approve for 24 hours** or **Decline**.',
      'Press **End access** at any time to stop it early.',
      'Everything we open or change is listed in **Settings**, under **LaunchSession support**.',
    ],
    open: openSettings('See the access log', 'support'),
  },

  // ── Volunteers ──
  {
    id: 'invite-volunteer', topic: 'volunteers', who: VOLUNTEERS,
    title: 'Invite a volunteer',
    summary: 'They get their own portal, not the full app.',
    keywords: 'add new helper apply application sign up qr portal',
    steps: [
      'Open **Volunteers** and press **+ Invite a volunteer**.',
      'Add their email address and press **Send invite**.',
      'They choose a password, fill in their details and see the {sessions} they can help with.',
    ],
    more: [{ title: 'Let people apply', text: 'Press **Share the portal** and choose **Show the sign-up QR code**. Applications wait on the Volunteers page for you to approve.' }],
    open: { label: 'Invite a volunteer', tab: 'volunteers', payload: { autoOpenInvite: true } },
  },
  {
    id: 'volunteer-cover', topic: 'volunteers', who: VOLUNTEERS,
    title: 'Get volunteers for a {session}',
    summary: 'Pick them yourself, or say yes to offers.',
    keywords: 'cover assign rota accept decline asking to help request spaces',
    steps: [
      'On Home, press **+ Add volunteers** on the {session}’s card, choose people and add them.',
      'Volunteers can also offer from their portal by pressing **Ask to help**.',
      'Offers appear on **Volunteers** as **Volunteers asking to help**, and on the {session}. Press **Accept** or **Decline**.',
      'The **Coverage** tab on Volunteers shows which {sessions} still need people.',
    ],
    open: { label: 'Open Volunteers', tab: 'volunteers' },
  },
  {
    id: 'volunteer-hours', topic: 'volunteers', who: VOLUNTEERS,
    title: 'Record volunteer hours',
    summary: 'They are counted from the register.',
    keywords: 'time timesheet certificate proof hours total',
    steps: [
      'Open the {session}’s register and find the team near the bottom.',
      'Press **Sign in** when a volunteer arrives and **Sign out** when they leave.',
      'The time between counts towards their hours. They can see the total in their portal.',
    ],
    open: { label: 'Open Registers', tab: 'registers' },
  },

  // ── Forms and messages ──
  {
    id: 'forms-around', topic: 'forms', popular: true, who: FORMS,
    title: 'Find your way around Forms',
    summary: 'Find a form, read replies or make a {session} report.',
    keywords: 'forms tutorial tour guide how to learn tabs feedback replies ready-made',
    steps: [
      'Open **Office**, then **Forms**.',
      'Find a form under **Your forms**. Replies that need checking come first. Use **Filters** to change the order.',
      '**Feedback** shows how each {session} went and what people are asked afterwards.',
      'Open **Replies** to see responses you can read. Admins can use **New form** to start from a template.',
      'Press **How Forms works** at the top for a step-by-step tutorial. Each step has a **Show me** button that takes you there.',
    ],
    open: { label: 'Open Forms', tab: 'forms' },
    related: ['make-form', 'form-replies', 'ask-how-it-went'],
  },
  {
    id: 'make-form', topic: 'forms', who: { ...FORMS, adminOnly: true },
    title: 'Make a form and share it',
    summary: 'Consent, sign-ups, feedback and more.',
    keywords: 'create survey consent permission slip registration link qr email publish',
    steps: [
      'Open **Office**, then **Forms**, and press **New form**.',
      'Choose **Use a template** for a head start, or **Blank form**.',
      'Change the questions, then press **Publish Form**. Until then it is a draft and nobody can fill it in.',
      'Press **Share** on the form to copy its link, email it, send it on WhatsApp or show a QR code.',
    ],
    open: { label: 'Open Forms', tab: 'forms' },
    related: ['form-replies', 'form-whatsapp'],
  },
  {
    id: 'form-replies', topic: 'forms', who: FORMS,
    title: 'Read the replies',
    summary: 'And choose who else can see them.',
    keywords: 'responses submissions answers results inbox private',
    steps: [
      'Open **Forms** and choose **Replies**. New ones are marked.',
      'Filter by form or by {session}, or search by name or answer. **To check** gathers replies that mention medical needs, medication or withdrawn consent.',
      'Open a reply to read it.',
    ],
    more: [{ title: 'Who can read them', text: 'Admins always can. To let someone else, an admin can press **More** on the form and choose **Who can read replies**.' }],
    open: { label: 'Open Forms', tab: 'forms' },
  },
  {
    id: 'ask-how-it-went', topic: 'forms', popular: true, who: FORMS,
    title: 'Ask how a {session} went',
    summary: 'Send a short form to the people who were there.',
    keywords: 'feedback reflection survey after past parents volunteers young people evaluation',
    steps: [
      'Open **Forms**, then the **Feedback** tab, and press **Ask for feedback** on a {session}. If feedback is already in, open **Read feedback** and choose **Ask more people**. Or press **•••** on a past {session} and choose **Ask how it went**.',
      'Choose who to ask: your team, {people}, parents and carers, or volunteers.',
      'Check the form. If there is not one yet, an admin can press **Use this form** to take a ready-made one.',
      'Send it by **Email** or **WhatsApp**, or use **Show QR code** or **Copy link**.',
    ],
    tip: 'Replies land on that {session}’s review in Feedback. The same short form is used every time, so these forms do not appear in your list. Change their questions under **What people are asked**.',
    open: { label: 'Open Forms', tab: 'forms' },
    related: ['reflection', 'form-whatsapp'],
  },
  {
    id: 'form-whatsapp', topic: 'forms', who: FORMS,
    title: 'Send a form on WhatsApp',
    summary: 'One at a time, or to everyone at once.',
    keywords: 'whatsapp message text phone mobile business meta bulk',
    steps: [
      'On the form, press **Share**, then **WhatsApp it**. When asking how a {session} went, choose **WhatsApp**.',
      'Choose who to message. Each one opens your own WhatsApp with the message written, and you press send.',
    ],
    more: [{ title: 'Message everyone at once', text: 'An admin can connect a WhatsApp Business account in **Settings**, under **Integrations**. You can then message up to 100 people in one go. Meta charges your organisation for each message.' }],
    open: { label: 'Open Forms', tab: 'forms' },
    related: ['connect-whatsapp'],
  },
  {
    id: 'messages', topic: 'forms', who: { id: 'messaging', moduleKey: 'messaging' },
    title: 'Message your team',
    summary: 'Conversations that stay inside LaunchSession.',
    keywords: 'chat conversation staff volunteers send',
    steps: [
      'Open **Messaging** and start a new conversation.',
      'Say what it is about and who it is for, then press **Start conversation**.',
      'Write your message and press **Send**.',
    ],
    open: { label: 'Open Messaging', tab: 'messaging' },
  },
  {
    id: 'newsletter', topic: 'forms', who: { id: 'newsletter', moduleKey: 'messaging' },
    title: 'Send a newsletter',
    summary: 'Write it, choose who gets it, send it.',
    keywords: 'email parents update bulk round-up mailing',
    steps: [
      'Open **Office**, then **Newsletter**, and press **New newsletter**.',
      'Add a subject, then build it from headings, text, images and buttons.',
      'Choose who gets it. Someone in two groups still gets one email.',
      'Press **Send a test to me** to check it, then **Send newsletter**.',
    ],
    open: { label: 'Open Newsletter', tab: 'newsletter' },
  },

  // ── Safeguarding and safety ──
  {
    id: 'report-concern', topic: 'safety', popular: true, who: { ...SAFEGUARDING, anyAccess: true },
    title: 'Report a safeguarding concern',
    summary: 'Anyone on the team can. Small things matter.',
    keywords: 'worried child protection disclosure abuse harm dsl cause for concern incident',
    urgent: 'If a child is in immediate danger, call 999 first.',
    steps: [
      'On Home, press **Raise a concern**. On a phone you can also press **Launch**, then **Report Incident**.',
      'Read the confidentiality note and press **I understand — Continue**.',
      'Say what happened, when and where. Use the child’s own words where you can.',
      'Record anything you did straight away and who you told, then press **Submit Concern**.',
      'Tell your safeguarding lead as well. Do not discuss it with anyone else.',
    ],
    open: { label: 'Go to Home', tab: 'home' },
  },
  {
    id: 'follow-up-concern', topic: 'safety', who: SAFEGUARDING,
    title: 'Follow up a concern',
    summary: 'Give it an owner, record what was decided, or open a case.',
    keywords: 'case escalate close resolve dsl assign chronology',
    steps: [
      'Open **Safeguarding Hub** and choose **Concerns**.',
      'Open the concern. Choose who owns it and set a date to follow up.',
      'Add notes on what has been done, update the status and press **Save changes**.',
      'If it needs more than a note, press **Make this a case**.',
    ],
    tip: 'Every change is kept in the hub’s **Audit log**.',
    open: { label: 'See concerns', tab: 'safeguarding', payload: { subTab: 'concerns' } },
  },
  {
    id: 'log-injury', topic: 'safety',
    title: 'Log an injury',
    summary: 'Straight into the accident book.',
    keywords: 'accident first aid hurt bump fall accident book riddor parent told',
    steps: [
      'On Home, press **Log an injury**. While a {session} is running, use the button on its card so the two are linked.',
      'Say who was hurt, when, what happened and the first aid given.',
      'Record whether the parent or carer has been told. You can save now and tell them at collection.',
      'Press **Save to accident book**.',
    ],
    open: { label: 'Go to Home', tab: 'home' },
  },
  {
    id: 'safeguarding-lead', topic: 'safety', who: ADMIN,
    title: 'Set your safeguarding lead',
    summary: 'So staff can call them from the app.',
    keywords: 'dsl designated contact policy upload phone',
    steps: [
      'Open **Settings**, then **Safeguarding**.',
      'Add their name, phone number and email, and press **Save DSL Details**.',
      'Upload your safeguarding policy on the same page so staff can read it.',
    ],
    open: openSettings('Open Safeguarding settings', 'safeguarding'),
  },
  {
    id: 'risk-assessment', topic: 'safety', who: RISK,
    title: 'Write a risk assessment',
    summary: 'Start from a template and fill in the gaps.',
    keywords: 'hazard control matrix approve sign off trip ra',
    steps: [
      'Open **Risk Assessments** and press **New assessment**. **Use template** and **Use previous** save you starting from nothing.',
      'Add each hazard: what could go wrong, who it affects and what you will do about it.',
      'Fill in the emergency plan, so it is one tap away on the day.',
      'Ask a manager or admin to press **Approve assessment**.',
    ],
    open: { label: 'Open Risk Assessments', tab: 'risk_assessments' },
    related: ['attach-risk', 'review-risk'],
  },
  {
    id: 'attach-risk', topic: 'safety', who: RISK,
    title: 'Attach a risk assessment to a {session}',
    summary: 'From the assessment or while planning.',
    keywords: 'link add missing needed session trip',
    steps: [
      'Open the assessment and choose **Sessions**.',
      'Press **+ Attach to Session** and choose the one you want.',
      'Or, when planning a {session}, say it needs a risk assessment. A **Risk** step then lets you choose or create one.',
    ],
    open: { label: 'Open Risk Assessments', tab: 'risk_assessments' },
  },
  {
    id: 'review-risk', topic: 'safety', who: RISK,
    title: 'Review or update a risk assessment',
    summary: 'Keep it current, including on the day.',
    keywords: 'overdue renew expired weather change dynamic',
    steps: [
      'Open the assessment. A manager or admin can press **Start review**.',
      'If nothing has changed, choose **No changes — renew**. Otherwise choose **Changes required** and edit it.',
      'If something changes on the day, such as the weather, press **Record an update** and say what you did.',
    ],
    open: { label: 'Open Risk Assessments', tab: 'risk_assessments' },
  },
  {
    id: 'medical-alerts', topic: 'safety', who: MEDICAL,
    title: 'Check medical alerts',
    summary: 'Who needs what, before and during a {session}.',
    keywords: 'allergy epipen asthma medication condition print sign off emergency',
    steps: [
      'Open **Medical Alerts**. The most urgent needs come first.',
      'Open someone to see their details and call their emergency contact.',
      'Press **Sign off** once you have read and understood their information. It comes round again every 180 days.',
      'Press **Print list** to take a copy with you.',
    ],
    open: { label: 'Open Medical Alerts', tab: 'medical_alerts' },
  },

  // ── Reports ──
  {
    id: 'insights', topic: 'reports', who: REPORTS,
    title: 'See how things are going',
    summary: 'Attendance, reach and what stands out.',
    keywords: 'figures statistics data numbers chart dashboard analytics map postcode csv',
    steps: [
      'Open **Reports**. **Insights** shows your figures for the period you choose.',
      'Filter by project to look at one piece of work.',
      'Choose **Map** to see where your {people} live.',
      'Press **Download CSV** to work with the figures elsewhere.',
    ],
    open: { label: 'Open Insights', tab: 'reports' },
    related: ['make-report'],
  },
  {
    id: 'one-session-report', topic: 'reports', who: REPORTS,
    title: 'Report on one {session}',
    summary: 'Choose feedback, names and reflections before printing.',
    keywords: 'participant attendance register session feedback reflection pdf',
    steps: [
      'In **Reports** or **Forms**, open **{Session} report**. Search by title or choose a date and select the finished {session}.',
      'Choose whether to include **Feedback** and **Reflections**. The preview updates as you go.',
      'For an internal report, add everyone who attended or select one {person}. Only feedback linked to that person is included. Reflections and attendance totals cover the whole {session}.',
      'Check written comments before sharing. Choose **Print or save as PDF** for the full report or **Copy summary** for a shorter version.',
    ],
    open: { label: 'Open Reports', tab: 'reports' },
    related: ['ask-how-it-went', 'reflection'],
  },
  {
    id: 'make-report', topic: 'reports', who: REPORTS,
    title: 'Make a report for a funder or your board',
    summary: 'Your figures and your words, ready to print.',
    keywords: 'funder grant pdf print export board trustee annual impact',
    steps: [
      'Open **Reports** and press **New report**.',
      'Choose a template, the dates and what it covers.',
      'Add or remove sections, and write an introduction. The preview is what prints.',
      'Press **Print or PDF**. Press **Save** to run it again later with the latest records.',
    ],
    tip: 'Need the answer to one question? Look under **Ready-made**.',
    open: { label: 'Open Reports', tab: 'reports' },
  },

  // ── Payments and bookings ──
  {
    id: 'take-payment', topic: 'money', who: PAYMENTS,
    title: 'Charge for something',
    summary: 'Everyone it is for gets their own pay link.',
    keywords: 'fee invoice trip money owe pay link cost subs membership',
    steps: [
      'Open **Office**, then **Payments**, and press **New charge**.',
      'Say what it is for, how much and when it is due, and choose who it is for.',
      'Press **Create charge**.',
      'Open the charge to copy its pay link or send it on WhatsApp.',
    ],
    open: { label: 'Open Payments', tab: 'payments' },
    related: ['record-payment', 'get-paid'],
  },
  {
    id: 'record-payment', topic: 'money', who: PAYMENTS,
    title: 'Record a payment, waive or refund',
    summary: 'For cash, transfers and changes of plan.',
    keywords: 'cash bank transfer paid refund hardship waive banked',
    steps: [
      'In **Payments**, press **Record a payment** and choose who paid.',
      'Enter how much, how they paid and when.',
      'To let someone off, open the charge and press **Waive**.',
      'To record money given back, open the charge and press **Refund** beside the payment. Give card payments back in Stripe first.',
    ],
    tip: 'Cash waits under **Cash** until someone marks it as banked.',
    open: { label: 'Open Payments', tab: 'payments' },
  },
  {
    id: 'get-paid', topic: 'money', who: { ...PAYMENTS, adminOnly: true },
    title: 'Set up how families pay you',
    summary: 'Bank transfer, card, or both.',
    keywords: 'stripe card bank details account sort code online',
    steps: [
      'In **Payments**, choose **Get paid**.',
      'Add your bank details and press **Save bank details**. They appear on every pay link, with a reference to use.',
      'To take cards too, press **Connect Stripe** and follow the steps. The money goes to your own Stripe account.',
    ],
    open: { label: 'Open Payments', tab: 'payments' },
  },
  {
    id: 'book-resource', topic: 'money', who: { id: 'resource_booking', moduleKey: 'resource_booking' },
    title: 'Book a room, vehicle or kit',
    summary: 'See what is free and reserve it.',
    keywords: 'resource booking minibus hall equipment loan reserve approve',
    steps: [
      'Open **Office**, then **Resource Booking**, and press **Book something**.',
      'Choose what you need, the day and the times.',
      'Press **Book it**. Some things need approval first, and the button says **Send for approval**.',
    ],
    open: { label: 'Open Resource Booking', tab: 'resource_booking' },
  },

  // ── Settings ──
  {
    id: 'organisation-details', topic: 'settings', who: ADMIN,
    title: 'Update your organisation’s details',
    summary: 'Name, contact details and type.',
    keywords: 'address email phone charity number name wording terminology',
    steps: [
      'Open **Settings**, then **Organisation**.',
      'Change what you need and save. Your changes apply to everyone.',
      'Changing the organisation type can also change the words the app uses, such as players instead of young people.',
    ],
    open: openSettings('Open Organisation', 'organisation'),
  },
  {
    id: 'branding', topic: 'settings', who: ADMIN,
    title: 'Add your logo and colours',
    summary: 'On the app, your sign-in page, forms and emails.',
    keywords: 'brand logo colour theme font email footer',
    steps: [
      'Open **Branding**, in the menu under **Organisation**.',
      'Upload your logo and choose your colours. The preview shows how it will look.',
      'Press **Publish brand**. Nothing changes for your team until you do.',
    ],
    open: { label: 'Open Branding', tab: 'branding' },
  },
  {
    id: 'venues', topic: 'settings', who: ADMIN,
    title: 'Add your venues',
    summary: 'Choose a place instead of typing it every time.',
    keywords: 'location address hall place meeting point capacity defibrillator hospital',
    steps: [
      'Open **Settings**, then **Venues**, and press **+ Add Venue**.',
      'Add the address, how many it holds and the usual meeting point.',
      'Add the nearest hospital and defibrillator. Risk assessments use them.',
    ],
    open: openSettings('Open Venues', 'sessions'),
  },
  {
    id: 'notifications', topic: 'settings', who: ADMIN,
    title: 'Choose your notifications',
    summary: 'Which alerts you get, and when to stay quiet.',
    keywords: 'alerts push reminder email quiet hours mute turn off phone',
    steps: [
      'Open **Settings**, then **Notifications**.',
      'Press **Enable notifications** on each device you want alerts on.',
      'Turn types on or off, and set quiet hours. Safeguarding and security alerts always come through.',
    ],
    open: openSettings('Open Notifications', 'notifications'),
  },
  {
    id: 'hide-menu', topic: 'settings', who: ADMIN,
    title: 'Hide parts of the menu',
    summary: 'Tidy away what you do not use.',
    keywords: 'sidebar display remove navigation simplify',
    steps: [
      'Open **Settings**, then **Display**.',
      'Switch off the areas you do not use and press **Save changes**.',
      'This changes the menu for everyone. It does not remove anyone’s access.',
    ],
    open: openSettings('Open Display', 'display'),
  },
  {
    id: 'connect-whatsapp', topic: 'settings', who: ADMIN,
    title: 'Connect WhatsApp',
    summary: 'Send a form to everyone at once from your own number.',
    keywords: 'integration meta business api token phone number id',
    steps: [
      'You need a WhatsApp Business account. Use a separate number, because one already used in the WhatsApp app may stop working there.',
      'Open **Settings**, then **Integrations**, and press **Connect WhatsApp**.',
      'Follow the steps on screen to copy your details from Meta, then press **Connect**.',
      'Meta checks the message before you can send it. The page says when it is ready.',
    ],
    tip: 'You can send forms one person at a time from your own WhatsApp without any of this.',
    open: openSettings('Open Integrations', 'integrations'),
  },
  {
    id: 'data-retention', topic: 'settings', who: ADMIN,
    title: 'Archive or delete old registers',
    summary: 'Choose how long attendance records are kept.',
    keywords: 'gdpr retention privacy data protection delete archive old',
    steps: [
      'Open **Settings**, then **Registers**, and find **Data Retention**.',
      'Choose when closed registers move to the archive.',
      'Choose whether archived registers are ever deleted, then press **Save Data Retention**.',
    ],
    tip: 'Deleted registers cannot be brought back. Archived ones can: in **Registers**, open **Tools**, then **Archived registers**.',
    open: openSettings('Open Registers settings', 'registers'),
  },
  {
    id: 'billing', topic: 'settings', who: ADMIN,
    title: 'Choose or change your plan',
    summary: 'Your trial, your plan and the charity discount.',
    keywords: 'billing subscription price trial ended cancel invoice card charity discount upgrade read only',
    steps: [
      'Open **Settings**, then **Billing**.',
      'Choose monthly or annual, then choose a plan.',
      'Registered charity? Claim your discount on the same page first.',
      'Once you are subscribed, **Manage Billing** is where you change your card, see invoices or cancel.',
    ],
    tip: 'If your trial ends, you can still read everything. Choose a plan to start making changes again.',
    open: openSettings('Open Billing', 'billing'),
  },
]
