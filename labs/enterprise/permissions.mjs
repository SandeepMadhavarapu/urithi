// Central operation and action policy. Never grant an unknown role a default permission.
export const roles = ['Member', 'Wanjiru', 'Daniel', 'Reviewer', 'Supervisor', 'Auditor'];

export const operations = {
  login: 'code',
  finish: 'challenge',
  read: roles,
  logout: roles,
  enroll: roles,
  packets: ['Supervisor'],
  export: ['Auditor'],
  act: roles.filter((role) => role !== 'Auditor'),
};

function heirActions(state, role) {
  if (state.phase === 'Draft') return [];
  return [state[role] ? 'Withdraw consent' : 'Consent', 'Object'];
}

const actions = {
  Member: (state) => [
    state.phase === 'Draft' ? 'Submit family plan' : 'Withdraw consent',
    state.opted ? 'Stop updates' : 'Allow updates',
  ],
  Wanjiru: heirActions,
  Daniel: heirActions,
  Reviewer({ phase }) {
    const allowed = [];
    if (phase === 'Signed') allowed.push('Verify evidence');
    if (phase === 'Checked') allowed.push('Recommend');
    return [...allowed, 'Place hold'];
  },
  Supervisor({ phase }) {
    if (phase === 'Recommended') return ['Countersign'];
    if (phase === 'Authorized') return ['Simulate payout'];
    return [];
  },
  Auditor: () => [],
};

export function choices(state, role) {
  if (!roles.includes(role) || state.phase === 'Settled') return [];
  if (state.phase === 'Held') return role === 'Supervisor' ? ['Reopen for fresh consent'] : [];
  return actions[role](state, role);
}
