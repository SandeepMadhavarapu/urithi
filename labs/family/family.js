// Offline scenario reducer. No authentication, money movement or legal inference.
const Family = (() => {
  const total = 1845000;
  const roles = ['Spouse', 'Adult child', 'Minor child', 'Guardian', 'Other kin'];
  const minor = (person) => person.role === 'Minor child';
  const member = (id, name, role, house, cents, guardian = '') => ({
    id,
    name,
    role,
    house,
    cents,
    guardian,
  });
  function start(scenario = 'grace') {
    const people = [
      member('g', 'Grace', 'Adult child', 'A', 450000),
      member('w', 'Wanjiru', 'Spouse', 'A', 600000),
      member('d', 'Daniel', 'Adult child', 'A', 345000),
      member('n', 'Peter', 'Minor child', 'A', 450000, 'w'),
    ];
    if (scenario === 'houses') {
      people[1].cents = 300000;
      people.push(
        member('s', 'Salma', 'Spouse', 'B', 180000),
        member('k', 'Kito', 'Minor child', 'B', 120000, 's'),
      );
    }
    if (scenario === 'guardian') {
      people[3].guardian = '';
      people.push(member('a', 'Aunt Asha', 'Guardian', 'A', 0));
    }
    if (scenario === 'adults') {
      people[3].role = 'Adult child';
      people[3].guardian = '';
    }
    if (scenario === 'unreachable') people.push(member('j', 'John', 'Other kin', 'B', 0));
    const estate = {
      scenario,
      people,
      total,
      rev: 1,
      mode: 'split',
      nominee: '',
      votes: {},
      checks: {},
      events: [],
      tickets: [],
      reviewers: [],
      next: 1,
      final: null,
    };
    if (scenario === 'unreachable') ticket(estate, 'j', 'Contact unavailable');
    if (scenario === 'missing') ticket(estate, '', 'Unlisted relative');
    if (scenario === 'dispute') ticket(estate, 'd', 'Objection');
    if (scenario === 'houses') ticket(estate, '', 'Multiple households');
    if (scenario === 'guardian') ticket(estate, 'n', 'Guardian evidence');
    return estate;
  }
  function ticket(estate, id, reason) {
    estate.tickets.push({
      id: 'R' + String(estate.tickets.length + 1).padStart(2, '0'),
      person: id,
      reason,
      opened: estate.rev,
      owner: '',
      closed: 0,
      known: estate.people.map((person) => person.id),
      finding: null,
    });
    if (!estate.final) {
      estate.reviewers = [];
      estate.votes = {};
      estate.checks = {};
    }
  }
  const money = (amount) => Number.isSafeInteger(amount) && amount >= 0 && amount <= total;
  const adult = (person) => !minor(person);
  const active = (estate) => estate.tickets.filter((issue) => !issue.closed);
  function issues(estate) {
    const roster = estate.people,
      errors = [];
    if (estate.total !== total || !Array.isArray(roster) || !roster.length || roster.length > 50)
      return ['Invalid estate or roster'];
    if (
      new Set(roster.map((entry) => entry.id)).size !== roster.length ||
      roster.some(
        (entry) =>
          !/^[a-z][0-9]*$/.test(entry.id) ||
          !roles.includes(entry.role) ||
          !['A', 'B', 'C', 'D'].includes(entry.house) ||
          !money(entry.cents),
      )
    )
      errors.push('Check the family list and amounts');
    if (roster.reduce((sum, entry) => sum + entry.cents, 0) !== estate.total)
      errors.push('Shares must equal the estate to the cent');
    if (
      roster.some(
        (entry) =>
          minor(entry) &&
          (!entry.cents ||
            !roster.some(
              (guardian) =>
                guardian.id === entry.guardian && adult(guardian) && guardian.id !== entry.id,
            )),
      )
    )
      errors.push('Each listed child needs a protected share and an adult representative');
    if (roster.some((entry) => entry.role === 'Guardian' && entry.cents !== 0))
      errors.push('A guardian role alone carries no share');
    if (
      !['split', 'nominate'].includes(estate.mode) ||
      (estate.mode === 'nominate' &&
        !roster.some((entry) => entry.id === estate.nominee && adult(entry) && entry.cents > 0))
    )
      errors.push('Choose an eligible adult payee');
    if (!roster.some((entry) => adult(entry))) errors.push('Adult representation is missing');
    return errors;
  }
  function required(estate) {
    const requirements = ['roster', 'authority', 'sim', 'notice'];
    for (const child of estate.people.filter(minor)) {
      requirements.push('trust/' + child.id);
      if (estate.people.some((person) => person.id === child.guardian && person.cents > 0))
        requirements.push('conflict/' + child.id);
    }
    for (const person of estate.people.filter(adult)) requirements.push('notice/' + person.id);
    if (estate.mode === 'nominate') requirements.push('mandate');
    return requirements;
  }
  function result(estate) {
    const errors = issues(estate),
      pending = estate.people.filter(
        (person) => adult(person) && estate.votes[person.id] !== estate.rev,
      );
    const checks = required(estate).filter((entry) => estate.checks[entry] !== estate.rev);
    const held = estate.people.filter(minor).map((entry) => ({
      beneficiary: entry.id,
      cents: entry.cents,
      state: 'PROTECTED',
      recipient: null,
    }));
    const due = estate.people.filter((entry) => adult(entry) && entry.cents > 0);
    const routes =
      estate.mode === 'split'
        ? due.map((entry) => ({
            to: entry.id,
            cents: entry.cents,
            for: [entry.id],
          }))
        : due.length
          ? [
              {
                to: estate.nominee,
                cents: due.reduce((sum, entry) => sum + entry.cents, 0),
                for: due.map((entry) => entry.id),
              },
            ]
          : [];
    function currentStage() {
      if (estate.final) return estate.final.paused ? 'ESCALATED' : 'SEALED';
      if (active(estate).length) return 'REVIEW';
      if (errors.length) return 'REVISE';
      if (checks.length) return 'EVIDENCE';
      if (pending.length) return 'CONSENT';
      return estate.reviewers.length < 2 ? 'STAFF' : 'READY';
    }
    const stage = currentStage();
    return {
      stage,
      errors,
      pending,
      checks,
      held,
      proposed: routes,
      simulated:
        stage === 'SEALED' ? estate.final.legs.filter((entry) => entry.state === 'PLANNED') : [],
    };
  }
  function step(state, action) {
    const estate = structuredClone(state),
      person = estate.people.find((entry) => entry.id === action.id);
    const must = (ok, msg = 'Action unavailable') => {
      if (!ok) throw Error(msg);
    };
    must(action.rev === estate.rev, 'Stale revision');
    if (estate.final) return afterSeal(estate, action, must);
    const reset = () => {
      estate.rev++;
      estate.votes = {};
      estate.checks = {};
      estate.reviewers = [];
      for (const issue of active(estate)) issue.finding = null;
    };
    const staff = ['Maya', 'Owen', 'Zuri'];
    const issue = estate.tickets.find((entry) => entry.id === action.ticket && !entry.closed);
    const status = result(estate);
    switch (action.type) {
      case 'edit':
        must(
          person &&
            money(action.cents) &&
            roles.includes(action.role) &&
            ['A', 'B', 'C', 'D'].includes(action.house),
        );
        must(
          typeof action.guardian === 'string' &&
            (!action.guardian ||
              estate.people.some(
                (entry) => entry.id === action.guardian && adult(entry) && entry !== person,
              )),
        );
        must(
          !minor(person) || (action.role === 'Minor child' && action.cents >= person.cents),
          'A protected child cannot be reclassified or lose value in this lab.',
        );
        const changed =
          person.role !== action.role ||
          person.house !== action.house ||
          person.guardian !== action.guardian ||
          (minor(person) && person.cents !== action.cents);
        Object.assign(person, {
          role: action.role,
          house: action.house,
          cents: action.cents,
          guardian: action.role === 'Minor child' ? action.guardian : '',
        });
        reset();
        if (changed) ticket(estate, person.id, 'Family details changed');
        if (estate.nominee === person.id && (minor(person) || !person.cents)) {
          estate.nominee = '';
          estate.mode = 'split';
        }
        break;
      case 'add':
        must(
          estate.people.length < 50 &&
            roles.includes(action.role) &&
            ['A', 'B', 'C', 'D'].includes(action.house) &&
            money(action.cents),
        );
        const recordNumber = estate.next++;
        estate.people.push(
          member(
            'p' + recordNumber,
            'Relative ' + recordNumber,
            action.role,
            action.house,
            action.cents,
          ),
        );
        reset();
        ticket(estate, 'p' + recordNumber, 'New relative');
        break;
      case 'mode':
        must(
          action.mode === 'split' ||
            (action.mode === 'nominate' &&
              estate.people.some(
                (entry) => adult(entry) && entry.cents > 0 && entry.id === action.id,
              )),
        );
        estate.mode = action.mode;
        estate.nominee = action.mode === 'split' ? '' : action.id;
        reset();
        break;
      case 'withdraw':
      case 'unreachable':
      case 'object':
      case 'missing':
        must(action.type === 'missing' || person);
        if (action.type === 'withdraw') must(estate.votes[person.id] === estate.rev);
        reset();
        ticket(
          estate,
          person?.id || '',
          {
            missing: 'Unlisted relative',
            withdraw: 'Consent withdrawn',
            unreachable: 'Contact unavailable',
            object: 'Objection',
          }[action.type],
        );
        break;
      case 'assign':
        must(issue && !issue.owner && staff.includes(action.staff));
        issue.owner = action.staff;
        break;
      case 'finding': {
        must(
          issue &&
            issue.owner &&
            action.staff === issue.owner &&
            action.confirm === true &&
            !issues(estate).length &&
            !issue.finding,
        );
        const allowed = choices(issue);
        must(allowed.includes(action.outcome), 'Choose a documented outcome');
        if (action.outcome === 'Relative added') {
          must(
            person &&
              !issue.known.includes(person.id) &&
              !estate.tickets.some((item) => item.link === person.id),
            'Link a newly listed relative',
          );
        }
        issue.finding = {
          outcome: action.outcome,
          revision: estate.rev,
          link: action.outcome === 'Relative added' ? person.id : '',
        };
        break;
      }
      case 'resolve': {
        must(
          issue &&
            issue.finding &&
            issue.finding.revision === estate.rev &&
            staff.includes(action.staff) &&
            action.staff !== issue.owner &&
            action.confirm === true &&
            !issues(estate).length,
        );
        const finding = issue.finding;
        issue.closed = estate.rev + 1;
        issue.counter = action.staff;
        issue.link = finding.link;
        reset();
        break;
      }
      case 'check':
        must(status.stage === 'EVIDENCE' && status.checks.includes(action.key));
        estate.checks[action.key] = estate.rev;
        break;
      case 'consent':
        must(
          status.stage === 'CONSENT' &&
            person &&
            adult(person) &&
            estate.votes[action.id] !== estate.rev,
        );
        estate.votes[action.id] = estate.rev;
        break;
      case 'approve':
        must(
          status.stage === 'STAFF' &&
            ['Irene', 'Kamau'].includes(action.staff) &&
            !estate.reviewers.includes(action.staff),
        );
        estate.reviewers.push(action.staff);
        break;
      case 'seal':
        must(status.stage === 'READY');
        must(
          [...status.proposed, ...status.held].reduce((sum, entry) => sum + entry.cents, 0) ===
            total,
        );
        estate.final = {
          revision: estate.rev,
          kind: 'DEMO_ONLY',
          routes: status.proposed,
          protected: status.held,
          legs: status.proposed.map((entry, i) => ({
            ...entry,
            key: 'V' + estate.rev + '-L' + (i + 1),
            state: 'PLANNED',
            receipt: null,
          })),
          paused: false,
        };
        break;
      default:
        throw Error('Unsupported action');
    }
    estate.events.push({
      seq: estate.events.length + 1,
      rev: estate.rev,
      type: action.type,
      actor: action.staff || action.id || action.key || 'lab',
    });
    return estate;
  }
  function choices(issue) {
    if (issue.reason === 'Unlisted relative')
      return ['Relative added', 'Independent search found no additional person'];
    if (issue.reason === 'Contact unavailable')
      return ['Contact restored and independently verified'];
    if (issue.reason === 'Objection' || issue.reason === 'Consent withdrawn')
      return ['External determination recorded', 'Agreement documented after mediation'];
    return ['Revised family record independently checked'];
  }
  function afterSeal(estate, action, must) {
    const final = estate.final,
      leg = final.legs.find((item) => item.key === action.key);
    const pause = (reason) => {
      final.paused = true;
      ticket(estate, action.id || '', reason);
    };
    switch (action.type) {
      case 'assign': {
        const issue = active(estate).find((candidate) => candidate.id === action.ticket);
        must(issue && !issue.owner && ['Maya', 'Owen', 'Zuri'].includes(action.staff));
        issue.owner = action.staff;
        break;
      }
      case 'object':
      case 'missing':
      case 'withdraw':
        must(
          action.type === 'missing' ||
            estate.people.some(
              (person) =>
                person.id === action.id &&
                (action.type !== 'withdraw' || estate.votes[person.id] === estate.rev),
            ),
        );
        pause('Post-record referral');
        break;
      case 'send':
        must(leg && !final.paused && leg.state === 'PLANNED');
        leg.state = 'UNKNOWN';
        break;
      case 'confirm':
      case 'fail':
        must(
          leg &&
            typeof action.reference === 'string' &&
            /^[A-Z0-9-]{2,48}$/.test(action.reference) &&
            leg.cents === action.cents &&
            leg.to === action.id,
        );
        if (leg.state === 'SETTLED' || leg.state === 'FAILED') {
          if (
            leg.receipt === action.reference &&
            leg.state === (action.type === 'confirm' ? 'SETTLED' : 'FAILED')
          )
            return estate;
          pause('Conflicting confirmation');
          break;
        }
        must(leg.state === 'UNKNOWN');
        if (final.legs.some((entry) => entry.receipt === action.reference)) {
          pause('Receipt already allocated');
          break;
        }
        leg.receipt = action.reference;
        leg.state = action.type === 'confirm' ? 'SETTLED' : 'FAILED';
        if (action.type === 'fail') pause('Provider failure');
        break;
      default:
        must(false, 'Recorded plan is immutable');
    }
    estate.events.push({
      seq: estate.events.length + 1,
      rev: estate.rev,
      type: action.type,
      actor: action.staff || action.id || action.key || 'lab',
    });
    return estate;
  }
  function balances(estate) {
    if (!estate.final) return null;
    const totals = {
      PLANNED: 0,
      UNKNOWN: 0,
      SETTLED: 0,
      FAILED: 0,
      PROTECTED: estate.final.protected.reduce((sum, person) => sum + person.cents, 0),
    };
    for (const leg of estate.final.legs) totals[leg.state] += leg.cents;
    if (Object.values(totals).reduce((sum, item) => sum + item, 0) !== estate.total)
      throw Error('Unbalanced plan');
    return totals;
  }
  return {
    choices,
    balances,
    roles,
    minor,
    start,
    step,
    result,
    issues,
    active,
    required,
  };
})();
if (typeof module !== 'undefined') module.exports = Family;
