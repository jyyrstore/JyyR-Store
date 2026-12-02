-- Order submission is authorized by a fresh provider profile balance and durable
-- reservations; it does not wait for a historical capital reconciliation state.
-- Remove only the identified, unreferenced Rp1,000 manual top-up draft. The owner
-- performs top-ups directly in the provider dashboard, so this draft is not evidence.
DELETE FROM public.sprintpedia_financial_audit_events audit
USING public.sprintpedia_supplier_capital_events capital
WHERE audit.capital_event_id=capital.id
  AND audit.event_type='SPRINTPEDIA_MANUAL_TOPUP_PREPARED'
  AND capital.event_type='MANUAL_TOPUP_PENDING'
  AND capital.verification_status='PENDING_RECONCILIATION'
  AND capital.expected_amount=1000
  AND capital.balance_before=5794
  AND capital.provider_reference IS NULL
  AND capital.evidence_reference IS NULL
  AND NOT capital.owner_attested_no_other_balance_activity
  AND capital.metadata->>'source'='owner_manual_topup'
  AND capital.created_at >= timestamptz '2026-12-01 03:57:27.62+00'
  AND capital.created_at < timestamptz '2026-12-01 03:57:27.64+00';

DELETE FROM public.sprintpedia_supplier_capital_events capital
WHERE capital.event_type='MANUAL_TOPUP_PENDING'
  AND capital.verification_status='PENDING_RECONCILIATION'
  AND capital.expected_amount=1000
  AND capital.balance_before=5794
  AND capital.provider_reference IS NULL
  AND capital.evidence_reference IS NULL
  AND NOT capital.owner_attested_no_other_balance_activity
  AND capital.metadata->>'source'='owner_manual_topup'
  AND capital.created_at >= timestamptz '2026-12-01 03:57:27.62+00'
  AND capital.created_at < timestamptz '2026-12-01 03:57:27.64+00';
