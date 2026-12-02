UPDATE public.payments
SET expires_at=LEAST(
      COALESCE(expires_at,created_at+interval '30 minutes'),
      created_at+interval '30 minutes'
    ),
    updated_at=clock_timestamp()
WHERE lower(provider)='buatqris'
  AND status='PENDING'
  AND (expires_at IS NULL OR expires_at>created_at+interval '30 minutes');
