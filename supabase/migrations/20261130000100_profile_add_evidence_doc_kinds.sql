-- Evidence document kinds (EP-02-014, standard ladder).
--
-- The founder decided what each tier requires: tier 1 a government ID, tier 2
-- ID plus proof of address, tier 3 ID plus address plus a live selfie. Other
-- lanes attach supporting documents. The column is per row so a reviewer can
-- check each requirement, and submit enforces coverage per kind.
--
-- Existing rows predate kinds and default to `supporting`: staging holds three
-- test documents and production holds none, so nothing needs reclassifying.

set local lock_timeout = '5s';

alter table profile.verification_evidence
  add column doc_kind text not null default 'supporting';

alter table profile.verification_evidence
  add constraint verification_evidence_doc_kind_check
    check (doc_kind in ('id_document', 'address_proof', 'selfie', 'supporting'));

comment on column profile.verification_evidence.doc_kind is
  'What the document proves: id_document, address_proof, selfie or supporting. Tier requirements are decided in EP-02-014 (standard ladder).';
