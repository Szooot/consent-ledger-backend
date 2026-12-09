-- Purpose texts used by script/mocks/SeedMocks.s.sol in the contracts repository.
-- The seed calls ConsentManager directly, not POST /relay/grant, so the texts never
-- reach this table otherwise. purpose = keccak256(utf8 text).
INSERT INTO "consent_purpose" ("purpose", "text") VALUES
    ('0xf30469b6d3af8c8c8113e9bfb1bc6a0d5d04d7dce322e60d1abdf18cd7e770e2', 'Train customer support assistant v1'),
    ('0x773b5ae0da7ddd208993252015322f9d87b265c6e734be7e9ea13f9143c5bc78', 'Fine-tune clinical notes summarizer'),
    ('0x5d66cc4cf6747b1b6630a7933fd98187571559ef31774ef685f5e115a18d0598', 'Evaluate fraud detection model'),
    ('0x4802b66f7e0aa945b1d95a1eaaeb8931751eba325c90be699ff15b4b08a4bfde', 'Academic research on dataset bias')
ON CONFLICT ("purpose") DO NOTHING;
