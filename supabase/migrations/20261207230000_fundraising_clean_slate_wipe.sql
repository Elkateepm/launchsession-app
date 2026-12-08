-- Clean-slate wipe (slice 7). DO NOT apply before PR-C merges: Moe's
-- instruction is merge first, then wipe, with the archive export verified.
-- Archive: ~/workspace/fundraising-archive-export-2026-12-07.json
-- (campaigns 2, donations 2, documents 7 — all Solidarity Sports test org;
-- Livity and Riverside zero at export).
--
-- Removes every organisation's fundraising rows. The curated grants
-- directory (public.grants) is retained with its corrections, archives and
-- new rows. Order respects foreign keys; donation_checkouts and import
-- batches go with their donations.

delete from public.donation_checkouts;
delete from public.fundraising_donations;
delete from public.fundraising_import_batches;
delete from public.gift_aid_claim_batches;
delete from public.gift_aid_declarations;
delete from public.fundraising_supporters;
delete from public.fundraising_payment_links;
delete from public.fundraising_documents;
delete from public.fundraising_campaigns;
delete from public.grant_applications;
delete from public.grant_saves;
delete from public.fundraising_audit_log;

-- Organisation payment-account sync rows describe live Stripe connections;
-- none existed at archive time, and any created since belong to real
-- setups, so they are deliberately not wiped.
