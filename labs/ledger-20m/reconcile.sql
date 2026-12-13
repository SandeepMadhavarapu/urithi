-- Read-only triage. A reviewed payout may have settled before a later contradiction.
select p.key,p.state,p.version,count(e.key) as entries, sum(e.delta_cents) as net
from public.payouts p left join public.payout_postings e on p.key=e.key
group by p.key
having (p.state='confirmed' and (p.receipt is null or count(e.key)<>2
or count(*) filter(where e.account='estate:'||p.claim_id and e.delta_cents=-p.amount_cents)<>1
or count(*) filter(where e.account='beneficiary:'||p.msisdn and e.delta_cents=p.amount_cents)<>1))
or (p.state<>'confirmed' and count(e.key)>0);
